import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { fixtures, testDerivedSource } from 'acorn-plugin-sdk/testing'
import { DEFAULT_PANELS } from './defaultPanels'
import { costRows, ranOn } from './rail'
import { sources } from './index'
import { taskSpend } from './spend'

const NOW = new Date(2026, 10, 20, 12).getTime()

it('ranks tasks by spend, newest first on a tie, with the full cost in the badge and a short one for the icon rail', async () => {
  const turns = fixtures('agents:turns', [
    { taskId: 'cheap', taskTitle: 'Cheap', sessionId: 's1', completedAt: NOW, costUsd: 0.4, costSource: 'reported', billing: 'api' },
    { taskId: 'dear', taskTitle: 'Dear', projectName: 'Web', sessionId: 's2', completedAt: NOW - 10, costUsd: 12.4, costSource: 'reported', billing: 'plan', provider: 'claude', account: 'work' },
    { taskId: 'tie-old', taskTitle: 'Tie, older', sessionId: 's3', completedAt: NOW - 20, costUsd: 3, costSource: 'estimated', billing: 'api' },
    { taskId: 'tie-new', taskTitle: 'Tie, newer', sessionId: 's4', completedAt: NOW - 5, costUsd: 3, costSource: 'estimated', billing: 'api' },
  ])
  const { rows } = await testDerivedSource(taskSpend, { turns }, { evaluationTime: NOW })
  const items = costRows(rows)
  expect(items.map((item) => item.title)).toEqual(['Dear', 'Tie, newer', 'Tie, older', 'Cheap'])
  expect(items[0]).toEqual({
    id: 'dear',
    title: 'Dear',
    subtitle: 'Claude · work',
    short: '$12',
    badge: '$12.40',
    icon: 'circle-dollar-sign',
    taskId: 'dear',
  })
  expect(items[3]).toMatchObject({ short: '<$1', badge: '$0.40' })
})

it('says where a task ran in a few words', () => {
  expect(ranOn(['Claude · work'])).toBe('Claude · work')
  expect(ranOn(['Claude · Default', 'Claude · work'])).toBe('Claude · Default, work')
  expect(ranOn(['Claude · work', 'Codex · Default', 'Codex · work'])).toBe('Claude, Codex')
  expect(ranOn([])).toBe('')
})

const manifest = JSON.parse(readFileSync(new URL('../acorn-plugin.json', import.meta.url), 'utf8'))
const costs = manifest.contributions.sources.find((source: { id: string }) => source.id === 'costs')

it("opens a row's breakdown over Costs instead of leaving for the task", () => {
  expect(costs.onSelect).toEqual({ verb: 'openOverlay', overlay: 'breakdown' })
  expect(manifest.contributions.frames.map((frame: { id: string; target: string }) => [frame.id, frame.target])).toContainEqual(['breakdown', 'overlay'])
})

it('starts the Costs region with six default panels, written into the manifest in order', () => {
  expect(DEFAULT_PANELS).toHaveLength(costs.panels.max)
  expect(costs.panels.defaults).toEqual(DEFAULT_PANELS)
  for (const panel of DEFAULT_PANELS) expect(costs.panels.sources).toContain(panel.source)
})

it("names each of its own defaults by the exact title of a starter on that source", () => {
  const titles = new Map(sources.map((source) => [`acorn-cost-explorer:${source.definition.id}`, (source.definition.starterPlans as { title: string }[] | undefined)?.map((plan) => plan.title) ?? []]))
  const own = DEFAULT_PANELS.filter((panel) => titles.has(panel.source))
  expect(own).toHaveLength(4)
  for (const panel of own) expect(titles.get(panel.source)).toContain(panel.starter)
  // The SDK describes Agent daily cost's fields but not its starters, so its two titles are checked by
  // hand against plugins/agents/src/shared/dailyCostSource.ts.
  expect(DEFAULT_PANELS.filter((panel) => !titles.has(panel.source)).map((panel) => panel.source)).toEqual(['agents:daily-cost', 'agents:daily-cost'])
})
