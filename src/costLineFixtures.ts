import type { InputRecord } from 'acorn-plugin-sdk/data'

// Test records for Agent cost lines. shortcut: acorn-plugin-sdk 1.3.0's `fixtures` has no field list
// for agents:cost-lines yet, so this copies the fields from plugins/agents/src/shared/costLineSource.ts
// on the branch and refuses any other, the way `fixtures` does. Use `fixtures('agents:cost-lines', …)`
// once the SDK knows the source.
const DEFAULTS = {
  turnId: '',
  sessionId: '',
  taskId: '',
  projectId: null,
  provider: 'claude-code',
  completedAt: 0,
  thread: 'main',
  parentThread: null,
  role: 'main',
  model: 'claude-opus-5-5',
  piece: 'other',
  tool: null,
  requests: 1,
  inputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  costUsd: null,
} as const

export function costLines(records: readonly Record<string, unknown>[]): InputRecord[] {
  return records.map((record, index) => {
    for (const key of Object.keys(record))
      if (!(key in DEFAULTS)) throw new Error(`Agent cost lines has no field ${key}`)
    const data = { ...DEFAULTS, ...record } as InputRecord['data']
    return { ref: { pluginId: 'agents', sourceId: 'cost-lines', recordId: `cost-lines-${index + 1}` }, data }
  })
}
