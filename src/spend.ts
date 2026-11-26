import { defineDerivedSource, field, type FieldValues, type InputRecord } from 'acorn-plugin-sdk/data'
import { basisOf, BASIS_CHOICES, billedUsd, combineBasis, includedUsd, startOfMonth, sumUsd, type Basis, type TurnMoney } from './money'
import { PLUGIN_ID, readSince } from './read'
import { starterPlan, type Column } from './starters'

// Two sources over this calendar month's Agent turns: one row per task, and one row per turn with its
// money label. Both cover the month on the Node's clock, as the rail does.

export const TASK_SPEND = 'task-spend'
export const TURN_SPEND = 'turn-spend'

const turnsInput = { turns: { source: 'agents:turns', label: 'Agent turns' } } as const

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const money = (data: InputRecord['data']): TurnMoney => ({
  costUsd: typeof data.costUsd === 'number' ? data.costUsd : null,
  costSource: String(data.costSource),
  billing: String(data.billing),
})

const STARTED_BY = [
  { id: 'interactive', label: 'You' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'delegation', label: 'Delegation' },
  { id: 'delegation_report', label: 'Delegation report' },
  { id: 'automation', label: 'Automation' },
  { id: 'import', label: 'Import' },
  { id: 'plugin', label: 'Plugin' },
  { id: 'goal', label: 'Goal' },
  { id: 'other', label: 'Other' },
] as const
// Agent turns' `provider`. A choice field, so the panel editor's filter offers these in a dropdown. The SDK
// can't declare choices read from the data, so a harness Agents adds later reads as Other until it's here.
export const HARNESSES = [
  { id: 'claude', label: 'Claude' },
  { id: 'codex', label: 'Codex' },
  { id: 'other', label: 'Other' },
] as const
const harnessLabel = (id: string) => HARNESSES.find((choice) => choice.id === id)?.label ?? 'Other'
/** A turn's login: its account folder, or Default for the harness's own login. */
const loginOf = (data: InputRecord['data']) => text(data.account) ?? 'Default'

const BILLING = [
  { id: 'api', label: 'API key' },
  { id: 'plan', label: 'Plan' },
  { id: 'unknown', label: 'Unknown' },
] as const
// A value Agents adds later reads as other, rather than failing the record.
const oneOf = <T extends readonly { id: string }[]>(choices: T, value: unknown, fallback: T[number]['id']) =>
  (choices.some((choice) => choice.id === value) ? value : fallback) as T[number]['id']

// ── Task spend ────────────────────────────────────────────────────────────────────────────────────

export const taskSpend = defineDerivedSource({
  id: TASK_SPEND,
  name: 'Agent spend by task',
  singular: 'Task',
  plural: 'Tasks',
  handler: `/v1/p/${PLUGIN_ID}/${TASK_SPEND}`,
  icon: 'circle-dollar-sign',
  inputs: turnsInput,
  fields: {
    title: field.text({ label: 'Task', role: 'title' }),
    taskId: field.text({ label: 'Task ID' }),
    projectId: field.text({ label: 'Project ID', nullable: true }),
    projectName: field.text({ label: 'Project', nullable: true }),
    costUsd: field.number({ label: 'Cost', unit: 'USD' }),
    billedUsd: field.number({ label: 'Billed to an API key', unit: 'USD' }),
    includedUsd: field.number({ label: 'Included in a plan', unit: 'USD' }),
    basis: field.choice({ label: 'Cost from', choices: BASIS_CHOICES }),
    unpricedTurns: field.number({ label: 'Unpriced turns' }),
    sessions: field.number({ label: 'Sessions' }),
    turns: field.number({ label: 'Turns' }),
    // Lists, because a task can run on several. The editor's filter matches inside a list with `contains`.
    harnesses: field.choice({ label: 'Harnesses', list: true, choices: HARNESSES }),
    // Each login with its harness, such as "Claude · work", since two harnesses can share an account name.
    logins: field.text({ label: 'Logins', list: true }),
    lastActive: field.datetime({ label: 'Last active', role: 'updated' }),
  },
  consistency:
    "This calendar month's turns on the Node's clock, read from Agent turns each time. Cost is the API price: what the provider reported, or the tokens at your price table.",
  starterPlans: [
    starterPlan(TASK_SPEND, 'Agent spend by task', 'Most costly tasks this month', taskColumns(), {
      sort: [{ column: 'costUsd', direction: 'desc' }],
      view: { kind: 'list' },
    }),
  ],
  async query({ inputs, evaluationTime }) {
    return taskRows(await readSince(inputs.turns, startOfMonth(evaluationTime)))
  },
})

/** One row per task from its turns. Exported for the rail's tests. */
export function taskRows(records: InputRecord[]) {
  const byTask = new Map<string, InputRecord[]>()
  for (const record of records) {
    const taskId = String(record.data.taskId)
    byTask.set(taskId, [...(byTask.get(taskId) ?? []), record])
  }
  return [...byTask].map(([taskId, turns]) => {
    const newest = turns.reduce((a, b) => (Number(b.data.completedAt) > Number(a.data.completedAt) ? b : a))
    const priced = turns.map((turn) => money(turn.data))
    const bases = priced.map(basisOf)
    return {
      id: taskId,
      opens: newest.ref,
      data: {
        title: text(newest.data.taskTitle) ?? 'Untitled task',
        taskId,
        projectId: text(newest.data.projectId),
        projectName: text(newest.data.projectName),
        costUsd: sumUsd(priced.map((turn) => turn.costUsd ?? 0)),
        billedUsd: sumUsd(priced.map(billedUsd)),
        includedUsd: sumUsd(priced.map(includedUsd)),
        basis: combineBasis(bases)!,
        unpricedTurns: bases.filter((basis) => basis === 'unpriced').length,
        sessions: new Set(turns.map((turn) => String(turn.data.sessionId))).size,
        turns: turns.length,
        harnesses: [...new Set(turns.map((turn) => oneOf(HARNESSES, turn.data.provider, 'other')))].sort(),
        logins: [...new Set(turns.map((turn) => `${harnessLabel(oneOf(HARNESSES, turn.data.provider, 'other'))} · ${loginOf(turn.data)}`))].sort(),
        lastActive: Number(newest.data.completedAt),
      },
    }
  })
}

export type TaskSpendRow = { id: string; data: FieldValues<typeof taskSpend.definition.fields> }

function taskColumns(): Column[] {
  return [
    { id: 'title', label: 'Task', type: 'text' },
    { id: 'projectName', label: 'Project', type: 'text' },
    { id: 'costUsd', label: 'Cost', type: 'number', unit: 'USD' },
    { id: 'basis', label: 'Cost from', type: 'enum' },
    { id: 'lastActive', label: 'Last active', type: 'datetime' },
  ]
}

// ── Turn spend ────────────────────────────────────────────────────────────────────────────────────

export const turnSpend = defineDerivedSource({
  id: TURN_SPEND,
  name: 'Agent spend by turn',
  singular: 'Turn',
  plural: 'Turns',
  handler: `/v1/p/${PLUGIN_ID}/${TURN_SPEND}`,
  icon: 'circle-dollar-sign',
  inputs: turnsInput,
  fields: {
    title: field.text({ label: 'Task', role: 'title' }),
    taskId: field.text({ label: 'Task ID' }),
    projectName: field.text({ label: 'Project', nullable: true }),
    completedAt: field.datetime({ label: 'Finished', role: 'updated' }),
    model: field.text({ label: 'Model', nullable: true }),
    startedBy: field.choice({ label: 'Started by', choices: STARTED_BY }),
    harness: field.choice({ label: 'Harness', choices: HARNESSES }),
    login: field.text({ label: 'Login' }),
    plan: field.text({ label: 'Plan', nullable: true }),
    billing: field.choice({ label: 'Billing', choices: BILLING }),
    basis: field.choice({ label: 'Cost from', choices: BASIS_CHOICES.filter((choice) => choice.id !== 'mixed') }),
    costUsd: field.number({ label: 'Cost', unit: 'USD', nullable: true }),
    billedUsd: field.number({ label: 'Billed to an API key', unit: 'USD' }),
    includedUsd: field.number({ label: 'Included in a plan', unit: 'USD' }),
  },
  consistency:
    "This calendar month's turns on the Node's clock, read from Agent turns each time, each labeled by where its cost came from and how its login pays.",
  starterPlans: turnStarters(),
  async query({ inputs, evaluationTime }) {
    const records = await readSince(inputs.turns, startOfMonth(evaluationTime))
    return records.map((record) => {
      const data = record.data
      const turn = money(data)
      return {
        id: record.ref.recordId,
        opens: record.ref,
        data: {
          title: text(data.taskTitle) ?? 'Untitled task',
          taskId: String(data.taskId),
          projectName: text(data.projectName),
          completedAt: Number(data.completedAt),
          model: text(data.model),
          startedBy: oneOf(STARTED_BY, data.source, 'other'),
          harness: oneOf(HARNESSES, data.provider, 'other'),
          login: loginOf(data),
          plan: text(data.plan),
          billing: oneOf(BILLING, data.billing, 'unknown'),
          basis: basisOf(turn) as Basis,
          costUsd: turn.costUsd,
          billedUsd: billedUsd(turn),
          includedUsd: includedUsd(turn),
        },
      }
    })
  },
})

function turnStarters(): unknown[] {
  const plan = (title: string, columns: Column[], rest: Record<string, unknown>) =>
    starterPlan(TURN_SPEND, 'Agent spend by turn', title, columns, rest)
  const cost: Column = { id: 'costUsd', label: 'Cost', type: 'number', unit: 'USD' }
  const sumBy = (...by: Record<string, string>[]) => ({
    op: 'summarize',
    by,
    measures: [{ id: 'cost', label: 'Cost', kind: 'sum', column: 'costUsd' }],
  })
  const bar = (x: string, extra: Record<string, unknown> = {}) => ({
    kind: 'chart',
    shape: 'bar',
    x,
    aggregate: 'sum',
    field: 'cost',
    ...extra,
  })
  return [
    plan(
      'Spend by day this month, by project',
      [{ id: 'completedAt', label: 'Finished', type: 'datetime' }, { id: 'projectName', label: 'Project', type: 'text' }, cost],
      {
        stages: [sumBy({ column: 'completedAt', bucket: 'day' }, { column: 'projectName' })],
        view: bar('completedAt', { series: 'projectName', stacked: true }),
      },
    ),
    plan('Spend by model this month', [{ id: 'model', label: 'Model', type: 'text' }, cost], {
      stages: [sumBy({ column: 'model' })],
      sort: [{ column: 'cost', direction: 'desc' }],
      view: bar('model'),
    }),
    plan('Spend by who started the turn this month', [{ id: 'startedBy', label: 'Started by', type: 'enum' }, cost], {
      stages: [sumBy({ column: 'startedBy' })],
      sort: [{ column: 'cost', direction: 'desc' }],
      view: bar('startedBy'),
    }),
    plan(
      'Spend by login and harness this month',
      [
        { id: 'harness', label: 'Harness', type: 'enum' },
        { id: 'login', label: 'Login', type: 'text' },
        { id: 'plan', label: 'Plan', type: 'text' },
        { id: 'billing', label: 'Billing', type: 'enum' },
        cost,
      ],
      {
        stages: [sumBy({ column: 'harness' }, { column: 'login' }, { column: 'plan' }, { column: 'billing' })],
        sort: [{ column: 'cost', direction: 'desc' }],
        view: { kind: 'table' },
      },
    ),
  ]
}
