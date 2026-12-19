import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, QueryFailedError, Repository } from 'typeorm';
import { PaginatedResponse } from '../../common/dto/paginated-response.interface';
import { CreateFoodCategoryDto } from './dto/create-food-category.dto';
import { ListFoodCategoriesQueryDto } from './dto/list-food-categories-query.dto';
import { UpdateFoodCategoryDto } from './dto/update-food-category.dto';
import { FoodCategory } from './entities/food-category.entity';
import { FoodCategoryWarehouse } from './entities/food-category-warehouse.entity';
import { TenantContext } from '../../common/tenant/tenant-context';
import { scopedWhere, tenantFields } from '../../common/tenant/tenant-scope';
import { WarehousesService } from '../warehouses/warehouses.service';

export interface PublicFoodCategory {
  id: number;
  parentId: number | null;
  name: string;
}

@Injectable()
export class FoodCategoriesService {
  constructor(
    @InjectRepository(FoodCategory)
    private readonly categoriesRepository: Repository<FoodCategory>,
    @InjectRepository(FoodCategoryWarehouse)
    private readonly categoryWarehousesRepository: Repository<FoodCategoryWarehouse>,
    private readonly tenantContext: TenantContext,
    private readonly warehousesService: WarehousesService,
  ) {}

  /** Guest-facing category listing for /guest ordering — active categories only, trimmed fields. */
  async findAllPublic(
    query: ListFoodCategoriesQueryDto,
  ): Promise<PaginatedResponse<PublicFoodCategory>> {
    const { page, limit, search, parentId } = query;
    let where: FindOptionsWhere<FoodCategory> = { isActive: true };
    if (parentId !== undefined) {
      where.parentId = parentId;
    }
    if (search) {
      where.name = ILike(`%${search}%`);
    }
    where = scopedWhere(this.tenantContext, where);

    const [categories, total] = await this.categoriesRepository.findAndCount({
      where,
      order: { sortOrder: 'ASC', name: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: categories.map((category) => ({
        id: category.id,
        parentId: category.parentId,
        name: category.name,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findAll(
    query: ListFoodCategoriesQueryDto,
  ): Promise<PaginatedResponse<FoodCategory>> {
    const { page, limit, search, parentId } = query;
    let where: FindOptionsWhere<FoodCategory> = {};
    if (parentId !== undefined) {
      where.parentId = parentId;
    }
    if (search) {
      where.name = ILike(`%${search}%`);
    }
    where = scopedWhere(this.tenantContext, where);

    const [categories, total] = await this.categoriesRepository.findAndCount({
      where,
      order: { sortOrder: 'ASC', name: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: categories,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  /** Internal lookup used by FoodsService to validate a foodCategoryId. */
  async findOne(id: number): Promise<FoodCategory> {
    const category = await this.categoriesRepository.findOne({
      where: scopedWhere(this.tenantContext, { id }),
    });
    if (!category) {
      throw new NotFoundException(`Food category ${id} not found`);
    }
    return category;
  }

  async getWarehouseAssignmentsForOutlet(
    outletId: number,
    categoryIds: number[],
  ): Promise<Map<number, number>> {
    if (categoryIds.length === 0) return new Map();
    const assignments = await this.categoryWarehousesRepository.find({
      where: scopedWhere(this.tenantContext, {
        outletId,
        foodCategoryId: In([...new Set(categoryIds)]),
      }),
    });
    return new Map(
      assignments.map((assignment) => [assignment.foodCategoryId, assignment.warehouseId]),
    );
  }

  async getWarehouseSelection(categoryId: number, outletId: number) {
    await this.findOne(categoryId);
    const assignment = await this.categoryWarehousesRepository.findOne({
      where: scopedWhere(this.tenantContext, { outletId, foodCategoryId: categoryId }),
    });
    const warehouse = assignment
      ? await this.warehousesService.findOne(assignment.warehouseId)
      : await this.warehousesService.findDefaultForOutlet(outletId).catch(() => null);

    return {
      warehouseId: assignment?.warehouseId ?? null,
      effectiveWarehouseId: warehouse?.id ?? null,
      effectiveWarehouseName: warehouse?.name ?? null,
      usesDefault: assignment === null,
    };
  }

  async setWarehouseSelection(
    categoryId: number,
    outletId: number,
    warehouseId: number | null,
  ) {
    await this.findOne(categoryId);
    const where = scopedWhere(this.tenantContext, { outletId, foodCategoryId: categoryId });
    const current = await this.categoryWarehousesRepository.findOne({ where });

    if (warehouseId === null) {
      if (current) await this.categoryWarehousesRepository.remove(current);
      return this.getWarehouseSelection(categoryId, outletId);
    }

    const warehouse = await this.warehousesService.findOne(warehouseId);
    if (warehouse.outletId !== outletId) {
      throw new BadRequestException('The warehouse must belong to the selected outlet');
    }
    if (!warehouse.isActive) {
      throw new BadRequestException('An inactive warehouse cannot be assigned to a food category');
    }

    if (current) {
      current.warehouseId = warehouseId;
      await this.categoryWarehousesRepository.save(current);
    } else {
      await this.categoryWarehousesRepository.save(
        this.categoryWarehousesRepository.create({
          outletId,
          foodCategoryId: categoryId,
          warehouseId,
          ...tenantFields(this.tenantContext),
        }),
      );
    }
    return this.getWarehouseSelection(categoryId, outletId);
  }

  async create(dto: CreateFoodCategoryDto): Promise<FoodCategory> {
    if (dto.parentId !== undefined) {
      await this.findOne(dto.parentId);
    }

    const category = this.categoriesRepository.create({
      parentId: dto.parentId ?? null,
      name: dto.name,
      slug: dto.slug,
      description: dto.description ?? null,
      image: dto.image ?? null,
      sortOrder: dto.sortOrder ?? 0,
      ...tenantFields(this.tenantContext),
    });

    try {
      return await this.categoriesRepository.save(category);
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string })?.code === '23505'
      ) {
        throw new ConflictException(
          `Category slug "${dto.slug}" is already in use`,
        );
      }
      throw error;
    }
  }

  async update(id: number, dto: UpdateFoodCategoryDto): Promise<FoodCategory> {
    const category = await this.findOne(id);

    if (dto.parentId !== undefined) {
      if (dto.parentId === id) {
        throw new BadRequestException('A category cannot be its own parent');
      }
      if (dto.parentId !== null) {
        await this.findOne(dto.parentId);
      }
      category.parentId = dto.parentId;
    }

    Object.assign(category, {
      ...(dto.name !== undefined && { name: dto.name }),
      ...(dto.description !== undefined && { description: dto.description }),
      ...(dto.image !== undefined && { image: dto.image }),
      ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    });

    return this.categoriesRepository.save(category);
  }

  async remove(id: number): Promise<void> {
    await this.findOne(id);
    // deleted_at column present — soft delete, matching the Departments/
    // Warehouses precedent, even though the food_categories FK is SET NULL
    // (hard delete would be safe FK-wise but would lose the category record).
    await this.categoriesRepository.softDelete(id);
  }
}
