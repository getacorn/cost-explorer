import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { fixtures, testDerivedSource } from 'acorn-plugin-sdk/testing'
import { DEFAULT_PANELS } from './defaultPanels'
import { costRows } from './rail'
import { taskSpend, turnSpend } from './spend'

const NOW = new Date(2026, 10, 20, 12).getTime()

it('ranks tasks by spend, newest first on a tie, with the full cost in the badge and a short one for the icon rail', async () => {
  const turns = fixtures('agents:turns', [
    { taskId: 'cheap', taskTitle: 'Cheap', sessionId: 's1', completedAt: NOW, costUsd: 0.4, costSource: 'reported', billing: 'api' },
    { taskId: 'dear', taskTitle: 'Dear', projectName: 'Web', sessionId: 's2', completedAt: NOW - 10, costUsd: 12.4, costSource: 'reported', billing: 'plan' },
    { taskId: 'tie-old', taskTitle: 'Tie, older', sessionId: 's3', completedAt: NOW - 20, costUsd: 3, costSource: 'estimated', billing: 'api' },
    { taskId: 'tie-new', taskTitle: 'Tie, newer', sessionId: 's4', completedAt: NOW - 5, costUsd: 3, costSource: 'estimated', billing: 'api' },
  ])
  const { rows } = await testDerivedSource(taskSpend, { turns }, { evaluationTime: NOW })
  const items = costRows(rows)
  expect(items.map((item) => item.title)).toEqual(['Dear', 'Tie, newer', 'Tie, older', 'Cheap'])
  expect(items[0]).toEqual({
    id: 'dear',
    title: 'Dear',
    short: '$12',
    badge: '$12.40',
    icon: 'circle-dollar-sign',
    taskId: 'dear',
  })
  expect(items[3]).toMatchObject({ short: '<$1', badge: '$0.40' })
})

const manifest = JSON.parse(readFileSync(new URL('../acorn-plugin.json', import.meta.url), 'utf8'))
const costs = manifest.contributions.sources.find((source: { id: string }) => source.id === 'costs')

it("opens a row's breakdown over Costs instead of leaving for the task", () => {
  expect(costs.onSelect).toEqual({ verb: 'openOverlay', overlay: 'breakdown' })
  expect(manifest.contributions.frames.map((frame: { id: string; target: string }) => [frame.id, frame.target])).toContainEqual(['breakdown', 'overlay'])
})

it("names six default panels, each a starter on a source the Costs region takes", () => {
  expect(DEFAULT_PANELS).toHaveLength(costs.panels.max)
  for (const panel of DEFAULT_PANELS) expect(costs.panels.sources).toContain(panel.source)
  const own = (turnSpend.definition.starterPlans as { title: string }[]).map((plan) => plan.title)
  for (const panel of DEFAULT_PANELS.filter((panel) => panel.source.endsWith(':turn-spend'))) expect(own).toContain(panel.starter)
})
