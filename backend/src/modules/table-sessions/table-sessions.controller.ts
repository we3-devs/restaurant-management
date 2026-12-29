import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { OutletAccessService } from '../auth/outlet-access.service';
import { User } from '../users/entities/user.entity';
import { CreateTableSessionDto } from './dto/create-table-session.dto';
import { AssignTableSessionCustomerDto } from './dto/assign-table-session-customer.dto';
import { ListTableSessionsQueryDto } from './dto/list-table-sessions-query.dto';
import { SetTableSessionCustomerDto } from './dto/set-table-session-customer.dto';
import { TransferTableSessionDto } from './dto/transfer-table-session.dto';
import { MergeTableSessionDto } from './dto/merge-table-session.dto';
import { SetTableSessionGuestCountDto } from './dto/set-table-session-guest-count.dto';
import { SetTableSessionNoteDto } from './dto/set-table-session-note.dto';
import { TableSessionsService } from './table-sessions.service';

@ApiTags('table-sessions')
@ApiBearerAuth()
@Controller('table-sessions')
export class TableSessionsController {
  constructor(
    private readonly tableSessionsService: TableSessionsService,
    private readonly outletAccess: OutletAccessService,
  ) {}

  /** Resolves the session and asserts outlet access — same choke-point pattern as OrdersController#assertOrderAccess. */
  private async assertSessionAccess(id: number, user: User) {
    const session = await this.tableSessionsService.findOne(id);
    await this.outletAccess.assertOutletAccess(user.id, session.outletId);
    return session;
  }

  @Get()
  @RequirePermissions('table-sessions.view')
  @ApiOperation({
    summary:
      'Lists table sessions (paginated, optional outletId/diningTableId/status filters)',
  })
  async findAll(
    @Query() query: ListTableSessionsQueryDto,
    @CurrentUser() user: User,
  ) {
    const accessible = await this.outletAccess.getAccessibleOutletIds(user.id);
    if (accessible !== 'ALL' && query.outletId !== undefined) {
      await this.outletAccess.assertOutletAccess(user.id, query.outletId);
    }
    return this.tableSessionsService.findAll(query, accessible);
  }

  @Get(':id')
  @RequirePermissions('table-sessions.view')
  @ApiOperation({
    summary:
      'Gets a table session, with outlet/table names and guest (customer) detail resolved',
  })
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    // findOneDetailed's own select already includes outletId — fetch once
    // and check access against that, instead of assertSessionAccess's plain
    // findOne() first (same row, paid for twice) followed by a second,
    // detailed fetch. The client never sees the row until the access check
    // below passes, so this isn't a wider read than before.
    const detail = await this.tableSessionsService.findOneDetailed(id);
    await this.outletAccess.assertOutletAccess(user.id, detail.outletId);
    return detail;
  }

  @Post()
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({
    summary: 'Starts a table session (flips the table status to occupied)',
  })
  async create(@Body() dto: CreateTableSessionDto, @CurrentUser() user: User) {
    await this.outletAccess.assertOutletAccess(user.id, dto.outletId);
    return this.tableSessionsService.create(dto, user.id);
  }

  @Post(':id/end')
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({
    summary: 'Ends a table session (flips the table status back to available)',
  })
  async end(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.end(id, user.id);
  }

  @Post(':id/transfer')
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({
    summary:
      'Moves an in-progress session to a different table (same outlet, destination must be free)',
  })
  async transfer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TransferTableSessionDto,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.transfer(id, dto, user.id);
  }

  @Post(':id/merge')
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({ summary: 'Combines an open table session into another occupied table in the same outlet' })
  async merge(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MergeTableSessionDto,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.merge(id, dto, user.id);
  }

  @Post(':id/customer')
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({
    summary: "Sets or changes the table session's customer of record",
  })
  async setCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetTableSessionCustomerDto,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.setCustomer(id, dto.customerId);
  }

  @Post(':id/guest-count')
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({ summary: 'Sets the guest count for an open table session' })
  async setGuestCount(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetTableSessionGuestCountDto,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.setGuestCount(id, dto.guestCount);
  }

  @Post(':id/note')
  @RequirePermissions('table-sessions.manage')
  @ApiOperation({ summary: 'Sets the staff note for an open table session' })
  async setNote(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetTableSessionNoteDto,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.setNote(id, dto.note ?? null);
  }

  @Get(':id/customers')
  @RequirePermissions('table-sessions.view')
  async listCustomers(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.listCustomers(id);
  }

  @Post(':id/customers')
  @RequirePermissions('table-sessions.manage')
  async addCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignTableSessionCustomerDto,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.addCustomer(id, dto.customerId);
  }

  @Delete(':id/customers/:customerId')
  @RequirePermissions('table-sessions.manage')
  async removeCustomer(
    @Param('id', ParseIntPipe) id: number,
    @Param('customerId', ParseIntPipe) customerId: number,
    @CurrentUser() user: User,
  ) {
    await this.assertSessionAccess(id, user);
    return this.tableSessionsService.removeCustomer(id, customerId);
  }
}
