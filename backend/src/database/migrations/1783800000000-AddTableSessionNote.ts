interface QueryRunnerLike { query(sql: string): Promise<unknown> }

export class AddTableSessionNote1783800000000 {
  name = 'AddTableSessionNote1783800000000';

  async up(q: QueryRunnerLike): Promise<void> {
    await q.query(`ALTER TABLE public.table_sessions ADD COLUMN note TEXT NULL`);
  }

  async down(q: QueryRunnerLike): Promise<void> {
    await q.query(`ALTER TABLE public.table_sessions DROP COLUMN note`);
  }
}
