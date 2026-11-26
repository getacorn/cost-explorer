import { shortUsd, usd } from './money'
import type { TaskSpendRow } from './spend'

// The Costs rail list: this workspace's tasks this month, most costly first.

const MAX_ROWS = 50

export type RailItem = {
  id: string
  title: string
  subtitle: string
  short: string
  badge: string
  icon: string
  taskId: string
}

// A narrow rail cuts the title and the subtitle, but never the badge, so the cost goes there in full.
// The subtitle is short: where the task ran, such as "Claude · work". The project and the session count
// are in the breakdown instead.
export function costRows(rows: TaskSpendRow[]): RailItem[] {
  return [...rows]
    .sort((a, b) => b.data.costUsd - a.data.costUsd || b.data.lastActive - a.data.lastActive)
    .slice(0, MAX_ROWS)
    .map((row) => ({
      // The task's id. The breakdown overlay reads it back as the picked row.
      id: row.id,
      title: row.data.title,
      subtitle: ranOn(row.data.logins),
      short: shortUsd(row.data.costUsd),
      badge: usd(row.data.costUsd),
      icon: 'circle-dollar-sign',
      taskId: row.data.taskId,
    }))
}

/** One login: "Claude · work". One harness, several logins: "Claude · work, Default". Several harnesses:
 *  "Claude, Codex". `logins` are the task's "<harness> · <login>" pairs. */
export function ranOn(logins: readonly string[]): string {
  if (logins.length <= 1) return logins[0] ?? ''
  const pairs = logins.map((login) => login.split(' · ') as [string, string])
  const harnesses = [...new Set(pairs.map(([harness]) => harness))]
  return harnesses.length === 1 ? `${harnesses[0]} · ${pairs.map(([, login]) => login).join(', ')}` : harnesses.join(', ')
}
