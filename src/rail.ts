import { shortUsd, usd } from './money'
import type { TaskSpendRow } from './spend'

// The Costs rail list: this workspace's tasks this month, most costly first.

const MAX_ROWS = 50

export type RailItem = {
  id: string
  title: string
  short: string
  badge: string
  icon: string
  taskId: string
}

// A narrow rail cuts the title and any fields, but never the badge, so the cost goes there in full.
// The project and the session count are in the breakdown instead.
export function costRows(rows: TaskSpendRow[]): RailItem[] {
  return [...rows]
    .sort((a, b) => b.data.costUsd - a.data.costUsd || b.data.lastActive - a.data.lastActive)
    .slice(0, MAX_ROWS)
    .map((row) => ({
      // The task's id. The breakdown overlay reads it back as the picked row.
      id: row.id,
      title: row.data.title,
      short: shortUsd(row.data.costUsd),
      badge: usd(row.data.costUsd),
      icon: 'circle-dollar-sign',
      taskId: row.data.taskId,
    }))
}
