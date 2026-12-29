import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  In,
  Raw,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { PaginatedResponse } from '../../common/dto/paginated-response.interface';
import { CustomersService } from '../customers/customers.service';
import { DiningTablesService } from '../dining-tables/dining-tables.service';
import { DiningTable } from '../dining-tables/entities/dining-table.entity';
import { KitchenTicketsGateway } from '../kitchen-tickets/kitchen-tickets.gateway';
import { LoyaltyAccount } from '../loyalty/entities/loyalty-account.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { Order } from '../orders/entities/order.entity';
import { OutletsService } from '../outlets/outlets.service';
import { ReservationsService } from '../reservations/reservations.service';
import { SettingsService } from '../settings/settings.service';
import { CreateTableSessionDto } from './dto/create-table-session.dto';
import { ListTableSessionsQueryDto } from './dto/list-table-sessions-query.dto';
import { TransferTableSessionDto } from './dto/transfer-table-session.dto';
import { MergeTableSessionDto } from './dto/merge-table-session.dto';
import { TableSession } from './entities/table-session.entity';
import { TableSessionCustomer } from './entities/table-session-customer.entity';

const OPEN_SESSION_STATUSES: TableSession['status'][] = ['active', 'billing'];

export interface TableSessionCustomerSummary {
  id: number;
  name: string;
  phone: string | null;
  loyaltyTier: string | null;
}

export type TableSessionWithCustomer = Omit<TableSession, 'customer'> & {
  customer: TableSessionCustomerSummary | null;
  customers: TableSessionCustomerSummary[];
};

export type TableSessionDetail = TableSessionWithCustomer & {
  outletName: string;
  diningTableName: string;
};

/**
 * Columns POS/floor board list rows actually use. `relations: ['customer']`
 * without this pulls the customer's jsonb blobs (addresses, allergies,
 * dietaryPreferences, favoriteFoodIds) on every row just to read a name and
 * phone number.
 */
const LIST_SELECT = {
  id: true,
  outletId: true,
  diningTableId: true,
  mergedDiningTableIds: true,
  reservationId: true,
  customerId: true,
  guestCount: true,
  source: true,
  status: true,
  note: true,
  startedAt: true,
  billingStartedAt: true,
  endedAt: true,
  startedBy: true,
  endedBy: true,
  transferredBy: true,
  transferredAt: true,
  createdAt: true,
  updatedAt: true,
  customer: { id: true, name: true, phone: true },
} as const;

@Injectable()
export class TableSessionsService {
  private readonly logger = new Logger(TableSessionsService.name);

  constructor(
    @InjectRepository(TableSession)
    private readonly tableSessionsRepository: Repository<TableSession>,
    @InjectRepository(TableSessionCustomer)
    private readonly sessionCustomersRepository: Repository<TableSessionCustomer>,
    @InjectRepository(LoyaltyAccount)
    private readonly loyaltyAccountsRepository: Repository<LoyaltyAccount>,
    @InjectRepository(Order)
    private readonly ordersRepository: Repository<Order>,
    private readonly diningTablesService: DiningTablesService,
    private readonly outletsService: OutletsService,
    private readonly customersService: CustomersService,
    @Inject(forwardRef(() => ReservationsService))
    private readonly reservationsService: ReservationsService,
    private readonly notificationsService: NotificationsService,
    private readonly gateway: KitchenTicketsGateway,
    private readonly settingsService: SettingsService,
    private readonly dataSource: DataSource,
  ) {}

  /** Position slugs (in addition to superadmins) to notify when a guest checks in via QR — see runPostCreateSideEffects / attachCustomerIfMissing. */
  private async getCheckInNotificationPositions(): Promise<string[]> {
    const { checkInNotificationRoles } = await this.settingsService.getNotificationSettings();
    return Array.isArray(checkInNotificationRoles)
      ? (checkInNotificationRoles as string[])
      : ['waiter', 'kitchen'];
  }

  async findAll(
    query: ListTableSessionsQueryDto,
    accessibleOutletIds: number[] | 'ALL' = 'ALL',
  ): Promise<PaginatedResponse<TableSessionWithCustomer>> {
    const methodStart = Date.now();
    const { page, limit, outletId, diningTableId, status } = query;
    const where: FindOptionsWhere<TableSession> = {};
    if (outletId !== undefined) {
      where.outletId = outletId;
    } else if (accessibleOutletIds !== 'ALL') {
      where.outletId = In(accessibleOutletIds);
    }
    if (status !== undefined) {
      where.status = status;
    }
    const whereOptions = diningTableId === undefined
      ? where
      : [
          { ...where, diningTableId },
          { ...where, mergedDiningTableIds: Raw((alias) => `${alias} @> :mergedTableIds`, { mergedTableIds: JSON.stringify([diningTableId]) }) },
        ];

    const queryStart = Date.now();
    const [sessions, total] = await this.tableSessionsRepository.findAndCount({
      where: whereOptions,
      relations: ['customer'],
      select: LIST_SELECT,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    const queryMs = Date.now() - queryStart;

    const data = await this.attachCustomerSummaries(sessions);
    this.logger.debug(
      `findAll query=${queryMs}ms total=${Date.now() - methodStart}ms rows=${sessions.length}`,
    );

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async setGuestCount(id: number, guestCount: number): Promise<TableSession> {
    const session = await this.findOne(id);
    if (!OPEN_SESSION_STATUSES.includes(session.status)) {
      throw new BadRequestException('Guest count can only be changed for an open table session');
    }
    session.guestCount = guestCount;
    return this.tableSessionsRepository.save(session);
  }

  async setNote(id: number, note: string | null): Promise<TableSession> {
    const session = await this.findOne(id);
    if (!OPEN_SESSION_STATUSES.includes(session.status)) {
      throw new BadRequestException('A note can only be changed for an open table session');
    }
    session.note = note?.trim() || null;
    return this.tableSessionsRepository.save(session);
  }

  /**
   * Trims each session's loaded `customer` relation down to what a floor
   * board should show (name/phone/loyalty tier, not addresses/allergies/etc)
   * and merges in loyalty tier with one batched query for the whole page —
   * not one query per session.
   */
  private async attachCustomerSummaries(
    sessions: TableSession[],
  ): Promise<TableSessionWithCustomer[]> {
    const sessionCustomerRows = sessions.length
      ? await this.sessionCustomersRepository.find({
          where: { tableSessionId: In(sessions.map((session) => session.id)) },
          relations: ['customer'],
        })
      : [];
    const customerIds = [
      ...new Set(
        sessionCustomerRows
          .map((row) => row.customer?.id)
          .concat(sessions
          .map((session) => session.customer?.id)
          .filter((id): id is number => id !== undefined))
          .filter((id): id is number => id !== undefined),
      ),
    ];
    const loyaltyAccounts = customerIds.length
      ? await this.loyaltyAccountsRepository.find({
          where: { customerId: In(customerIds) },
        })
      : [];
    const tierByCustomerId = new Map(
      loyaltyAccounts.map((account) => [account.customerId, account.tier]),
    );

    return sessions.map((session) => {
      const summaries = sessionCustomerRows
        .filter((row) => row.tableSessionId === session.id && row.customer)
        .map((row) => ({
          id: row.customer.id,
          name: row.customer.name,
          phone: row.customer.phone,
          loyaltyTier: tierByCustomerId.get(row.customer.id) ?? null,
        }));
      const primaryCustomer = session.customer;
      if (primaryCustomer && !summaries.some((customer) => customer.id === primaryCustomer.id)) {
        summaries.unshift({
          id: primaryCustomer.id,
          name: primaryCustomer.name,
          phone: primaryCustomer.phone,
          loyaltyTier: tierByCustomerId.get(primaryCustomer.id) ?? null,
        });
      }
      return {
      ...session,
      // Older sessions (and sessions created before a guest joins) can still
      // have the column default of 1 even though the join table already has
      // several customers. Keep every read endpoint consistent with the
      // actual party represented by the session.
      guestCount: Math.max(session.guestCount, summaries.length, 1),
      customer: session.customer
        ? {
            id: session.customer.id,
            name: session.customer.name,
            phone: session.customer.phone,
            loyaltyTier: tierByCustomerId.get(session.customer.id) ?? null,
          }
        : null,
      customers: summaries,
      };
    });
  }

  /** Internal lookup used by OrdersService to validate a tableSessionId. */
  async findOne(id: number): Promise<TableSession> {
    const session = await this.tableSessionsRepository.findOne({
      where: { id },
    });
    if (!session) {
      throw new NotFoundException(`Table session ${id} not found`);
    }
    return session;
  }

  /** GET /table-sessions/:id — the guest/outlet/table names a detail page actually needs, not just the raw ids findOne() gives internal callers. */
  async findOneDetailed(id: number): Promise<TableSessionDetail> {
    const methodStart = Date.now();
    const session = await this.tableSessionsRepository.findOne({
      where: { id },
      relations: ['customer', 'diningTable', 'outlet'],
      select: {
        ...LIST_SELECT,
        diningTable: { id: true, name: true },
        outlet: { id: true, name: true },
      },
    });
    if (!session) {
      throw new NotFoundException(`Table session ${id} not found`);
    }

    const [withCustomer] = await this.attachCustomerSummaries([session]);
    this.logger.debug(
      `findOneDetailed(${id}) total=${Date.now() - methodStart}ms`,
    );
    return {
      ...withCustomer,
      outletName: session.outlet.name,
      diningTableName: session.diningTable.name,
    };
  }

  /** The table's current active/billing session, if any — used to decide whether a guest order needs a new session opened first. */
  async findActiveForTable(diningTableId: number): Promise<TableSession | null> {
    return this.tableSessionsRepository.createQueryBuilder('session')
      .where('session.status IN (:...statuses)', { statuses: OPEN_SESSION_STATUSES })
      .andWhere('(session.diningTableId = :diningTableId OR session.mergedDiningTableIds @> :mergedTableIds)', {
        diningTableId,
        mergedTableIds: JSON.stringify([diningTableId]),
      })
      .getOne();
  }

  /** The table's most recent session regardless of status — used to scope a guest's "my orders" view to their own visit, not just their phone number's whole history at this table. */
  /**
   * Only ever returns an open (active/billing) session — a guest resolving
   * their table via QR code must never attach to a session that's already
   * completed/cancelled, which would leak or let them cancel a previous
   * visit's finalized orders once the table's been freed and not yet
   * reseated.
   */
  async findLatestForTable(diningTableId: number): Promise<TableSession | null> {
    return this.tableSessionsRepository.findOne({
      where: { diningTableId, status: In(OPEN_SESSION_STATUSES) },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Sets or changes the session's customer of record — e.g. a cashier
   * attaching a walk-in to a loyalty account, or correcting who a table was
   * seated under. Unlike attachCustomerIfMissing(), this always overwrites.
   */
  async setCustomer(id: number, customerId: number): Promise<TableSession> {
    const session = await this.findOne(id);
    await this.customersService.findOne(customerId);
    session.customerId = customerId;
    const saved = await this.tableSessionsRepository.save(session);
    await this.sessionCustomersRepository.upsert({ tableSessionId: id, customerId }, ['tableSessionId', 'customerId']);
    await this.attachCustomerToOrders(id, customerId);
    await this.customersService.upsertVisit(customerId, session.outletId);
    return saved;
  }

  async listCustomers(id: number): Promise<TableSessionCustomerSummary[]> {
    const session = await this.findOne(id);
    const rows = await this.sessionCustomersRepository.find({ where: { tableSessionId: id }, relations: ['customer'] });
    if (session.customerId && !rows.some((row) => row.customerId === session.customerId)) {
      await this.sessionCustomersRepository.upsert({ tableSessionId: id, customerId: session.customerId }, ['tableSessionId', 'customerId']);
      return this.listCustomers(id);
    }
    return rows.filter((row) => row.customer).map((row) => ({ id: row.customer.id, name: row.customer.name, phone: row.customer.phone, loyaltyTier: null }));
  }

  async addCustomer(id: number, customerId: number): Promise<TableSessionCustomerSummary[]> {
    const session = await this.findOne(id);
    await this.customersService.findOne(customerId);
    await this.sessionCustomersRepository.upsert({ tableSessionId: id, customerId }, ['tableSessionId', 'customerId']);
    await this.attachCustomerToOrders(id, customerId);
    if (!session.customerId) {
      session.customerId = customerId;
    }
    const memberCount = await this.sessionCustomersRepository.count({ where: { tableSessionId: id } });
    session.guestCount = Math.max(memberCount, 1);
    await this.tableSessionsRepository.save(session);
    await this.customersService.upsertVisit(customerId, session.outletId);
    return this.listCustomers(id);
  }

  async removeCustomer(id: number, customerId: number): Promise<TableSessionCustomerSummary[]> {
    const session = await this.findOne(id);
    if (session.customerId === customerId) {
      throw new BadRequestException('The primary customer cannot be removed from a table session');
    }
    await this.sessionCustomersRepository.delete({ tableSessionId: id, customerId });
    const memberCount = await this.sessionCustomersRepository.count({ where: { tableSessionId: id } });
    session.guestCount = Math.max(memberCount, 1);
    await this.tableSessionsRepository.save(session);
    return this.listCustomers(id);
  }

  private async attachCustomerToOrders(tableSessionId: number, customerId: number): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO order_customers (order_id, customer_id)
       SELECT id, $2 FROM orders WHERE table_session_id = $1
       ON CONFLICT DO NOTHING`,
      [tableSessionId, customerId],
    );
  }

  /**
   * Ties a verified guest to a session that's already open (e.g. a staff
   * walk-in with no customer on record yet, or a second guest joining the
   * same table). Never overwrites a customerId that's already set — the
   * session keeps its original customer of record.
   */
  async attachCustomerIfMissing(
    id: number,
    customerId: number,
  ): Promise<TableSession> {
    const session = await this.findOne(id);
    // Captured before the upsert below (which is otherwise idempotent) so a
    // guest re-opening/refreshing their own already-joined session doesn't
    // re-fire the "guest checked in" notification on every visit — only an
    // actually new party member should.
    const wasAlreadyMember =
      (await this.sessionCustomersRepository.findOne({ where: { tableSessionId: id, customerId } })) !== null;
    await this.sessionCustomersRepository.upsert({ tableSessionId: id, customerId }, ['tableSessionId', 'customerId']);
    await this.attachCustomerToOrders(id, customerId);
    let saved = session;
    if (session.customerId === null) {
      session.customerId = customerId;
    }
    const members = await this.listCustomers(id);
    session.guestCount = Math.max(members.length, 1);
    saved = await this.tableSessionsRepository.save(session);
    // A session being active should already imply the table is 'occupied',
    // but staff can reset a table's status without ending its session
    // (setStatus has no guard against that) — reconcile it here so a guest
    // joining an already-open session doesn't get stuck seeing a stale
    // 'available'/'cleaning'/'reserved' table.
    const table = await this.diningTablesService.findOne(session.diningTableId);
    if (table.status !== 'occupied') {
      await this.diningTablesService.setStatus(session.diningTableId, 'occupied');
    }
    // First time this session gets a customer of record — counts as one
    // dine-in visit. The no-op guard above means this only ever fires once
    // per session, even if more guests place orders on it afterwards.
    await this.customersService.upsertVisit(customerId, session.outletId);

    if (!wasAlreadyMember) {
      // Fire-and-forget: the guest's own join response doesn't depend on
      // this, and a notification hiccup shouldn't fail an otherwise-
      // successful join.
      this.getCheckInNotificationPositions()
        .then((positionSlugs) => this.notificationsService.getUserIdsByPosition(session.outletId, positionSlugs))
        .then(async (recipientUserIds) => {
          const notification = await this.notificationsService.create(
            {
              outletId: session.outletId,
              type: 'guest_checked_in',
              title: `${table.name} — guest checked in`,
              body: `${saved.guestCount} guest(s)`,
              tableName: table.name,
              data: JSON.stringify({ tableSessionId: saved.id }),
            },
            recipientUserIds,
          );
          this.gateway.notifyUsersNotificationCreated(recipientUserIds, notification);
        })
        .catch((error: Error) =>
          this.logger.error(`Failed to create guest_checked_in notification for session ${saved.id}: ${error.message}`),
        );
    }

    return saved;
  }

  /**
   * Shared by every guest-facing entry point (place an order, call staff, ...):
   * reuses the table's open session if there is one (attaching the customer
   * if it doesn't have one yet), otherwise opens a fresh 'qr_order' session.
   * Guarantees a guest interacting with a table is always tied to a session,
   * and that session is always tied to a phone-verified customer.
   */
  /**
   * Scan-time occupancy: reuses the table's open session, or opens one with
   * no customer of record yet. Deliberately does NOT require a verified
   * customer — a diner who has just scanned the QR hasn't entered a phone
   * number, and making the table wait until checkout meant it read as
   * 'available' to staff while people were sitting at it.
   *
   * The customer is attached later by ensureActiveForGuest() via
   * attachCustomerIfMissing() (ordering, calling staff), which is also what
   * counts the dine-in visit — so nothing is double-counted by opening the
   * session early.
   */
  async ensureActiveForScan(
    diningTableId: number,
    outletId: number,
  ): Promise<TableSession> {
    const existing = await this.findActiveForTable(diningTableId);
    if (existing) return existing;
    return this.create({ outletId, diningTableId, source: 'qr_order' }, null);
  }

  async ensureActiveForGuest(
    diningTableId: number,
    outletId: number,
    customerId: number,
  ): Promise<TableSession> {
    const existing = await this.findActiveForTable(diningTableId);
    if (!existing) {
      return this.create(
        { outletId, diningTableId, source: 'qr_order', customerId },
        null,
      );
    }
    return this.attachCustomerIfMissing(existing.id, customerId);
  }

  /**
   * create()'s outlet/table/customer/reservation existence checks, split out
   * so a caller that embeds session creation inside a larger transaction
   * (see OrdersService#openTableWithOrder) can run the same validation up
   * front without duplicating it. They have no dependency on each other, so
   * they run as one round trip instead of up to four serialized ones.
   * `diningTable` is returned (not re-fetched later) purely to read its
   * `.name` for the notification in runPostCreateSideEffects().
   */
  async validateCreateInputs(dto: CreateTableSessionDto): Promise<DiningTable> {
    const [, diningTable] = await Promise.all([
      this.outletsService.findOne(dto.outletId),
      this.diningTablesService.findOne(dto.diningTableId),
      dto.customerId !== undefined
        ? this.customersService.findOne(dto.customerId)
        : Promise.resolve(null),
      dto.reservationId !== undefined
        ? this.reservationsService.findOne(dto.reservationId)
        : Promise.resolve(null),
    ]);
    return diningTable;
  }

  /**
   * The two statements of create() that must be atomic (the open-session
   * check and the insert), taking the manager as a parameter so a caller
   * can run this inside its *own* `dataSource.transaction()` alongside other
   * writes that need to commit together with it (see
   * OrdersService#openTableWithOrder, which inserts the session's first
   * order in the same transaction).
   */
  async insertSession(
    manager: EntityManager,
    dto: CreateTableSessionDto,
    startedBy: number | null,
  ): Promise<TableSession> {
    await this.assertNoOpenSession(dto.diningTableId, manager);

    const session = manager.create(TableSession, {
      outletId: dto.outletId,
      diningTableId: dto.diningTableId,
      guestCount: dto.guestCount ?? 1,
      source: dto.source ?? 'staff',
      customerId: dto.customerId ?? null,
      reservationId: dto.reservationId ?? null,
      status: 'active',
      startedAt: new Date(),
      startedBy,
    });
    // The assertNoOpenSession check above is read-then-write, not atomic —
    // two concurrent requests (e.g. a guest QR scan racing a staff "start
    // sale" tap) can both pass it before either insert commits. The unique
    // index (idx_table_sessions_one_open_per_table) is the actual guard;
    // this just turns its 23505 into the same ConflictException the
    // pre-check throws, instead of a raw driver error.
    let saved: TableSession;
    try {
      saved = await manager.save(session);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string })?.code === '23505'
      ) {
        throw new ConflictException(
          `Dining table ${dto.diningTableId} already has an open session`,
        );
      }
      throw error;
    }
    if (dto.customerId !== undefined) {
      await manager.insert(TableSessionCustomer, {
        tableSessionId: saved.id,
        customerId: dto.customerId,
      });
    }
    return saved;
  }

  /**
   * Post-commit work for a session insertSession() just committed: three
   * independent writes (table status, customer visit stats, notification
   * row) — none reads another's result.
   *
   * By default they run concurrently (three pool connections at once),
   * because for TableSessionsService#create() this is awaited *before* the
   * response is sent — each is required for correctness the client can
   * observe immediately after (table status on the next floor-board fetch,
   * visit count on the next customer lookup, the notification row existing
   * before it's broadcast), so the extra concurrency is worth it there to
   * keep the response fast.
   *
   * `sequential: true` is for callers that already returned their response
   * and are running this fire-and-forget (see
   * OrdersService#openTableWithOrder): nothing is waiting on these writes
   * anymore, so there's no latency reason to hold 3 pool connections at
   * once — and doing so was racing the client's own post-response refetch
   * burst for the same limited PgBouncer session pool (see app.module.ts's
   * `max`/`min` comment), tipping it over the ceiling and surfacing as 500s
   * on unrelated concurrent requests. One connection at a time avoids that.
   *
   * The realtime push itself is always fire-and-forget — wrapped so a
   * broadcast failure logs instead of surfacing as a 500 for a session
   * that's already durably committed.
   */
  async runPostCreateSideEffects(
    dto: CreateTableSessionDto,
    saved: TableSession,
    diningTable: DiningTable,
    startedBy: number | null,
    options?: { sequential?: boolean },
  ): Promise<void> {
    const setStatus = () =>
      this.diningTablesService.setStatus(dto.diningTableId, 'occupied');
    const upsertVisit = () =>
      dto.customerId !== undefined
        ? // First time this session gets a customer of record — counts as
          // one dine-in visit (mirrors the guard in attachCustomerIfMissing()).
          // outletId was already validated above — skip upsertVisit's own check.
          this.customersService.upsertVisit(dto.customerId, dto.outletId, {
            skipOutletValidation: true,
          })
        : Promise.resolve(null);
    // The session insert is already committed by this point — a notification
    // hiccup shouldn't fail this otherwise-successful request, so failures
    // here are logged rather than thrown.
    //
    // A guest-opened session (source: 'qr_order', see ensureActiveForGuest/
    // ensureActiveForScan) gets a distinct 'guest_checked_in' type scoped to
    // whichever positions Settings > Notifications configures (default
    // waiter+kitchen) — a staff-started session keeps the generic 'system'
    // notification broadcast to every active staff member, unchanged.
    const isGuestCheckIn = dto.source === 'qr_order';
    const createNotification = async (): Promise<{
      notification: Notification;
      recipientUserIds?: number[];
    } | null> => {
      try {
        if (isGuestCheckIn) {
          const positionSlugs = await this.getCheckInNotificationPositions();
          const recipientUserIds = await this.notificationsService.getUserIdsByPosition(
            dto.outletId,
            positionSlugs,
          );
          const notification = await this.notificationsService.create(
            {
              outletId: dto.outletId,
              type: 'guest_checked_in',
              title: `${diningTable.name} — guest checked in`,
              body: `${saved.guestCount} guest(s)`,
              tableName: diningTable.name,
              actorUserId: startedBy,
              data: JSON.stringify({ tableSessionId: saved.id }),
            },
            recipientUserIds,
          );
          return { notification, recipientUserIds };
        }
        const notification = await this.notificationsService.create({
          outletId: dto.outletId,
          type: 'system',
          title: `${diningTable.name} — guests checked in`,
          body: `${saved.guestCount} guest(s)`,
          tableName: diningTable.name,
          actorUserId: startedBy,
          data: JSON.stringify({ tableSessionId: saved.id }),
        });
        return { notification };
      } catch (error) {
        this.logger.error(
          `Failed to create notification for table session ${saved.id}: ${(error as Error).message}`,
        );
        return null;
      }
    };

    let result: { notification: Notification; recipientUserIds?: number[] } | null;
    if (options?.sequential) {
      await setStatus();
      await upsertVisit();
      result = await createNotification();
    } else {
      [, , result] = await Promise.all([
        setStatus(),
        upsertVisit(),
        createNotification(),
      ]);
    }

    if (!result) return;
    try {
      if (result.recipientUserIds) {
        this.gateway.notifyUsersNotificationCreated(result.recipientUserIds, result.notification);
      } else {
        this.gateway.notifyNotificationCreated(result.notification);
      }
    } catch (error) {
      this.logger.error(
        `Failed to broadcast notification for table session ${saved.id}: ${(error as Error).message}`,
      );
    }
  }

  /** startedBy is null for guest-opened (source: 'qr_order') sessions — no staff member initiated it. */
  async create(
    dto: CreateTableSessionDto,
    startedBy: number | null,
  ): Promise<TableSession> {
    const requestStart = Date.now();

    const diningTable = await this.validateCreateInputs(dto);
    const saved = await this.dataSource.transaction((manager) =>
      this.insertSession(manager, dto, startedBy),
    );
    await this.runPostCreateSideEffects(dto, saved, diningTable, startedBy);

    this.logger.debug(
      `create(${saved.id}) total=${Date.now() - requestStart}ms`,
    );

    return saved;
  }

  async end(id: number, endedBy: number): Promise<TableSession> {
    const session = await this.findOne(id);
    const outstanding = await this.ordersRepository.find({
      where: { tableSessionId: id, status: In(['pending', 'accepted', 'preparing', 'partially_ready', 'ready', 'partially_served', 'served']) },
      select: { id: true, dueAmount: true },
    });
    const amountDue = outstanding.reduce((sum, order) => sum + Number(order.dueAmount), 0);
    if (amountDue > 0.009) {
      throw new ConflictException(`Record payment of ${amountDue.toFixed(2)} before ending this table session`);
    }
    session.status = 'completed';
    session.endedAt = new Date();
    session.endedBy = endedBy;
    const saved = await this.tableSessionsRepository.save(session);

    await this.diningTablesService.setStatus(
      session.diningTableId,
      'available',
    );
    for (const diningTableId of session.mergedDiningTableIds ?? []) {
      await this.diningTablesService.setStatus(diningTableId, 'available');
    }

    await this.cancelEmptyPendingOrders(session.id, endedBy);

    const table = await this.diningTablesService.findOne(session.diningTableId);
    // Fire-and-forget: the session end above is already committed, so a
    // notification hiccup shouldn't fail this otherwise-successful request.
    this.notificationsService
      .create({
        outletId: session.outletId,
        type: 'system',
        title: `${table.name} — session ended`,
        tableName: table.name,
        actorUserId: endedBy,
        data: JSON.stringify({ tableSessionId: saved.id }),
      })
      .then((notification) => this.gateway.notifyNotificationCreated(notification))
      .catch((error: Error) =>
        this.logger.error(`Failed to create session-ended notification for table session ${saved.id}: ${error.message}`),
      );

    return saved;
  }

  /**
   * A session ending sometimes leaves behind a draft order that never had
   * any items added (e.g. a table opened and then closed without ordering)
   * — still 'pending'/grandTotal 0. Left alone it sits in order lists
   * forever as a 0-amount "unpaid" order, so it's auto-cancelled here
   * rather than requiring staff to clean it up by hand.
   */
  private async cancelEmptyPendingOrders(
    tableSessionId: number,
    cancelledBy: number,
  ): Promise<void> {
    const emptyOrders = await this.ordersRepository.find({
      where: { tableSessionId, status: 'pending', grandTotal: 0 },
    });
    if (emptyOrders.length === 0) {
      return;
    }
    const now = new Date();
    for (const order of emptyOrders) {
      order.status = 'cancelled';
      order.paymentStatus = 'cancelled';
      order.cancelledAt = now;
      order.cancelledBy = cancelledBy;
      order.cancelReason = 'Table closed with no items ordered';
    }
    await this.ordersRepository.save(emptyOrders);
  }

  /** Moves an in-progress session to a different table (e.g. guests relocate before paying). */
  async transfer(
    id: number,
    dto: TransferTableSessionDto,
    transferredBy: number,
  ): Promise<TableSession> {
    const session = await this.findOne(id);

    if (!OPEN_SESSION_STATUSES.includes(session.status)) {
      throw new ConflictException(
        `Table session ${id} is not open (status: ${session.status})`,
      );
    }
    if (dto.newDiningTableId === session.diningTableId) {
      throw new ConflictException(
        `Table session ${id} is already on table ${dto.newDiningTableId}`,
      );
    }

    const newTable = await this.diningTablesService.findOne(
      dto.newDiningTableId,
    );
    if (newTable.outletId !== session.outletId) {
      throw new BadRequestException(
        `Dining table ${dto.newDiningTableId} does not belong to outlet ${session.outletId}`,
      );
    }

    const oldDiningTableId = session.diningTableId;
    const oldMergedDiningTableIds = session.mergedDiningTableIds ?? [];

    const saved = await this.dataSource.transaction(async (manager) => {
      await this.assertNoOpenSession(dto.newDiningTableId, manager);

      session.diningTableId = dto.newDiningTableId;
      session.mergedDiningTableIds = [];
      session.transferredBy = transferredBy;
      session.transferredAt = new Date();
      return manager.save(session);
    });

    await this.diningTablesService.setStatus(oldDiningTableId, 'available');
    for (const diningTableId of oldMergedDiningTableIds) {
      await this.diningTablesService.setStatus(diningTableId, 'available');
    }
    await this.diningTablesService.setStatus(dto.newDiningTableId, 'occupied');

    return saved;
  }

  /** Combines every open order from one occupied table into another table's active session. */
  async merge(
    id: number,
    dto: MergeTableSessionDto,
    mergedBy: number,
  ): Promise<TableSession> {
    const source = await this.findOne(id);
    if (!OPEN_SESSION_STATUSES.includes(source.status)) {
      throw new ConflictException(`Table session ${id} is not open`);
    }
    if (dto.targetDiningTableId === source.diningTableId || (source.mergedDiningTableIds ?? []).includes(dto.targetDiningTableId)) {
      throw new ConflictException('Choose a different occupied table');
    }

    const targetTable = await this.diningTablesService.findOne(dto.targetDiningTableId);
    if (targetTable.outletId !== source.outletId) {
      throw new BadRequestException('Tables must belong to the same outlet');
    }

    const mergedSession = await this.dataSource.transaction(async (manager) => {
      const target = await manager.createQueryBuilder(TableSession, 'session')
        .setLock('pessimistic_write')
        .where('session.status IN (:...statuses)', { statuses: OPEN_SESSION_STATUSES })
        .andWhere('(session.diningTableId = :tableId OR session.mergedDiningTableIds @> :tableIds)', {
          tableId: dto.targetDiningTableId,
          tableIds: JSON.stringify([dto.targetDiningTableId]),
        })
        .getOne();
      if (!target) throw new ConflictException('The selected table no longer has an active session');
      if (target.id === source.id) throw new ConflictException('These tables already share a session');
      if (target.outletId !== source.outletId) throw new BadRequestException('Tables must belong to the same outlet');

      const sourceSession = await manager.findOne(TableSession, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!sourceSession || !OPEN_SESSION_STATUSES.includes(sourceSession.status)) {
        throw new ConflictException(`Table session ${id} is no longer open`);
      }

      await this.mergeOpenOrdersIntoOne(
        manager,
        target.id,
        sourceSession.id,
        mergedBy,
      );

      await manager.query(
        `UPDATE orders SET table_session_id = $1 WHERE table_session_id = $2 AND status NOT IN ('completed', 'cancelled')`,
        [target.id, sourceSession.id],
      );
      await manager.query(
        `INSERT INTO table_session_customers (table_session_id, customer_id)
         SELECT $1, customer_id FROM table_session_customers WHERE table_session_id = $2
         ON CONFLICT DO NOTHING`,
        [target.id, sourceSession.id],
      );
      if (sourceSession.customerId) {
        await manager.query(
          `INSERT INTO table_session_customers (table_session_id, customer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [target.id, sourceSession.customerId],
        );
        if (!target.customerId) target.customerId = sourceSession.customerId;
      }

      // Older merges recorded the source tables in the target session's
      // mergedDiningTableIds. Remove them so these tables stop resolving to
      // the destination session and can be seated again.
      const sourceTableIds = new Set([
        sourceSession.diningTableId,
        ...(sourceSession.mergedDiningTableIds ?? []),
      ]);
      target.mergedDiningTableIds = (target.mergedDiningTableIds ?? []).filter(
        (diningTableId) => !sourceTableIds.has(diningTableId),
      );

      const memberCount = await manager.query(
        `SELECT COUNT(DISTINCT customer_id)::int AS count FROM table_session_customers WHERE table_session_id = $1`,
        [target.id],
      );
      target.guestCount = dto.guestCount ?? Math.max(
        Number(memberCount[0]?.count ?? 0),
        target.guestCount,
        sourceSession.guestCount,
      );
      sourceSession.status = 'completed';
      sourceSession.endedAt = new Date();
      sourceSession.endedBy = mergedBy;
      await manager.save(target);
      await manager.save(sourceSession);
      return target;
    });

    // Combining transfers the source session's orders into the target session;
    // the source table itself is released for the next party.
    await this.diningTablesService.setStatus(source.diningTableId, 'available');
    for (const diningTableId of source.mergedDiningTableIds ?? []) {
      await this.diningTablesService.setStatus(diningTableId, 'available');
    }

    return mergedSession;
  }

  /** Consolidates the active order records from both sessions into one bill. */
  private async mergeOpenOrdersIntoOne(
    manager: EntityManager,
    targetSessionId: number,
    sourceSessionId: number,
    mergedBy: number,
  ): Promise<void> {
    const activeOrders = await manager.createQueryBuilder(Order, 'order')
      .setLock('pessimistic_write')
      .where('order.tableSessionId IN (:...sessionIds)', {
        sessionIds: [targetSessionId, sourceSessionId],
      })
      .andWhere("order.status NOT IN ('completed', 'cancelled')")
      .orderBy('order.createdAt', 'ASC')
      .getMany();
    if (activeOrders.length < 2) return;

    const targetOrder = activeOrders.find(
      (order) => order.tableSessionId === targetSessionId,
    ) ?? activeOrders[0];
    if (activeOrders.some((order) => order.invoiceNumber)) {
      throw new ConflictException(
        'Orders with generated invoices cannot be combined into one order',
      );
    }

    const sourceOrders = activeOrders.filter((order) => order.id !== targetOrder.id);
    const sourceOrderIds = sourceOrders.map((order) => order.id);
    const sum = (read: (order: Order) => number) =>
      activeOrders.reduce((total, order) => total + Number(read(order) || 0), 0);

    // Keep item IDs intact so kitchen tickets, item notes and ingredient
    // reservations remain attached while the items move to the single bill.
    await manager.query(
      `UPDATE order_items SET order_id = $1, table_session_id = $2 WHERE order_id = ANY($3::bigint[])`,
      [targetOrder.id, targetSessionId, sourceOrderIds],
    );
    for (const table of [
      'kitchen_tickets',
      'order_payments',
      'order_assignments',
      'customer_credit_transactions',
      'loyalty_transactions',
    ]) {
      await manager.query(
        `UPDATE ${table} SET order_id = $1 WHERE order_id = ANY($2::bigint[])`,
        [targetOrder.id, sourceOrderIds],
      );
    }

    const statusRank: Record<string, number> = {
      pending: 0,
      accepted: 1,
      preparing: 2,
      partially_ready: 3,
      ready: 4,
      partially_served: 5,
      served: 6,
    };
    targetOrder.status = activeOrders.reduce((mostAdvanced, order) =>
      (statusRank[order.status] ?? -1) > (statusRank[mostAdvanced] ?? -1)
        ? order.status
        : mostAdvanced,
    targetOrder.status);
    targetOrder.subtotal = sum((order) => order.subtotal);
    targetOrder.discountType = null;
    targetOrder.discountValue = 0;
    targetOrder.discountAmount = sum((order) => order.discountAmount);
    targetOrder.serviceChargeAmount = sum((order) => order.serviceChargeAmount);
    targetOrder.taxAmount = sum((order) => order.taxAmount);
    targetOrder.grandTotal = sum((order) => order.grandTotal);
    targetOrder.paidAmount = sum((order) => order.paidAmount);
    targetOrder.dueAmount = Math.max(0, targetOrder.grandTotal - targetOrder.paidAmount);
    targetOrder.refundedAmount = sum((order) => order.refundedAmount);
    targetOrder.loyaltyPointsEarned = sum((order) => order.loyaltyPointsEarned);
    targetOrder.loyaltyPointsRedeemed = sum((order) => order.loyaltyPointsRedeemed);
    targetOrder.loyaltyDiscountAmount = sum((order) => order.loyaltyDiscountAmount);
    targetOrder.updatedBy = mergedBy;
    targetOrder.paymentStatus = targetOrder.grandTotal <= 0.009
      ? 'unpaid'
      : targetOrder.dueAmount <= 0.009
      ? 'paid'
      : targetOrder.paidAmount > 0.009
        ? 'partial'
        : 'unpaid';
    await manager.save(targetOrder);

    const endedAt = new Date();
    for (const order of sourceOrders) {
      order.tableSessionId = targetSessionId;
      order.status = 'cancelled';
      order.paymentStatus = 'cancelled';
      order.cancelledAt = endedAt;
      order.cancelledBy = mergedBy;
      order.cancelReason = `Merged into order ${targetOrder.orderNumber}`;
      order.updatedBy = mergedBy;
      order.subtotal = 0;
      order.discountType = null;
      order.discountValue = 0;
      order.discountAmount = 0;
      order.serviceChargeAmount = 0;
      order.taxAmount = 0;
      order.grandTotal = 0;
      order.paidAmount = 0;
      order.dueAmount = 0;
      order.refundedAmount = 0;
      order.loyaltyPointsEarned = 0;
      order.loyaltyPointsRedeemed = 0;
      order.loyaltyDiscountAmount = 0;
    }
    await manager.save(sourceOrders);
  }

  private async assertNoOpenSession(
    diningTableId: number,
    manager: EntityManager,
  ): Promise<void> {
    const existing = await manager.createQueryBuilder(TableSession, 'session')
      .where('session.status IN (:...statuses)', { statuses: OPEN_SESSION_STATUSES })
      .andWhere('(session.diningTableId = :diningTableId OR session.mergedDiningTableIds @> :mergedTableIds)', {
        diningTableId,
        mergedTableIds: JSON.stringify([diningTableId]),
      })
      .getOne();
    if (existing) {
      throw new ConflictException(
        `Dining table ${diningTableId} already has an open session`,
      );
    }
  }
}
