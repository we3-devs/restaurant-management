interface QueryRunnerLike {
  query(sql: string): Promise<unknown>;
}

export class AddCashOpeningBalances1783500000000 {
  name = 'AddCashOpeningBalances1783500000000';

  async up(queryRunner: QueryRunnerLike): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.cash_opening_balances (
        id BIGSERIAL PRIMARY KEY,
        tenant_id BIGINT NOT NULL,
        outlet_id BIGINT NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE,
        business_date DATE NOT NULL,
        amount NUMERIC(18, 2) NOT NULL CHECK (amount >= 0),
        recorded_by BIGINT NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        CONSTRAINT cash_opening_balances_outlet_date_unique UNIQUE (outlet_id, business_date)
      )
    `);
    await queryRunner.query(`
      CREATE TRIGGER cash_opening_balances_tenant_id_trigger
      BEFORE INSERT OR UPDATE OF outlet_id ON public.cash_opening_balances
      FOR EACH ROW EXECUTE FUNCTION public.set_outlet_table_tenant_id()
    `);
    await queryRunner.query(`ALTER TABLE public.cash_opening_balances ENABLE ROW LEVEL SECURITY`);
    await queryRunner.query(`ALTER TABLE public.cash_opening_balances FORCE ROW LEVEL SECURITY`);
    await queryRunner.query(`
      CREATE POLICY tenant_isolation ON public.cash_opening_balances
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::BIGINT)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::BIGINT)
    `);
    await queryRunner.query(`
      INSERT INTO public.permissions (name, slug, module, action, level, is_system, is_active, description, created_at, updated_at)
      VALUES
        ('Set daily opening cash balance', 'cash-register.opening-balance.manage', 'cash-register', 'opening-balance', 'outlet', TRUE, TRUE, 'Record the outlet opening cash balance once per business day', NOW(), NOW())
      ON CONFLICT (slug) DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunnerLike): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.cash_opening_balances`);
  }
}
