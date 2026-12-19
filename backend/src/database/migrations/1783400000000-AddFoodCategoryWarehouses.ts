interface QueryRunnerLike {
  query(sql: string): Promise<unknown>;
}

export class AddFoodCategoryWarehouses1783400000000 {
  name = 'AddFoodCategoryWarehouses1783400000000';

  public async up(queryRunner: QueryRunnerLike): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.food_category_warehouses (
        id BIGSERIAL PRIMARY KEY,
        tenant_id BIGINT NOT NULL,
        outlet_id BIGINT NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE,
        food_category_id BIGINT NOT NULL REFERENCES public.food_categories(id) ON DELETE CASCADE,
        warehouse_id BIGINT NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
        CONSTRAINT food_category_warehouses_outlet_category_unique
          UNIQUE (tenant_id, outlet_id, food_category_id)
      )
    `);
    await queryRunner.query(`
      CREATE INDEX food_category_warehouses_tenant_warehouse_idx
      ON public.food_category_warehouses (tenant_id, warehouse_id)
    `);
    await queryRunner.query(`
      CREATE TRIGGER food_category_warehouses_tenant_id_trigger
      BEFORE INSERT OR UPDATE OF outlet_id ON public.food_category_warehouses
      FOR EACH ROW EXECUTE FUNCTION public.set_outlet_table_tenant_id()
    `);
    await queryRunner.query(`ALTER TABLE public.food_category_warehouses ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE public.food_category_warehouses FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON public.food_category_warehouses
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::BIGINT)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::BIGINT)
    `);
  }

  public async down(queryRunner: QueryRunnerLike): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.food_category_warehouses`);
  }
}
