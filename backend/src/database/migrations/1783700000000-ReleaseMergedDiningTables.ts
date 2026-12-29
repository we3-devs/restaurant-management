interface QueryRunnerLike { query(sql: string): Promise<unknown> }

/** Existing merges used merged_dining_table_ids to keep their source tables occupied. */
export class ReleaseMergedDiningTables1783700000000 {
  name = 'ReleaseMergedDiningTables1783700000000';

  async up(q: QueryRunnerLike): Promise<void> {
    await q.query(`
      UPDATE public.dining_tables AS dining_table
      SET status = 'available'
      WHERE dining_table.id IN (
        SELECT DISTINCT jsonb_array_elements_text(session.merged_dining_table_ids)::BIGINT
        FROM public.table_sessions AS session
        WHERE session.status IN ('active', 'billing')
          AND jsonb_array_length(session.merged_dining_table_ids) > 0
      )
    `);
    await q.query(`
      UPDATE public.table_sessions
      SET merged_dining_table_ids = '[]'::jsonb
      WHERE status IN ('active', 'billing')
        AND jsonb_array_length(merged_dining_table_ids) > 0
    `);
  }

  async down(_q: QueryRunnerLike): Promise<void> {
    // The prior table assignments cannot be reconstructed after release.
  }
}
