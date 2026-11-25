import { expect, it } from 'vitest'
import { fixtures, testDerivedSource } from 'acorn-plugin-sdk/testing'
import { costRows } from './rail'
import { taskSpend } from './spend'

const NOW = new Date(2026, 10, 20, 12).getTime()

it('ranks tasks by spend, newest first on a tie, with a short label for the icon rail', async () => {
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
    fields: ['$12.40 included in plan', 'Web', '1 session'],
    icon: 'circle-dollar-sign',
    taskId: 'dear',
  })
  expect(items[3]).toMatchObject({ short: '<$1', fields: ['$0.40 reported', '', '1 session'] })
})
