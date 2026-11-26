import { defineDerivedSource, field, type FieldValues, type InputRecord } from 'acorn-plugin-sdk/data'
import { basisOf, BASIS_CHOICES, sumUsd, type Basis } from './money'
import { PLUGIN_ID } from './read'

// One session's or one task's cost lines, each beside its turn's figure, plus a row for what the lines
// don't cover.
// The rows' costs add up to the turns read: a turn's lines, then **Not explained** for its
// reported cost minus its priced lines, or **Not broken down** for a turn with no lines at all.

export const SESSION_BREAKDOWN = 'session-breakdown'

/** The gap is shown from a hundredth of a cent, so float dust doesn't make a row. */
const GAP_FLOOR_USD = 0.0001

export const PIECES = [
  { id: 'startup', label: 'Startup' },
  { id: 'you', label: 'Your prompts' },
  { id: 'acorn-context', label: 'Acorn context' },
  { id: 'tool', label: 'Tools' },
  { id: 'output', label: 'Replies' },
  { id: 'compaction', label: 'Compaction' },
  { id: 'other', label: 'Other' },
  { id: 'not-explained', label: 'Not explained' },
  { id: 'not-broken-down', label: 'Not broken down' },
] as const
export type Piece = (typeof PIECES)[number]['id']
export const pieceLabel = (piece: string): string => PIECES.find((choice) => choice.id === piece)?.label ?? 'Other'

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const number = (value: unknown): number => (typeof value === 'number' ? value : 0)
const nullableNumber = (value: unknown): number | null => (typeof value === 'number' ? value : null)

const breakdownFields = {
  title: field.text({ label: 'Line', role: 'title' }),
  sessionId: field.text({ label: 'Session' }),
  taskTitle: field.text({ label: 'Task', nullable: true }),
  turnId: field.text({ label: 'Turn' }),
  turnNumber: field.number({ label: 'Turn number', nullable: true }),
  completedAt: field.datetime({ label: 'Turn finished', role: 'updated' }),
  turnCostUsd: field.number({ label: 'Turn cost', unit: 'USD', nullable: true }),
  basis: field.choice({
    label: 'Turn cost from',
    nullable: true,
    choices: BASIS_CHOICES.filter((choice) => choice.id !== 'mixed'),
  }),
  thread: field.text({ label: 'Thread' }),
  parentThread: field.text({ label: 'Parent thread', nullable: true }),
  role: field.text({ label: 'Role' }),
  model: field.text({ label: 'Model', nullable: true }),
  piece: field.choice({ label: 'Piece', choices: PIECES }),
  tool: field.text({ label: 'Tool', nullable: true }),
  requests: field.number({ label: 'Requests' }),
  calls: field.number({ label: 'Tool calls' }),
  inputTokens: field.number({ label: 'Input tokens', unit: 'tokens' }),
  cacheReadTokens: field.number({ label: 'Cache read tokens', unit: 'tokens' }),
  cacheWriteTokens: field.number({ label: 'Cache write tokens', unit: 'tokens' }),
  outputTokens: field.number({ label: 'Output tokens', unit: 'tokens' }),
  costUsd: field.number({ label: 'Cost', unit: 'USD', nullable: true }),
}

export const sessionBreakdown = defineDerivedSource({
  id: SESSION_BREAKDOWN,
  name: 'Agent session cost breakdown',
  singular: 'Cost line',
  plural: 'Cost lines',
  handler: `/v1/p/${PLUGIN_ID}/${SESSION_BREAKDOWN}`,
  icon: 'circle-dollar-sign',
  inputs: {
    lines: { source: 'agents:cost-lines', label: 'Agent cost lines' },
    turns: { source: 'agents:turns', label: 'Agent turns' },
  },
  parameters: {
    session: field.text({ label: 'Session ID' }),
    // Read when there's no session. Cost data outlives the task, so an archived task reads the same.
    task: field.text({ label: 'Task ID' }),
  },
  fields: breakdownFields,
  consistency:
    "One session's or one task's cost lines, read from Agent cost lines and Agent turns each time. Lines are priced with your price table, so a turn the provider reported can differ from its lines. That difference is the Not explained row.",
  async query({ inputs, parameters }) {
    const [key, value] = parameters.session ? ['sessionId', parameters.session] : ['taskId', parameters.task]
    if (!value) return []
    const where = { [key]: value }
    const [lines, turns] = await Promise.all([inputs.lines.all({ where }), inputs.turns.all({ where })])
    return breakdownRows(lines.records, turns.records)
  },
})

export type BreakdownRow = { id: string; data: FieldValues<typeof breakdownFields> }
type Data = BreakdownRow['data']
type TurnPart = Pick<Data, 'sessionId' | 'taskTitle' | 'turnId' | 'turnNumber' | 'completedAt' | 'turnCostUsd' | 'basis'>

const EMPTY = {
  thread: 'main',
  parentThread: null,
  role: 'main',
  model: null,
  tool: null,
  requests: 0,
  calls: 0,
  inputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
} as const

function lineRow(line: InputRecord, turn: TurnPart): BreakdownRow {
  const data = line.data
  const piece = PIECES.some((choice) => choice.id === data.piece) ? (data.piece as Piece) : 'other'
  const tool = text(data.tool)
  return {
    id: line.ref.recordId,
    data: {
      ...turn,
      title: tool ? `${pieceLabel(piece)}: ${tool}` : pieceLabel(piece),
      thread: String(data.thread),
      parentThread: text(data.parentThread),
      role: String(data.role),
      model: text(data.model),
      piece,
      tool,
      requests: number(data.requests),
      calls: number(data.calls),
      inputTokens: number(data.inputTokens),
      cacheReadTokens: number(data.cacheReadTokens),
      cacheWriteTokens: number(data.cacheWriteTokens),
      outputTokens: number(data.outputTokens),
      costUsd: nullableNumber(data.costUsd),
    },
  }
}

/** A session's rows from its lines and turns. Exported for the tests. */
export function breakdownRows(lines: InputRecord[], turns: InputRecord[]): BreakdownRow[] {
  const linesByTurn = new Map<string, InputRecord[]>()
  for (const line of lines) {
    const turnId = String(line.data.turnId)
    linesByTurn.set(turnId, [...(linesByTurn.get(turnId) ?? []), line])
  }
  const rows: BreakdownRow[] = []
  const ordered = [...turns].sort((a, b) => number(a.data.ordinal) - number(b.data.ordinal))
  for (const record of ordered) {
    const data = record.data
    const turnId = String(data.turnId)
    const turnCostUsd = nullableNumber(data.costUsd)
    const turn: TurnPart = {
      sessionId: String(data.sessionId),
      taskTitle: text(data.taskTitle),
      turnId,
      // Agents numbers turns from zero. People count them from one.
      turnNumber: number(data.ordinal) + 1,
      completedAt: number(data.completedAt),
      turnCostUsd,
      basis: basisOf({ costUsd: turnCostUsd, costSource: String(data.costSource), billing: String(data.billing) }) as Basis,
    }
    const own = linesByTurn.get(turnId) ?? []
    linesByTurn.delete(turnId)
    rows.push(...own.map((line) => lineRow(line, turn)))
    if (!own.length) {
      rows.push({
        id: `${turnId}:not-broken-down`,
        data: { ...turn, ...EMPTY, title: 'Not broken down', piece: 'not-broken-down', costUsd: turnCostUsd },
      })
      continue
    }
    if (turnCostUsd === null) continue
    const gap = sumUsd([turnCostUsd, ...own.map((line) => -number(line.data.costUsd))])
    if (Math.abs(gap) >= GAP_FLOOR_USD)
      rows.push({
        id: `${turnId}:not-explained`,
        data: { ...turn, ...EMPTY, title: 'Not explained', piece: 'not-explained', costUsd: gap },
      })
  }
  // Lines whose turn the read didn't return still count, with no turn figure to explain.
  for (const [turnId, own] of linesByTurn) {
    const turn: TurnPart = {
      sessionId: String(own[0]!.data.sessionId),
      taskTitle: null,
      turnId,
      turnNumber: null,
      completedAt: number(own[0]!.data.completedAt),
      turnCostUsd: null,
      basis: null,
    }
    rows.push(...own.map((line) => lineRow(line, turn)))
  }
  return rows
}
