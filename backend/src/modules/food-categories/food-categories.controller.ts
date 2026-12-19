import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OutletAccessService } from '../auth/outlet-access.service';
import { RequirePermissions } from '../auth/decorators/require-permissions.decorator';
import { User } from '../users/entities/user.entity';
import { CreateFoodCategoryDto } from './dto/create-food-category.dto';
import { ListFoodCategoriesQueryDto } from './dto/list-food-categories-query.dto';
import { SetFoodCategoryWarehouseDto } from './dto/set-food-category-warehouse.dto';
import { UpdateFoodCategoryDto } from './dto/update-food-category.dto';
import { FoodCategoriesService } from './food-categories.service';

@ApiTags('food-categories')
@ApiBearerAuth()
@Controller('food-categories')
export class FoodCategoriesController {
  constructor(
    private readonly foodCategoriesService: FoodCategoriesService,
    private readonly outletAccess: OutletAccessService,
  ) {}

  @Get()
  @RequirePermissions('food-categories.view')
  @ApiOperation({
    summary:
      'Lists food categories (paginated, optional search + parentId filter)',
  })
  findAll(@Query() query: ListFoodCategoriesQueryDto) {
    return this.foodCategoriesService.findAll(query);
  }

  // Must come before @Get(':id') — see foods.controller.ts's same-shaped route.
  @Public()
  @Get('public')
  @ApiOperation({
    summary:
      'Guest-facing category listing for /guest ordering (active categories only, trimmed fields, no auth required)',
  })
  findAllPublic(@Query() query: ListFoodCategoriesQueryDto) {
    return this.foodCategoriesService.findAllPublic(query);
  }

  @Get(':id')
  @RequirePermissions('food-categories.view')
  @ApiOperation({ summary: 'Gets a food category' })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.foodCategoriesService.findOne(id);
  }

  @Get(':id/warehouse')
  @RequirePermissions('food-categories.view')
  @ApiOperation({ summary: 'Gets the warehouse used for a food category at an outlet' })
  async getWarehouseSelection(
    @Param('id', ParseIntPipe) id: number,
    @Query('outletId', ParseIntPipe) outletId: number,
    @CurrentUser() user: User,
  ) {
    await this.outletAccess.assertOutletAccess(user.id, outletId);
    return this.foodCategoriesService.getWarehouseSelection(id, outletId);
  }

  @Patch(':id/warehouse')
  @RequirePermissions('food-categories.manage')
  @ApiOperation({ summary: 'Sets or resets the stock warehouse for a food category at an outlet' })
  async setWarehouseSelection(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetFoodCategoryWarehouseDto,
    @CurrentUser() user: User,
  ) {
    await this.outletAccess.assertOutletAccess(user.id, dto.outletId);
    return this.foodCategoriesService.setWarehouseSelection(
      id,
      dto.outletId,
      dto.warehouseId ?? null,
    );
  }

  @Post()
  @RequirePermissions('food-categories.manage')
  @ApiOperation({ summary: 'Creates a food category' })
  create(@Body() dto: CreateFoodCategoryDto) {
    return this.foodCategoriesService.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('food-categories.manage')
  @ApiOperation({
    summary:
      'Updates a food category (slug is immutable; parentId may be reassigned)',
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFoodCategoryDto,
  ) {
    return this.foodCategoriesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('food-categories.manage')
  @ApiOperation({ summary: 'Soft-deletes a food category' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.foodCategoriesService.remove(id);
  }
}
