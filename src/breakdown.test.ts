import { describe, expect, it } from 'vitest'
import { fixtures, testDerivedSource } from 'acorn-plugin-sdk/testing'
import { breakdownRows, sessionBreakdown } from './breakdown'
import { sumUsd } from './money'

const turns = fixtures('agents:turns', [
  // Reported $1.00, and its priced lines come to $0.90.
  { turnId: 't1', sessionId: 's1', ordinal: 0, completedAt: 100, costUsd: 1, costSource: 'reported', billing: 'api' },
  // No lines at all, such as a turn whose transcript is gone.
  { turnId: 't2', sessionId: 's1', ordinal: 1, completedAt: 200, costUsd: 0.25, costSource: 'reported', billing: 'api' },
  // Priced lines above the reported cost: the gap is below zero.
  { turnId: 't3', sessionId: 's1', ordinal: 2, completedAt: 300, costUsd: 0.5, costSource: 'reported', billing: 'plan' },
  { turnId: 'other', sessionId: 's2', ordinal: 0, completedAt: 100, costUsd: 9, costSource: 'reported', billing: 'api' },
])
const lines = fixtures('agents:cost-lines', [
  { turnId: 't1', sessionId: 's1', completedAt: 100, piece: 'startup', costUsd: 0.3 },
  { turnId: 't1', sessionId: 's1', completedAt: 100, piece: 'tool', tool: 'Bash', calls: 2, costUsd: 0.6, outputTokens: 1000, inputTokens: 50_000 },
  { turnId: 't3', sessionId: 's1', completedAt: 300, piece: 'output', costUsd: 0.7 },
  { turnId: 'other', sessionId: 's2', completedAt: 100, piece: 'you', costUsd: 9 },
  // A line whose turn the read didn't return.
  { turnId: 'lost', sessionId: 's1', completedAt: 400, piece: 'other', costUsd: 0.05 },
])

const taskTurns = fixtures('agents:turns', [
  { turnId: 'a1', sessionId: 'sa', taskId: 'archived', taskTitle: 'Old task', ordinal: 0, costUsd: 1, costSource: 'reported', billing: 'api' },
  { turnId: 'b1', sessionId: 'sb', taskId: 'archived', taskTitle: 'Old task', ordinal: 0, costUsd: 2, costSource: 'reported', billing: 'api' },
  { turnId: 'x1', sessionId: 'sx', taskId: 'other', ordinal: 0, costUsd: 5, costSource: 'reported', billing: 'api' },
])
const taskLines = fixtures('agents:cost-lines', [
  { turnId: 'a1', sessionId: 'sa', taskId: 'archived', piece: 'output', costUsd: 1 },
  { turnId: 'b1', sessionId: 'sb', taskId: 'archived', piece: 'tool', tool: 'Read', calls: 3, costUsd: 2 },
  { turnId: 'x1', sessionId: 'sx', taskId: 'other', piece: 'output', costUsd: 5 },
])

describe('session breakdown', () => {
  it("reads a task's sessions by task ID, with each row's session and the task's title", async () => {
    // Agents keeps turn facts and cost lines after a task is archived, so reading by ID is enough.
    const result = await testDerivedSource(sessionBreakdown, { lines: taskLines, turns: taskTurns }, { parameters: { session: '', task: 'archived' } })
    expect(result.dropped).toEqual([])
    expect(result.rows.map((row) => [row.data.sessionId, row.data.taskTitle, row.data.piece, row.data.costUsd])).toEqual([
      ['sa', 'Old task', 'output', 1],
      ['sb', 'Old task', 'tool', 2],
    ])
  })

  it('reads the session when both are given', async () => {
    const result = await testDerivedSource(sessionBreakdown, { lines: taskLines, turns: taskTurns }, { parameters: { session: 'sb', task: 'archived' } })
    expect(result.rows.map((row) => row.data.sessionId)).toEqual(['sb'])
  })

  it("reads one session, and adds a row for each turn's gap and each turn with no lines", async () => {
    const result = await testDerivedSource(sessionBreakdown, { lines, turns }, { parameters: { session: 's1', task: '' } })
    expect(result.dropped).toEqual([])
    expect(result.rows.map((row) => [row.id, row.data.turnNumber, row.data.piece, row.data.costUsd])).toEqual([
      ['cost-lines-1', 1, 'startup', 0.3],
      ['cost-lines-2', 1, 'tool', 0.6],
      ['t1:not-explained', 1, 'not-explained', 0.1],
      ['t2:not-broken-down', 2, 'not-broken-down', 0.25],
      ['cost-lines-3', 3, 'output', 0.7],
      ['t3:not-explained', 3, 'not-explained', -0.2],
      ['cost-lines-5', null, 'other', 0.05],
    ])
    expect(result.rows[1]!.data).toMatchObject({ title: 'Tools: Bash', tool: 'Bash', calls: 2, turnCostUsd: 1, basis: 'reported' })
    // A gap row makes no calls.
    expect(result.rows[2]!.data.calls).toBe(0)
    expect(result.rows[4]!.data.basis).toBe('included')
  })

  it("adds up to the session's turns, plus the lines with no turn", () => {
    const rows = breakdownRows(lines.filter((line) => line.data.sessionId === 's1'), turns.filter((turn) => turn.data.sessionId === 's1'))
    expect(sumUsd(rows.map((row) => row.data.costUsd ?? 0))).toBe(sumUsd([1, 0.25, 0.5, 0.05]))
  })

  it('adds no gap row when the lines match, or when the turn has no figure to explain', () => {
    const matched = breakdownRows(
      fixtures('agents:cost-lines', [{ turnId: 'a', piece: 'output', costUsd: 0.10000001 }, { turnId: 'b', piece: 'output', costUsd: 0.4 }]),
      fixtures('agents:turns', [
        { turnId: 'a', ordinal: 0, costUsd: 0.1, costSource: 'reported', billing: 'api' },
        { turnId: 'b', ordinal: 1, costUsd: null, costSource: 'unknown', billing: 'api' },
      ]),
    )
    expect(matched.map((row) => row.data.piece)).toEqual(['output', 'output'])
  })

  it('reads nothing without a session or a task', async () => {
    const result = await testDerivedSource(sessionBreakdown, { lines, turns }, { parameters: { session: '', task: '' } })
    expect(result.rows).toEqual([])
  })
})
