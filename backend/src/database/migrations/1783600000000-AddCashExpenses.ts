interface QueryRunnerLike { query(sql: string): Promise<unknown>; }

export class AddCashExpenses1783600000000 {
  name = 'AddCashExpenses1783600000000';
  async up(q: QueryRunnerLike): Promise<void> {
    await q.query(`CREATE TABLE public.cash_expenses (id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, outlet_id BIGINT NOT NULL REFERENCES public.outlets(id) ON DELETE CASCADE, expense_date DATE NOT NULL, category VARCHAR(120) NOT NULL, description VARCHAR(500) NOT NULL, amount NUMERIC(18,2) NOT NULL CHECK (amount > 0), method VARCHAR(20) NOT NULL CHECK (method IN ('cash','card','online','other')), recorded_by BIGINT NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT, created_at TIMESTAMP NOT NULL DEFAULT NOW())`);
    await q.query(`CREATE TRIGGER cash_expenses_tenant_id_trigger BEFORE INSERT OR UPDATE OF outlet_id ON public.cash_expenses FOR EACH ROW EXECUTE FUNCTION public.set_outlet_table_tenant_id()`);
    await q.query(`ALTER TABLE public.cash_expenses ENABLE ROW LEVEL SECURITY`);
    await q.query(`ALTER TABLE public.cash_expenses FORCE ROW LEVEL SECURITY`);
    await q.query(`CREATE POLICY tenant_isolation ON public.cash_expenses USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::BIGINT) WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::BIGINT)`);
    await q.query(`INSERT INTO public.permissions (name, slug, module, action, level, is_system, is_active, description, created_at, updated_at) VALUES ('View expenses','expenses.view','expenses','view','outlet',TRUE,TRUE,'View outlet expenses',NOW(),NOW()), ('Manage expenses','expenses.manage','expenses','manage','outlet',TRUE,TRUE,'Record outlet expenses',NOW(),NOW()) ON CONFLICT (slug) DO NOTHING`);
  }
  async down(q: QueryRunnerLike): Promise<void> {
    await q.query(`DELETE FROM public.permissions WHERE slug IN ('expenses.view','expenses.manage')`);
    await q.query(`DROP TABLE IF EXISTS public.cash_expenses`);
  }
}
