import { expect, it, vi } from 'vitest'
import type { InputHandle, InputRecord } from 'acorn-plugin-sdk/data'
import { readSince } from './read'

const record = (completedAt: number): InputRecord => ({
  ref: { pluginId: 'agents', sourceId: 'turns', recordId: String(completedAt) },
  data: { completedAt },
})

it('reads newest first and stops at the first page that reaches past the start', async () => {
  const pages = [
    { records: [record(50), record(40)], completeness: { kind: 'more', cursor: 'a' } },
    { records: [record(30), record(9)], completeness: { kind: 'more', cursor: 'b' } },
    { records: [record(8)], completeness: { kind: 'complete' } },
  ]
  const query = vi.fn(async () => pages.shift()!)
  const handle = { query } as unknown as InputHandle
  const records = await readSince(handle, 10)
  expect(records.map((item) => item.data.completedAt)).toEqual([50, 40, 30])
  expect(query).toHaveBeenCalledTimes(2)
  expect(query.mock.calls[1]).toEqual([{ sort: [{ pointer: '/completedAt', direction: 'desc' }], pageSize: 100, cursor: 'a' }])
})
