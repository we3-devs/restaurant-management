import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KitchenTicketsGateway } from '../kitchen-tickets/kitchen-tickets.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { WarehouseIngredientStock } from './entities/warehouse-ingredient-stock.entity';

const SCAN_INTERVAL_MS = 10 * 60_000;
// The scanner runs every 10 minutes. A 10-minute dedupe window expires
// before the next scan in practice, so persistent low stock generated a new
// notification on nearly every run. Keep one alert per ingredient/type per day.
const DEDUPE_WINDOW_MINUTES = 24 * 60;

interface LowStockRow {
  ingredientId: number;
  ingredientName: string;
  outletId: number;
  quantity: string;
  reorderLevel: string;
  minimumStock: string;
}

/**
 * Periodic sweep for low/out-of-stock ingredients. Lives here (rather than in
 * NotificationsModule) because it needs direct repository access to stock
 * levels — NotificationsModule stays a thin, generic feed so it doesn't have
 * to depend on every domain module.
 */
@Injectable()
export class InventoryAlertsProcessor {
  private readonly logger = new Logger(InventoryAlertsProcessor.name);

  constructor(
    @InjectRepository(WarehouseIngredientStock)
    private readonly stockRepository: Repository<WarehouseIngredientStock>,
    private readonly notificationsService: NotificationsService,
    private readonly gateway: KitchenTicketsGateway,
  ) {}

  @Interval(SCAN_INTERVAL_MS)
  async scan(): Promise<{ notified: number }> {
    try {
      return await this.runScan();
    } catch (err) {
      this.logger.error(`Inventory alerts scan failed: ${(err as Error).message}`);
      return { notified: 0 };
    }
  }

  private async runScan(): Promise<{ notified: number }> {
    this.logger.debug('Running inventory alerts scan');
    const rows = await this.stockRepository.manager
      .createQueryBuilder()
      .select('ingredient.id', 'ingredientId')
      .addSelect('ingredient.name', 'ingredientName')
      .addSelect('warehouse.outlet_id', 'outletId')
      .addSelect('stock.quantity', 'quantity')
      .addSelect('ingredient.reorder_level', 'reorderLevel')
      .addSelect('ingredient.minimum_stock', 'minimumStock')
      .from('warehouse_ingredient_stocks', 'stock')
      .innerJoin(
        'ingredients',
        'ingredient',
        'ingredient.id = stock.ingredient_id',
      )
      .innerJoin('warehouses', 'warehouse', 'warehouse.id = stock.warehouse_id')
      .where('ingredient.is_active = true')
      .andWhere(
        '(stock.quantity <= ingredient.reorder_level OR stock.quantity <= ingredient.minimum_stock)',
      )
      .getRawMany<LowStockRow>();

    let notified = 0;
    for (const row of rows) {
      // PostgreSQL returns bigint ids as strings from raw queries. Normalize
      // before writing the marker and JSON payload so existsRecent searches
      // for the exact representation stored in notification.data.
      const ingredientId = Number(row.ingredientId);
      const quantity = Number(row.quantity);
      const minimumStock = Number(row.minimumStock);
      const reorderLevel = Number(row.reorderLevel);
      const outOfStock = quantity <= 0;
      const type = outOfStock ? 'out_of_stock' : 'low_stock';
      // Include the legacy string form too, so the first corrected scan can
      // match and collapse notifications created before IDs were normalized.
      const marker = [
        `"ingredientId":${ingredientId}`,
        `"ingredientId":"${ingredientId}"`,
      ];

      const alreadyNotified = await this.notificationsService.existsRecent(
        row.outletId,
        type,
        marker,
        DEDUPE_WINDOW_MINUTES,
      );
      if (alreadyNotified) {
        await this.notificationsService.archiveOlderDuplicatesByMarker(
          row.outletId,
          type,
          marker,
        );
        continue;
      }

      const notification = await this.notificationsService.create({
        outletId: row.outletId,
        type,
        priority: outOfStock ? 'urgent' : 'high',
        title: outOfStock
          ? `${row.ingredientName} is out of stock`
          : `${row.ingredientName} is running low`,
        body: `On hand: ${quantity} (minimum stock ${minimumStock}, reorder level ${reorderLevel})`,
        data: JSON.stringify({ ingredientId }),
      });
      this.gateway.notifyNotificationCreated(notification);
      notified += 1;
    }

    if (notified > 0) {
      this.logger.log(`Inventory scan flagged ${notified} ingredient(s)`);
    }
    return { notified };
  }
}
