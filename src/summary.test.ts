import { expect, it } from 'vitest'
import { fixtures } from 'acorn-plugin-sdk/testing'
import { breakdownRows } from './breakdown'
import { sumUsd } from './money'
import { sessionSummaries, summarize } from './summary'

const turns = fixtures('agents:turns', [
  { turnId: 't1', ordinal: 0, costUsd: 2, costSource: 'reported', billing: 'api' },
  { turnId: 't2', ordinal: 1, costUsd: 0.5, costSource: 'reported', billing: 'api' },
])
const lines = fixtures('agents:cost-lines', [
  { turnId: 't1', thread: 'main', piece: 'startup', costUsd: 0.2 },
  { turnId: 't1', thread: 'main', piece: 'tool', tool: 'Agent', calls: 1, costUsd: 0.3, outputTokens: 10_000, model: 'claude-opus-5-5' },
  { turnId: 't1', thread: 'sub-1', parentThread: 'main', role: 'Explore', piece: 'tool', tool: 'Read', calls: 3, costUsd: 0.5, outputTokens: 1_000, model: 'claude-haiku-5-5' },
  { turnId: 't1', thread: 'sub-2', parentThread: 'sub-1', role: 'general-purpose', piece: 'output', costUsd: 0.4, model: 'claude-haiku-5-5' },
  { turnId: 't1', thread: 'main', piece: 'tool', tool: 'Read', calls: 2, costUsd: 0.4, outputTokens: 2_000, model: 'claude-opus-5-5' },
])
const prices = {
  'claude-opus-5-5': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
  'claude-haiku-5-5': { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 },
}
const summary = summarize(breakdownRows(lines, turns), prices)

it('totals the session with its gap and its turns with no lines', () => {
  expect(summary).toMatchObject({ totalUsd: 2.5, basis: 'reported', unpricedTurns: 0, notExplainedUsd: 0.2, notBrokenDownUsd: 0.5 })
  expect(summary.turns).toEqual([
    { turnId: 't1', number: 1, costUsd: 2, basis: 'reported', linesUsd: 1.8, notExplainedUsd: 0.2, brokenDown: true },
    { turnId: 't2', number: 2, costUsd: 0.5, basis: 'reported', linesUsd: 0, notExplainedUsd: 0, brokenDown: false },
  ])
})

it("nests threads under the thread that started them, with each one's own and total cost", () => {
  expect(summary.threads).toEqual([
    {
      thread: 'main',
      label: 'Main thread',
      ownUsd: 0.9,
      totalUsd: 1.8,
      children: [
        {
          thread: 'sub-1',
          label: 'Explore · sub-1',
          ownUsd: 0.5,
          totalUsd: 0.9,
          children: [{ thread: 'sub-2', label: 'general-purpose · sub-2', ownUsd: 0.4, totalUsd: 0.4, children: [] }],
        },
      ],
    },
  ])
  // Threads, the gap, and the turns with no lines add up to the total.
  expect(sumUsd([summary.threads[0]!.totalUsd, summary.notExplainedUsd, summary.notBrokenDownUsd])).toBe(summary.totalUsd)
})

it("splits each tool into its calls and its results, at each model's price", () => {
  expect(summary.tools).toEqual([
    // Opus 2,000 output tokens at $20 is $0.04; Haiku 1,000 at $5 is $0.005.
    { tool: 'Read', calls: 5, callUsd: 0.045, contextUsd: 0.855, costUsd: 0.9 },
    { tool: 'Agent', calls: 1, callUsd: 0.2, contextUsd: 0.1, costUsd: 0.3 },
  ])
  // Without a model's price, the split is unknown, but the total stands.
  expect(summarize(breakdownRows(lines, turns)).tools[0]).toEqual({ tool: 'Read', calls: 5, callUsd: null, contextUsd: null, costUsd: 0.9 })
})

it("counts each tool's calls across threads, and the tools' calls add up to the lines'", () => {
  const lineCalls = lines.reduce((total, line) => total + Number(line.data.calls), 0)
  expect(summary.tools.reduce((total, tool) => total + tool.calls, 0)).toBe(lineCalls)
  expect(lineCalls).toBe(6)
})

it('lists the pieces largest first, and the pieces add up to the total', () => {
  expect(summary.pieces.map((piece) => [piece.label, piece.costUsd])).toEqual([
    ['Tools', 1.2],
    ['Not broken down', 0.5],
    ['Replies', 0.4],
    ['Startup', 0.2],
    ['Not explained', 0.2],
  ])
  expect(sumUsd(summary.pieces.map((piece) => piece.costUsd))).toBe(summary.totalUsd)
})

it('leaves a gap below zero out of the bar', () => {
  const over = summarize(
    breakdownRows(
      fixtures('agents:cost-lines', [{ turnId: 't1', piece: 'output', costUsd: 1.2 }]),
      fixtures('agents:turns', [{ turnId: 't1', costUsd: 1, costSource: 'reported', billing: 'api' }]),
    ),
  )
  expect(over.notExplainedUsd).toBe(-0.2)
  expect(over.pieces).toEqual([{ piece: 'output', label: 'Replies', costUsd: 1.2 }])
})

it("splits a task into its sessions, most costly first, and the sessions add up to the task", () => {
  const taskRows = breakdownRows(
    fixtures('agents:cost-lines', [
      { turnId: 'a', sessionId: 'cheap', thread: 'main', piece: 'output', costUsd: 0.5 },
      { turnId: 'b', sessionId: 'dear', thread: 'main', piece: 'tool', tool: 'Bash', calls: 2, costUsd: 1.5 },
      { turnId: 'c', sessionId: 'dear', thread: 'main', piece: 'tool', tool: 'Bash', calls: 1, costUsd: 0.25 },
    ]),
    fixtures('agents:turns', [
      { turnId: 'a', sessionId: 'cheap', ordinal: 0, costUsd: 0.5, costSource: 'reported', billing: 'api' },
      { turnId: 'b', sessionId: 'dear', ordinal: 0, costUsd: 1.5, costSource: 'reported', billing: 'api' },
      { turnId: 'c', sessionId: 'dear', ordinal: 1, costUsd: 0.25, costSource: 'reported', billing: 'api' },
    ]),
  )
  const sessions = sessionSummaries(taskRows)
  expect(sessions.map(({ sessionId, summary }) => [sessionId, summary.totalUsd, summary.turns.length])).toEqual([
    ['dear', 1.75, 2],
    ['cheap', 0.5, 1],
  ])
  expect(sessions[0]!.summary.tools).toEqual([{ tool: 'Bash', calls: 3, callUsd: null, contextUsd: null, costUsd: 1.75 }])
  expect(sumUsd(sessions.map(({ summary }) => summary.totalUsd))).toBe(summarize(taskRows).totalUsd)
})
