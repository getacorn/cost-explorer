import { basisLabel, shortUsd, usd } from './money'
import type { TaskSpendRow } from './spend'

// The Costs rail list: this workspace's tasks this month, most costly first.

const MAX_ROWS = 50

export type RailItem = {
  id: string
  title: string
  short: string
  fields: string[]
  icon: string
  taskId: string
}

export function costRows(rows: TaskSpendRow[]): RailItem[] {
  return [...rows]
    .sort((a, b) => b.data.costUsd - a.data.costUsd || b.data.lastActive - a.data.lastActive)
    .slice(0, MAX_ROWS)
    .map((row) => {
      const { costUsd, basis, sessions, projectName } = row.data
      const sessionCount = `${sessions} ${sessions === 1 ? 'session' : 'sessions'}`
      return {
        id: row.id,
        title: row.data.title,
        short: shortUsd(costUsd),
        fields: [`${usd(costUsd)} ${basisLabel(basis).toLowerCase()}`, projectName ?? '', sessionCount],
        icon: 'circle-dollar-sign',
        // The source's `openTask` goes to this task.
        taskId: row.data.taskId,
      }
    })
}
