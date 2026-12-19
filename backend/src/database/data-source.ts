import { join } from 'node:path';
import '../config/load-env';
import { DataSource } from 'typeorm';

/**
 * CLI-only DataSource used by the TypeORM CLI (migration:generate/run/revert).
 * The running Nest app uses TypeOrmModule.forRootAsync in app.module.ts
 * instead — kept in sync manually since the CLI can't consume Nest DI.
 */
export const AppDataSource = new DataSource({
  type: 'postgres',
  // GitHub's manual migration workflow supplies DATABASE_URL; local and
  // Render app environments can continue to use the individual DB_* values.
  ...(process.env.DATABASE_URL ? { url: process.env.DATABASE_URL } : {}),
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_DATABASE ?? 'restaurant',
  username: process.env.DB_USERNAME ?? 'postgres',
  password: process.env.DB_PASSWORD ?? '',
  synchronize: false,
  entities: ['src/modules/**/*.entity.ts'],
  // Legacy migrations live in the repo-root typeorm/ folder. New app-owned
  // migrations live beside this DataSource under src/database/migrations.
  // Resolve both from __dirname so the CLI works from any working directory.
  migrations: [
    join(__dirname, '..', '..', '..', 'typeorm', 'migrations', '*.ts'),
    join(__dirname, 'migrations', '*.ts'),
  ],
  // The Laravel schema already owns a "migrations" table (its own tracker,
  // incompatible schema) — TypeORM must track its own migrations elsewhere.
  migrationsTableName: 'typeorm_migrations',
});
