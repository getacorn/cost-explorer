import { describe, expect, it } from 'vitest'
import { fixtures, testDerivedSource } from 'acorn-plugin-sdk/testing'
import { taskSpend, turnSpend } from './spend'

// `fixtures` builds records from Agent turns' real fields, so a renamed field fails here the way it
// would in the app.
const NOW = new Date(2026, 10, 20, 12).getTime()
const FIRST = new Date(2026, 10, 1).getTime()

const turns = fixtures('agents:turns', [
  { turnId: 't1', sessionId: 's1', taskId: 'task-1', taskTitle: 'Login', projectName: 'Web', completedAt: NOW - 1000, costUsd: 2, costSource: 'reported', billing: 'api', provider: 'claude', account: null, model: 'claude-opus-5-5', source: 'interactive' },
  { turnId: 't2', sessionId: 's2', taskId: 'task-1', taskTitle: 'Login', projectName: 'Web', completedAt: FIRST, costUsd: 3, costSource: 'reported', billing: 'plan', provider: 'codex', account: 'work', plan: 'Claude Max', model: 'claude-opus-5-5', source: 'workflow' },
  { turnId: 't3', sessionId: 's2', taskId: 'task-1', taskTitle: 'Login', completedAt: NOW - 5000, costUsd: null, costSource: 'unknown', billing: 'unknown', provider: 'a-new-harness', source: 'something-new' },
  // Last month, a millisecond before the boundary.
  { turnId: 't4', sessionId: 's3', taskId: 'task-1', taskTitle: 'Login', completedAt: FIRST - 1, costUsd: 100, costSource: 'reported', billing: 'api' },
  { turnId: 't5', sessionId: 's4', taskId: 'task-2', taskTitle: null, completedAt: NOW, costUsd: 0.5, costSource: 'estimated', billing: 'api' },
])

describe('task spend', () => {
  it("sums this month's turns per task, billed against included, and says where the cost came from", async () => {
    const result = await testDerivedSource(taskSpend, { turns }, { evaluationTime: NOW })
    expect(result.dropped).toEqual([])
    const byId = Object.fromEntries(result.rows.map((row) => [row.id, row.data]))
    expect(byId['task-1']).toEqual({
      title: 'Login',
      taskId: 'task-1',
      projectId: null,
      projectName: 'Web',
      costUsd: 5,
      billedUsd: 2,
      includedUsd: 3,
      basis: 'mixed',
      unpricedTurns: 1,
      sessions: 2,
      turns: 3,
      lastActive: NOW - 1000,
      // A harness Agents adds later reads as Other. A null account is the harness's own login.
      harnesses: ['claude', 'codex', 'other'],
      logins: ['Claude · Default', 'Codex · work', 'Other · Default'],
    })
    expect(byId['task-2']).toMatchObject({ title: 'Untitled task', costUsd: 0.5, billedUsd: 0.5, basis: 'calculated' })
  })

  it("names each starter's columns after fields the source has", () => {
    for (const source of [taskSpend, turnSpend]) {
      const fields = new Set(source.description.fields.map((item) => item.pointer))
      const starters = source.description.starterPlans as {
        title: string
        sources: { reference: { content: { query: { source: { sourceId: string } } } } }[]
        columns: { bind: Record<string, { field: string }> }[]
      }[]
      for (const starter of starters) {
        // A starter reads its own source, so the launcher moves it onto the picked workspace.
        expect(starter.sources[0]!.reference.content.query.source.sourceId).toBe(source.definition.id)
        for (const column of starter.columns) expect(fields, starter.title).toContain(column.bind[source.definition.id]!.field)
      }
    }
    expect((turnSpend.description.starterPlans as { title: string }[]).map((starter) => starter.title)).toEqual([
      'Spend by day this month, by project',
      'Spend by model this month',
      'Spend by who started the turn this month',
      'Spend by login and harness this month',
    ])
  })
})

it('offers harness as a choice, so the panel filter has a dropdown, and login as text', () => {
  for (const [source, harness, login] of [
    [taskSpend, '/harnesses', '/logins'],
    [turnSpend, '/harness', '/login'],
  ] as const) {
    const byPointer = new Map(source.description.fields.map((item) => [item.pointer, item]))
    expect(byPointer.get(harness)!.choices).toEqual({ kind: 'static', values: [{ id: 'claude', label: 'Claude' }, { id: 'codex', label: 'Codex' }, { id: 'other', label: 'Other' }] })
    expect(byPointer.get(login)!.display?.kind).toBe('text')
  }
})

describe('turn spend', () => {
  it("labels this month's turns by login, plan, billing, and who started them", async () => {
    const result = await testDerivedSource(turnSpend, { turns }, { evaluationTime: NOW })
    expect(result.dropped).toEqual([])
    expect(result.rows.map((row) => row.data.costUsd)).toEqual([2, 3, null, 0.5])
    const [api, plan, unpriced] = result.rows.map((row) => row.data)
    expect(api).toMatchObject({ harness: 'claude', login: 'Default', plan: null, billing: 'api', basis: 'reported', startedBy: 'interactive', billedUsd: 2, includedUsd: 0 })
    expect(plan).toMatchObject({ harness: 'codex', login: 'work', plan: 'Claude Max', billing: 'plan', basis: 'included', startedBy: 'workflow', billedUsd: 0, includedUsd: 3 })
    // A starter Agents adds later reads as other, rather than failing the record.
    expect(unpriced).toMatchObject({ harness: 'other', login: 'Default', basis: 'unpriced', billing: 'unknown', startedBy: 'other', billedUsd: 0 })
  })
})
