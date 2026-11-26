import { pieceLabel, type BreakdownRow } from './breakdown'
import { combineBasis, sumUsd, type Basis, type Mixed } from './money'

// What the breakdown overlay draws, from the session-breakdown rows. Pure, so the sums are tested
// without a frame.

/** USD per million tokens, as the session header hands each turn's model price over. */
export type TokenPrice = { input: number; output: number; cacheWrite: number; cacheRead: number }

export type ThreadNode = { thread: string; label: string; ownUsd: number; totalUsd: number; children: ThreadNode[] }
export type ToolLine = {
  tool: string
  /** The tool calls, across every thread and turn. */
  calls: number
  /** The model writing the calls: the line's output tokens. Null when a model has no price here. */
  callUsd: number | null
  /** The results, re-sent on every later request: everything else on the line. */
  contextUsd: number | null
  costUsd: number
}
export type TurnLine = {
  turnId: string
  number: number | null
  costUsd: number | null
  basis: Basis | null
  linesUsd: number
  notExplainedUsd: number
  brokenDown: boolean
}
export type Summary = {
  totalUsd: number
  basis: Mixed | null
  unpricedTurns: number
  notExplainedUsd: number
  notBrokenDownUsd: number
  pieces: { piece: string; label: string; costUsd: number }[]
  threads: ThreadNode[]
  tools: ToolLine[]
  turns: TurnLine[]
}

const SYNTHETIC = new Set(['not-explained', 'not-broken-down'])
const cost = (row: BreakdownRow) => row.data.costUsd ?? 0

function sumBy<K>(rows: BreakdownRow[], key: (row: BreakdownRow) => K): Map<K, BreakdownRow[]> {
  const groups = new Map<K, BreakdownRow[]>()
  for (const row of rows) groups.set(key(row), [...(groups.get(key(row)) ?? []), row])
  return groups
}

function threadTree(lines: BreakdownRow[]): ThreadNode[] {
  const nodes = new Map<string, ThreadNode>()
  const parents = new Map<string, string | null>()
  const node = (thread: string) => {
    let found = nodes.get(thread)
    if (!found) nodes.set(thread, (found = { thread, label: thread, ownUsd: 0, totalUsd: 0, children: [] }))
    return found
  }
  for (const [thread, rows] of sumBy(lines, (row) => row.data.thread)) {
    const entry = node(thread)
    const { role, parentThread } = rows[0]!.data
    entry.ownUsd = sumUsd(rows.map(cost))
    entry.label = thread === 'main' ? 'Main thread' : `${role} · ${thread.slice(0, 8)}`
    // A subagent with no parent named was started by the session's own thread.
    const parent = thread === 'main' ? null : (parentThread ?? 'main')
    parents.set(thread, parent)
    if (parent) node(parent)
  }
  const roots: ThreadNode[] = []
  for (const entry of nodes.values()) {
    const parent = nodes.get(parents.get(entry.thread) ?? '')
    if (parent && parent !== entry) parent.children.push(entry)
    else roots.push(entry)
  }
  // Totals bottom up. `seen` stops a loop in bad data from recursing forever.
  const seen = new Set<ThreadNode>()
  const total = (entry: ThreadNode): number => {
    if (seen.has(entry)) return 0
    seen.add(entry)
    entry.totalUsd = sumUsd([entry.ownUsd, ...entry.children.map(total)])
    entry.children.sort((a, b) => b.totalUsd - a.totalUsd)
    return entry.totalUsd
  }
  roots.forEach(total)
  return roots.sort((a, b) => b.totalUsd - a.totalUsd)
}

function toolLines(lines: BreakdownRow[], prices: Record<string, TokenPrice>): ToolLine[] {
  return [...sumBy(lines.filter((row) => row.data.piece === 'tool'), (row) => row.data.tool ?? 'Unknown tool')]
    .map(([tool, rows]) => {
      const costUsd = sumUsd(rows.map(cost))
      const calls = rows.map((row) => {
        const price = row.data.model ? prices[row.data.model] : undefined
        return price && row.data.costUsd !== null ? (row.data.outputTokens * price.output) / 1_000_000 : null
      })
      const callUsd = calls.every((call) => call !== null) ? sumUsd(calls as number[]) : null
      return {
        tool,
        calls: rows.reduce((total, row) => total + row.data.calls, 0),
        callUsd,
        contextUsd: callUsd === null ? null : sumUsd([costUsd, -callUsd]),
        costUsd,
      }
    })
    .sort((a, b) => b.costUsd - a.costUsd)
}

export function summarize(rows: BreakdownRow[], prices: Record<string, TokenPrice> = {}): Summary {
  const lines = rows.filter((row) => !SYNTHETIC.has(row.data.piece))
  const ofPiece = (piece: string) => sumUsd(rows.filter((row) => row.data.piece === piece).map(cost))
  const turns: TurnLine[] = [...sumBy(rows, (row) => row.data.turnId)].map(([turnId, own]) => {
    const first = own[0]!.data
    const turnLines = own.filter((row) => !SYNTHETIC.has(row.data.piece))
    return {
      turnId,
      number: first.turnNumber,
      costUsd: first.turnCostUsd,
      basis: first.basis,
      linesUsd: sumUsd(turnLines.map(cost)),
      notExplainedUsd: sumUsd(own.filter((row) => row.data.piece === 'not-explained').map(cost)),
      brokenDown: turnLines.length > 0,
    }
  })
  turns.sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity))
  const bases = turns.flatMap((turn) => (turn.basis ? [turn.basis] : []))
  return {
    totalUsd: sumUsd(rows.map(cost)),
    basis: combineBasis(bases),
    unpricedTurns: bases.filter((basis) => basis === 'unpriced').length,
    notExplainedUsd: ofPiece('not-explained'),
    notBrokenDownUsd: ofPiece('not-broken-down'),
    // The bar draws shares, so a gap below zero is a note under it, not a piece.
    pieces: [...sumBy(rows, (row) => row.data.piece)]
      .map(([piece, own]) => ({ piece, label: pieceLabel(piece), costUsd: sumUsd(own.map(cost)) }))
      .filter((piece) => piece.costUsd > 0)
      .sort((a, b) => b.costUsd - a.costUsd),
    threads: threadTree(lines),
    tools: toolLines(lines, prices),
    turns,
  }
}

export type SessionSummary = { sessionId: string; summary: Summary }

/** A task's sessions, most costly first, each summed on its own. */
export function sessionSummaries(rows: BreakdownRow[], prices: Record<string, TokenPrice> = {}): SessionSummary[] {
  return [...sumBy(rows, (row) => row.data.sessionId)]
    .map(([sessionId, own]) => ({ sessionId, summary: summarize(own, prices) }))
    .sort((a, b) => b.summary.totalUsd - a.summary.totalUsd)
}
