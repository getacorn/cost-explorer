// The money rules, pure, so every source, route, and the overlay label a figure the same way.
//
// A turn's cost is the API price: what Claude or Codex reported, or the tokens at the person's own
// price table. Where it came from, and how the login pays, decide its label.

export type Basis = 'reported' | 'calculated' | 'included' | 'unpriced'
/** A sum of turns whose bases differ. */
export type Mixed = Basis | 'mixed'

/** The fields of an Agent turns record the rules read. */
export type TurnMoney = { costUsd: number | null; costSource: string; billing: string }

export const BASIS_CHOICES = [
  { id: 'reported', label: 'Reported', tone: 'ok' },
  { id: 'calculated', label: 'Calculated', tone: 'accent' },
  { id: 'included', label: 'Included in plan', tone: 'muted' },
  { id: 'unpriced', label: 'Unpriced', tone: 'warn' },
  { id: 'mixed', label: 'Mixed', tone: 'muted' },
] as const

export const basisLabel = (basis: Mixed): string => BASIS_CHOICES.find((choice) => choice.id === basis)!.label

/** A turn with no price is unpriced. A turn on a plan login is included in the plan, whatever priced
 *  it. Otherwise the provider reported it, or it was calculated from the tokens. */
export function basisOf(turn: TurnMoney): Basis {
  if (turn.costUsd === null) return 'unpriced'
  if (turn.billing === 'plan') return 'included'
  return turn.costSource === 'reported' ? 'reported' : 'calculated'
}

/** One label for several turns. Unpriced turns don't change the label of the ones that have a price.
 *  Null for no turns. */
export function combineBasis(bases: readonly Basis[]): Mixed | null {
  if (!bases.length) return null
  const priced = new Set(bases.filter((basis) => basis !== 'unpriced'))
  if (!priced.size) return 'unpriced'
  return priced.size === 1 ? [...priced][0]! : 'mixed'
}

/** What an API key paid for this turn. A plan login or an unknown login pays nothing here. */
export const billedUsd = (turn: TurnMoney): number => (turn.billing === 'api' ? (turn.costUsd ?? 0) : 0)
/** What this turn would have cost on an API key, for a login on a plan. */
export const includedUsd = (turn: TurnMoney): number => (turn.billing === 'plan' ? (turn.costUsd ?? 0) : 0)

/** "$12.35", with a floor below one cent. */
export function usd(amount: number): string {
  if (amount > 0 && amount < 0.005) return '<$0.01'
  const sign = amount < 0 ? '-' : ''
  return `${sign}$${Math.abs(amount).toFixed(2)}`
}

/** A few characters for an icon-width rail: "$12", "$1.2k", "<$1". */
export function shortUsd(amount: number): string {
  if (amount <= 0) return '$0'
  if (amount < 1) return '<$1'
  if (amount < 999.5) return `$${Math.round(amount)}`
  return `$${(amount / 1000).toFixed(amount < 9_950 ? 1 : 0)}k`
}

/** Midnight on the first of this month, on the Node's clock. Agents' daily cost uses the same day, so a
 *  month ends where the Node's clock says, not at UTC midnight. */
export function startOfMonth(now: number): number {
  const date = new Date(now)
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}

/** Adds money without float dust, so a sum of lines can equal a reported figure. `|| 0` turns -0 into
 *  0. */
export const sumUsd = (amounts: readonly number[]): number =>
  Math.round(amounts.reduce((total, amount) => total + amount, 0) * 1e9) / 1e9 || 0
