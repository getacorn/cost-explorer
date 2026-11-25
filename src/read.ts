import type { InputHandle, InputRecord } from 'acorn-plugin-sdk/data'
import type { DataSourceScope, NodePluginContext, Principal } from 'acorn-plugin-types'

export const PLUGIN_ID = 'acorn-cost-explorer'

/** An input's records that finished at or after `since`, newest first. It reads a page at a time and
 *  stops at the first page that reaches past `since`, so a month costs a month's reads, not the 5,000
 *  records `all` would read. */
export async function readSince(input: InputHandle, since: number): Promise<InputRecord[]> {
  const records: InputRecord[] = []
  let cursor: string | undefined
  do {
    const page = await input.query({
      sort: [{ pointer: '/completedAt', direction: 'desc' }],
      pageSize: 100,
      ...(cursor ? { cursor } : {}),
    })
    records.push(...page.records.filter((record) => Number(record.data.completedAt) >= since))
    const reachedPast = page.records.some((record) => Number(record.data.completedAt) < since)
    cursor = !reachedPast && page.completeness.kind === 'more' ? page.completeness.cursor : undefined
  } while (cursor)
  return records
}

/** Every row of one of this plugin's sources, read through the host, as a panel would read it. The host
 *  reads the inputs with the scope's workspace, or the whole Node with none. */
export async function readSource<T>(
  dataSources: NodePluginContext['dataSources'],
  invocation: { principal: Principal; signal: AbortSignal },
  sourceId: string,
  scope: Pick<DataSourceScope, 'workspaceId' | 'parameters' | 'inputs'>,
): Promise<{ id: string; data: T }[]> {
  const query = { source: { pluginId: PLUGIN_ID, sourceId }, scope, sort: [] }
  // A page past the first must repeat the first page's request, evaluation time included.
  const evaluationTime = Date.now()
  const rows: { id: string; data: T }[] = []
  let cursor: string | undefined
  do {
    const page = await dataSources.invoke(
      { operation: 'query', query, mode: 'execution', evaluationTime, pageSize: 100, ...(cursor ? { cursor } : {}) },
      invocation,
    )
    for (const record of page.records) rows.push({ id: record.ref.recordId, data: record.data as T })
    cursor = page.completeness.kind === 'more' ? page.completeness.cursor : undefined
  } while (cursor)
  return rows
}
