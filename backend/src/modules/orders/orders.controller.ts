import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ExposeResponseFields } from '../../common/interceptors/expose-response-fields.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { OutletAccessService } from '../auth/outlet-access.service';
import { PermissionsService } from '../auth/permissions.service';
import { CurrentCustomer } from '../customer-auth/decorators/current-customer.decorator';
import { CustomerJwtAuthGuard } from '../customer-auth/guards/customer-jwt-auth.guard';
import { OptionalCustomerJwtAuthGuard } from '../customer-auth/guards/optional-customer-jwt-auth.guard';
import { resolveOrderingIdentity } from '../customer-auth/require-verified-customer.util';
import type { CustomerJwtPayload } from '../customer-auth/types/customer-jwt-payload';
import { DiningTablesService } from '../dining-tables/dining-tables.service';
import { KitchenTicketsService } from '../kitchen-tickets/kitchen-tickets.service';
import { OutletsService } from '../outlets/outlets.service';
import { assertQrAccess } from '../outlets/qr-access.util';
import { TableSessionsService } from '../table-sessions/table-sessions.service';
import { User } from '../users/entities/user.entity';
import { CreateGuestOrderDto } from './dto/create-guest-order.dto';
import { CreateOrderItemDto } from './dto/create-order-item.dto';
import { CreateOrderItemsBatchDto } from './dto/create-order-item-batch.dto';
import { SendOrderItemsDto } from './dto/send-order-items.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { ListOrdersQueryDto } from './dto/list-orders-query.dto';
import { RedeemLoyaltyPointsDto } from './dto/redeem-loyalty-points.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { UpdateOrderDto } from './dto/update-order.dto';
import type { OrderStatus } from './entities/order.entity';
import { OrdersService } from './orders.service';

/** A guest may only back out before the kitchen has made real progress on their order. */
const GUEST_CANCELLABLE_STATUSES: OrderStatus[] = ['pending', 'accepted'];

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly kitchenTicketsService: KitchenTicketsService,
    private readonly diningTablesService: DiningTablesService,
    private readonly tableSessionsService: TableSessionsService,
    private readonly outletAccess: OutletAccessService,
    private readonly permissionsService: PermissionsService,
    private readonly outletsService: OutletsService,
  ) {}

  /**
   * Every staff-facing order endpoint below resolves the order and asserts
   * outlet access through this single choke point before doing anything
   * else — see OutletAccessService. Returns the order so callers that need
   * it anyway (most do) don't re-fetch.
   */
  private async assertOrderAccess(orderId: number, user: User) {
    const order = await this.ordersService.findOne(orderId);
    await this.outletAccess.assertOutletAccess(user.id, order.outletId);
    return order;
  }

  @Public()
  @UseGuards(OptionalCustomerJwtAuthGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('guest')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Guest self-ordering from /guest — requires a customer session in login mode; quick_order mode permits anonymous ordering after its QR access check. Opens a table session (source: qr_order) if the table has none yet.',
  })
  async createGuestOrder(
    @Body() dto: CreateGuestOrderDto,
    @CurrentCustomer() customer: CustomerJwtPayload | null,
    @Req() req: Request,
  ) {
    const table = await this.diningTablesService.findByCode(dto.tableCode);
    const outlet = await this.outletsService.findOne(table.outletId);
    const customerId = resolveOrderingIdentity(
      customer ?? { sub: null, type: 'guest' },
      outlet,
      'to order',
    );

    if (outlet.qrOrderingMode === 'quick_order') {
      // Per-order re-check, not just at join time: a guest may have left the
      // geofence/network since joining, and the guest JWT stays valid for the
      // rest of its lifetime otherwise. Anonymous requests are also checked
      // here, so quick_order does not depend on a browser token surviving.
      assertQrAccess(outlet, { ip: req.ip ?? '', lat: dto.latitude, lon: dto.longitude });
    }

    const session = customerId !== null
      ? await this.tableSessionsService.ensureActiveForGuest(table.id, table.outletId, customerId)
      : await this.tableSessionsService.ensureActiveForScan(table.id, table.outletId);

    return this.ordersService.createFromGuest(
      table.outletId,
      session.id,
      customerId,
      dto.items,
      table.id,
      table.name,
    );
  }

  @Public()
  @UseGuards(CustomerJwtAuthGuard)
  @Post('guest/:id/cancel')
  @ApiOperation({
    summary:
      "Lets a verified guest cancel the table's shared order — only while it's 'pending' or 'accepted' (before the kitchen has made real progress), and only for the table they're actually sitting at.",
  })
  async cancelGuestOrder(
    @Param('id', ParseIntPipe) id: number,
    @Query('tableCode') tableCode: string,
    @CurrentCustomer() customer: CustomerJwtPayload,
  ) {
    // Ownership isn't checked against a single customerId here — the order
    // is a shared cart for the whole table (see OrdersService.createFromGuest),
    // so any phone-verified guest at the table can cancel it. What IS
    // checked is that the order actually belongs to the requester's own
    // table's current session — resolved the same way myGuestOrders (see
    // below) resolves it, from tableCode -> table -> latest session, never
    // from a raw session/table id the client could just supply directly.
    // Without this, any verified guest could cancel any order at any table
    // by guessing/enumerating order ids.
    const table = await this.diningTablesService.findByCode(tableCode);
    const outlet = await this.outletsService.findOne(table.outletId);
    resolveOrderingIdentity(customer, outlet, 'to order');
    const session = await this.tableSessionsService.findLatestForTable(
      table.id,
    );
    if (!session) {
      throw new NotFoundException(`No active session for table ${tableCode}`);
    }

    const order = await this.ordersService.findOne(id);
    if (order.tableSessionId !== session.id) {
      throw new ForbiddenException('This order does not belong to your table');
    }
    if (!GUEST_CANCELLABLE_STATUSES.includes(order.status)) {
      throw new ConflictException(
        `Order ${id} can no longer be cancelled (status: ${order.status})`,
      );
    }
    return this.ordersService.updateStatus(id, { status: 'cancelled' }, null);
  }

  @Public()
  @UseGuards(CustomerJwtAuthGuard)
  @Get('guest/mine')
  @ApiOperation({
    summary:
      "The table's shared order(s) (with items) on this table's current visit, most recent first — for /guest order tracking.",
  })
  async myGuestOrders(
    @Query('tableCode') tableCode: string,
    @CurrentCustomer() customer: CustomerJwtPayload,
  ) {
    const table = await this.diningTablesService.findByCode(tableCode);
    const outlet = await this.outletsService.findOne(table.outletId);
    resolveOrderingIdentity(customer, outlet, 'to order');
    // Scoped to this table's latest session, not just the outlet — a phone
    // number's orders from a previous, unrelated visit must never surface
    // (or be cancellable) from today's table session. See findMineForCustomer.
    const session = await this.tableSessionsService.findLatestForTable(
      table.id,
    );
    if (!session) return [];
    return this.ordersService.findMineForCustomer(session.id);
  }

  @Get()
  @RequirePermissions('orders.view')
  @ExposeResponseFields('createdAt')
  @ApiOperation({
    summary:
      'Lists orders (paginated, optional search on orderNumber + outletId/status filters)',
  })
  async findAll(@Query() query: ListOrdersQueryDto, @CurrentUser() user: User) {
    const accessible = await this.outletAccess.getAccessibleOutletIds(user.id);
    if (accessible !== 'ALL' && query.outletId !== undefined) {
      await this.outletAccess.assertOutletAccess(user.id, query.outletId);
    }
    return this.ordersService.findAll(query, accessible);
  }

  @Get(':id')
  @RequirePermissions('orders.view')
  @ExposeResponseFields('createdAt', 'updatedAt')
  @ApiOperation({ summary: 'Gets an order' })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    // Not assertOrderAccess: the detail screen needs orderedByName, and
    // this variant resolves it in the same fetch the access check uses.
    const order = await this.ordersService.findOneWithOrderedBy(id);
    await this.outletAccess.assertOutletAccess(user.id, order.outletId);
    return order;
  }

  @Get(':id/status-history')
  @RequirePermissions('orders.view')
  @ExposeResponseFields('createdAt')
  @ApiOperation({
    summary: 'Every recorded status transition for an order, oldest first',
  })
  async listStatusHistory(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    await this.assertOrderAccess(id, user);
    return this.ordersService.listStatusHistory(id);
  }

  @Post()
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary: 'Creates an order (orderSource is hardcoded to pos)',
  })
  async create(@Body() dto: CreateOrderDto, @CurrentUser() user: User) {
    await this.outletAccess.assertOutletAccess(user.id, dto.outletId);
    return this.ordersService.create(dto, user.id);
  }

  @Patch(':id')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      'Updates order note/discount/tax/service-charge (recalculates totals)',
  })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderDto,
    @CurrentUser() user: User,
  ) {
    const order = await this.assertOrderAccess(id, user);
    // Discounting is a discretionary money decision, not routine order
    // editing — orders.manage alone (held by every waiter/cashier/bartender)
    // is not enough to change it. Only gate the request when it actually
    // tries to change the discount, so plain note edits stay unaffected.
    const changesDiscount =
      (dto.discountType !== undefined &&
        dto.discountType !== order.discountType) ||
      (dto.discountValue !== undefined &&
        dto.discountValue !== order.discountValue);
    if (changesDiscount) {
      const allowed = await this.permissionsService.hasPermission(
        user.id,
        'orders.discount',
      );
      if (!allowed) {
        throw new ForbiddenException(
          'Applying or changing a discount requires the orders.discount permission',
        );
      }
    }
    return this.ordersService.update(id, dto);
  }

  @Patch(':id/status')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      'Transitions order status (rejects invalid transitions; auto-logs order_status_histories; completing the last active order on a table auto-ends its session and frees the table)',
  })
  async updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: User,
  ) {
    await this.assertOrderAccess(id, user);
    // Cancelling an order writes off everything rung up on it — as
    // discretionary and hard-to-reverse as a discount/refund, so it needs
    // the same manager-tier gate rather than riding on orders.manage alone
    // (held by every waiter/cashier/bartender). See OrdersController#update
    // for the identical pattern on discounts.
    if (dto.status === 'cancelled') {
      const allowed = await this.permissionsService.hasPermission(
        user.id,
        'orders.delete',
      );
      if (!allowed) {
        throw new ForbiddenException(
          'Cancelling an order requires the orders.delete permission',
        );
      }
    }
    if (dto.status === 'completed' && dto.force) {
      // Force-completing voids whatever never got served — as discretionary
      // and hard-to-reverse as a cancellation, so it rides on the same
      // manager-tier gate rather than plain orders.manage.
      const allowed = await this.permissionsService.hasPermission(
        user.id,
        'orders.delete',
      );
      if (!allowed) {
        throw new ForbiddenException(
          'Force-completing an order requires the orders.delete permission',
        );
      }
    }
    return this.ordersService.updateStatus(id, dto, user.id);
  }

  @Post('table-sessions/:id/complete-all')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      "Completes every open order on a table session at once, once every one of them is fully paid — the other half of 'pay for the whole table at once' (see POST /table-sessions/:id/payments)",
  })
  async completeAllForTableSession(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    const session = await this.tableSessionsService.findOne(id);
    await this.outletAccess.assertOutletAccess(user.id, session.outletId);
    return this.ordersService.completeAllForTableSession(id, user.id);
  }

  @Post(':id/send-to-kitchen')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      "Moves every non-held 'stock_reserved' item to 'sent_to_kitchen' and creates a KitchenTicket per department represented (held items stay in the cart)",
  })
  async sendToKitchen(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendOrderItemsDto,
    @CurrentUser() user: User,
  ) {
    const order = await this.assertOrderAccess(id, user);
    return this.ordersService.sendToKitchen(id, user.id, dto.itemIds, { order });
  }

  @Post(':id/mark-ready-items-served')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      "Waitstaff 'Mark Delivered': bulk-moves every 'ready' item across all of the order's kitchen tickets to 'served'",
  })
  async markReadyItemsServed(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    const order = await this.assertOrderAccess(id, user);
    return this.kitchenTicketsService.markOrderReadyItemsServed(id, order);
  }

  @Post(':id/mark-ready-item-served/:ticketItemId')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary: "Waitstaff 'Mark Delivered': serves one ready kitchen item",
  })
  async markReadyItemServed(
    @Param('id', ParseIntPipe) id: number,
    @Param('ticketItemId', ParseIntPipe) ticketItemId: number,
    @CurrentUser() user: User,
  ) {
    const order = await this.assertOrderAccess(id, user);
    return this.kitchenTicketsService.markOrderReadyItemServed(
      id,
      ticketItemId,
      order,
    );
  }

  @Post(':id/fire-held-items')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      "'Fire Held Items': routes every held 'stock_reserved' item to the kitchen (un-holding as it goes)",
  })
  async fireHeldItems(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    await this.assertOrderAccess(id, user);
    return this.ordersService.fireHeldItems(id, user.id);
  }

  @Post(':id/loyalty/redeem')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary: 'Redeems loyalty points against an order (recalculates totals)',
  })
  async redeemLoyaltyPoints(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RedeemLoyaltyPointsDto,
    @CurrentUser() user: User,
  ) {
    await this.assertOrderAccess(id, user);
    return this.ordersService.redeemLoyaltyPoints(id, dto.points, user.id);
  }

  @Post(':id/items')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      'Adds an item to the order, snapshotting its current effective price at this outlet',
  })
  async addItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateOrderItemDto,
    @CurrentUser() user: User,
  ) {
    const order = await this.assertOrderAccess(id, user);
    return this.ordersService.addItem(id, dto, { order, createdBy: user.id });
  }

  @Post(':id/items/batch')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      'Adds multiple items in one request — used by the POS to push a locally-built cart in one round-trip',
  })
  async addItemsBatch(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateOrderItemsBatchDto,
    @CurrentUser() user: User,
  ) {
    const order = await this.assertOrderAccess(id, user);
    return this.ordersService.addItemsBatch(id, dto.items, { order, createdBy: user.id });
  }

  @Post(':id/invoice')
  @RequirePermissions('orders.manage')
  @ApiOperation({
    summary:
      'Generate an invoice for this order on-demand. Returns the order with invoiceNumber set.',
  })
  async issueInvoice(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    await this.assertOrderAccess(id, user);
    return this.ordersService.issueInvoice(id);
  }
}
