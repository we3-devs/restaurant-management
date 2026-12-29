import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { WsTicketsService } from '../../common/ws-tickets/ws-tickets.service';
import { registerRealtimeServer } from '../../realtime/realtime-bus';
import { OutletAccessService } from '../auth/outlet-access.service';
import type { Notification } from '../notifications/entities/notification.entity';
import type { ServiceRequest } from '../service-requests/entities/service-request.entity';
import {
  KitchenTicketItemResponseDto,
  KitchenTicketResponseDto,
} from './dto/kitchen-ticket-response.dto';

interface KdsSocketData {
  userId?: number;
  customerId?: number;
}

type KdsSocket = Omit<Socket, 'data'> & { data: KdsSocketData };

export interface GuestOrderUpdate {
  id: number;
  customerId: number | null;
  status: string;
  orderNumber: string;
}

/**
 * Pushes kitchen ticket/item changes to KDS screens in realtime, and guest
 * order status changes to the /guest order tracker. Auth can't use a normal
 * Authorization header (the browser only ever holds an httpOnly cookie, see
 * frontend/src/lib/auth/session.ts / customer-session.ts), so clients redeem
 * a short-lived one-time ticket on connect instead — see handleConnection().
 * Staff tickets (minted by AuthController#wsTicket) and guest tickets
 * (minted by CustomerAuthController#wsTicket) are two disjoint `kind`s in
 * the ws_tickets table (see WsTicketsService), so a guest ticket can never
 * resolve to a staff identity or vice versa: guest sockets only ever get
 * `data.customerId` set and are only ever
 * joined to their own `customer:<id>` room, never an outlet room — they
 * can't reach subscribe-outlet (guarded by `data.userId`) or anything
 * broadcast to outlet rooms.
 */
@WebSocketGateway({
  namespace: '/kds',
  cors: {
    // FRONTEND_URL may be a comma-separated list — dashboard-web and
    // operational-web are two different origins in dev (ports 3000/3100),
    // and both need their /kds handshake to pass CORS. Read directly from
    // process.env (not ConfigService) since gateway decorator options are
    // evaluated at class-definition time, before Nest's DI container exists.
    origin: (process.env.FRONTEND_URL ?? 'http://localhost:3000')
      .split(',')
      .map((url) => url.trim())
      .filter(Boolean),
    credentials: true,
  },
})
export class KitchenTicketsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit
{
  private readonly logger = new Logger(KitchenTicketsGateway.name);
  private readonly recentlyPushedNotificationIds = new Map<number, number>();

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly wsTickets: WsTicketsService,
    private readonly outletAccess: OutletAccessService,
  ) {}

  /** Hands the live Socket.IO server to RealtimeChangeSubscriber, which TypeORM instantiates outside Nest's DI graph and so can't inject this gateway directly. */
  afterInit(server: Server): void {
    registerRealtimeServer(server, (outletId) => this.outletRoom(outletId));
  }

  async handleConnection(client: KdsSocket): Promise<void> {
    const ticket = client.handshake.auth?.ticket as string | undefined;
    if (!ticket) {
      this.logger.warn('[REALTIME] socket rejected: missing ticket');
      client.disconnect(true);
      return;
    }

    const redeemed = await this.wsTickets.redeem(ticket);
    if (!redeemed) {
      this.logger.warn('[REALTIME] socket rejected: invalid or expired ticket');
      client.disconnect(true);
      return;
    }

    if (redeemed.kind === 'staff') {
      const payload = redeemed.payload as { userId: number };
      // No further permission check: this namespace was originally KDS/POS-only
      // (orders.view / orders.manage), but it's now also the sole delivery
      // channel for notification.created — which spans every module
      // (reservations, service requests, loyalty, inventory, HR, ...). A valid
      // one-time ticket already proves the caller is an authenticated staff
      // member; per-event-type access still isn't enforced here (a joined
      // client receives everything emitted to its outlet room), matching the
      // existing coarse room-level model rather than introducing a new one.
      client.data.userId = payload.userId;
      // Lets targeted deliveries (e.g. cash-payment notifications, see
      // notifyUsersNotificationCreated) reach this user without requiring
      // them to have joined any particular outlet room.
      void client.join(this.userRoom(payload.userId));
      this.logger.log('[REALTIME] staff socket connected');
      return;
    }

    if (redeemed.kind === 'guest') {
      const payload = redeemed.payload as { customerId: number };
      client.data.customerId = payload.customerId;
      // Auto-joined (unlike staff, which explicitly subscribe-outlet after
      // choosing one) since the room is fully determined by the ticket —
      // there's nothing for a guest client to choose.
      void client.join(this.customerRoom(payload.customerId));
      this.logger.log('[REALTIME] guest socket connected');
      return;
    }

    this.logger.warn('[REALTIME] socket rejected: unsupported ticket kind');
    client.disconnect(true);
  }

  handleDisconnect(client: KdsSocket): void {
    const kind = client.data.userId
      ? 'staff'
      : client.data.customerId
        ? 'guest'
        : 'unverified';
    this.logger.log(`[REALTIME] ${kind} socket disconnected`);
  }

  @SubscribeMessage('subscribe-outlet')
  async handleSubscribeOutlet(
    @ConnectedSocket() client: KdsSocket,
    @MessageBody() body: { outletId: number },
  ): Promise<void> {
    if (!client.data.userId || !body?.outletId) {
      return;
    }
    // A valid ticket only proves who the caller is, not which outlets they
    // can see — without this, any authenticated staff member could join
    // any outlet's room and receive its full order/notification/service-
    // request stream. Same OutletAccessService used by the REST endpoints.
    const allowed = await this.outletAccess.canAccessOutlet(
      client.data.userId,
      body.outletId,
    );
    if (!allowed) {
      client.emit('subscribe-outlet:error', {
        outletId: body.outletId,
        message: 'You do not have access to this outlet',
      });
      return;
    }
    void client.join(this.outletRoom(body.outletId));
  }

  /**
   * Mapped responses, not entities. The KDS appends a pushed 'created'
   * ticket straight onto its board and merges an 'updated' one into the
   * ticket it already holds, so a payload missing its items/order/department
   * relations would put an empty ticket on screen.
   */
  notifyTicketsCreated(tickets: KitchenTicketResponseDto[]): void {
    for (const ticket of tickets) {
      this.server
        .to(this.outletRoom(ticket.outletId))
        .emit('kitchen.ticket.created', ticket);
    }
  }

  notifyTicketUpdated(ticket: KitchenTicketResponseDto): void {
    this.server
      .to(this.outletRoom(ticket.outletId))
      .emit('kitchen.ticket.updated', ticket);
  }

  /**
   * Takes the mapped response, not the entity: the entity no longer carries a
   * status column, and the KDS merges this payload into its cached item — so
   * pushing a raw entity would silently leave the board's status stale.
   */
  notifyItemUpdated(
    outletId: number,
    item: KitchenTicketItemResponseDto,
  ): void {
    this.server
      .to(this.outletRoom(outletId))
      .emit('kitchen.item.updated', item);
  }

  /** Pushes a persisted notification (e.g. "Table 8 — items ready") to every POS/waiter screen on the outlet. */
  notifyNotificationCreated(notification: Notification): void {
    if (notification.recipientUserIds?.length) {
      this.notifyUsersNotificationCreated(
        notification.recipientUserIds,
        notification,
      );
      return;
    }
    if (!this.shouldPushNotification(notification.id)) return;
    // No resolved recipients (or none were scoped) — broadcast to the whole
    // outlet room rather than silently notifying nobody.
    this.server
      .to(this.outletRoom(notification.outletId))
      .emit('notification.created', notification);
  }

  /** Pushes a persisted notification to a specific set of users only (e.g. cash-payment notifications, scoped to admin/manager/cashier) rather than the whole outlet room. */
  notifyUsersNotificationCreated(
    userIds: number[],
    notification: Notification,
  ): void {
    if (!this.shouldPushNotification(notification.id)) return;
    for (const userId of userIds) {
      this.server
        .to(this.userRoom(userId))
        .emit('notification.created', notification);
    }
  }

  private shouldPushNotification(notificationId: number): boolean {
    const now = Date.now();
    const cutoff = now - 5 * 60_000;
    for (const [id, pushedAt] of this.recentlyPushedNotificationIds) {
      if (pushedAt < cutoff) this.recentlyPushedNotificationIds.delete(id);
    }
    if (this.recentlyPushedNotificationIds.has(notificationId)) return false;
    this.recentlyPushedNotificationIds.set(notificationId, now);
    return true;
  }

  /** Pushes a new guest/staff service request to the outlet's service queue screens. */
  notifyServiceRequestCreated(request: ServiceRequest): void {
    this.server
      .to(this.outletRoom(request.outletId))
      .emit('service_request.created', request);
  }

  /** Pushes an order status change to the guest tracker on /guest (only guests, i.e. orders with a customer of record, ever have anyone listening). */
  notifyGuestOrderChanged(order: GuestOrderUpdate): void {
    if (order.customerId === null) return;
    this.server
      .to(this.customerRoom(order.customerId))
      .emit('guest.order.updated', order);
  }

  /**
   * Pushes an order status change to every staff screen on the outlet (POS
   * cart, floor board, order list). Kitchen-ticket-driven status hops already
   * reach staff via kitchen.ticket.updated/kitchen.item.updated, but a status
   * change made directly through OrdersService#updateStatus — cancel,
   * complete, force-complete — never touches a ticket/item, so without this
   * a second screen watching the same order (another POS tab, a manager's
   * dashboard) never learns the status moved until its next manual refetch.
   * notifyGuestOrderChanged is a separate, guest-only push and doesn't cover
   * this — it targets the customer's own room and no-ops for orders with no
   * customerId, which is most walk-in/table orders.
   */
  notifyOrderStatusChanged(order: GuestOrderUpdate & { outletId: number }): void {
    this.server
      .to(this.outletRoom(order.outletId))
      .emit('order.status.updated', order);
  }

  private outletRoom(outletId: number): string {
    return `outlet:${outletId}`;
  }

  private userRoom(userId: number): string {
    return `user:${userId}`;
  }

  private customerRoom(customerId: number): string {
    return `customer:${customerId}`;
  }
}
