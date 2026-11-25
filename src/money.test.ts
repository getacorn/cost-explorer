import { afterEach, describe, expect, it } from 'vitest'
import { basisOf, billedUsd, combineBasis, includedUsd, shortUsd, startOfMonth, sumUsd, usd } from './money'

describe('the cost label', () => {
  it("names where a turn's cost came from and how its login pays", () => {
    expect(basisOf({ costUsd: 1, costSource: 'reported', billing: 'api' })).toBe('reported')
    expect(basisOf({ costUsd: 1, costSource: 'estimated', billing: 'unknown' })).toBe('calculated')
    // A plan login's turn is included in the plan, whatever priced it.
    expect(basisOf({ costUsd: 1, costSource: 'reported', billing: 'plan' })).toBe('included')
    expect(basisOf({ costUsd: null, costSource: 'unknown', billing: 'plan' })).toBe('unpriced')
  })

  it('combines turns into one label, leaving unpriced turns out unless every turn is', () => {
    expect(combineBasis([])).toBeNull()
    expect(combineBasis(['reported', 'unpriced', 'reported'])).toBe('reported')
    expect(combineBasis(['reported', 'included'])).toBe('mixed')
    expect(combineBasis(['unpriced', 'unpriced'])).toBe('unpriced')
  })
})

describe('billed and included', () => {
  it('bills only API-key turns, and counts only plan turns as included', () => {
    const api = { costUsd: 2, costSource: 'reported', billing: 'api' }
    const plan = { costUsd: 3, costSource: 'reported', billing: 'plan' }
    const unknown = { costUsd: 5, costSource: 'estimated', billing: 'unknown' }
    expect([api, plan, unknown].map(billedUsd)).toEqual([2, 0, 0])
    expect([api, plan, unknown].map(includedUsd)).toEqual([0, 3, 0])
    expect(billedUsd({ ...api, costUsd: null })).toBe(0)
  })

  it('adds money without float dust', () => {
    expect(sumUsd([0.1, 0.2])).toBe(0.3)
    expect(sumUsd([0.3, -0.1, -0.2])).toBe(0)
  })
})

describe('formatting', () => {
  it('shows cents, a floor below a cent, and a sign', () => {
    expect(usd(12.345)).toBe('$12.35')
    expect(usd(0.004)).toBe('<$0.01')
    expect(usd(0)).toBe('$0.00')
    expect(usd(-0.3)).toBe('-$0.30')
  })

  it('fits a rail icon', () => {
    expect(shortUsd(0)).toBe('$0')
    expect(shortUsd(0.4)).toBe('<$1')
    expect(shortUsd(12.4)).toBe('$12')
    expect(shortUsd(999.4)).toBe('$999')
    expect(shortUsd(1234)).toBe('$1.2k')
    expect(shortUsd(12_345)).toBe('$12k')
  })
})

describe('the month boundary', () => {
  const zone = process.env.TZ
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it("starts the month at midnight on the first, on the Node's clock", () => {
    const first = new Date(2026, 10, 1).getTime()
    expect(startOfMonth(new Date(2026, 10, 17, 15, 30).getTime())).toBe(first)
    expect(startOfMonth(first)).toBe(first)
    expect(startOfMonth(first - 1)).toBe(new Date(2026, 9, 1).getTime())
  })

  it('ends a New Zealand month at New Zealand midnight, not UTC midnight', () => {
    process.env.TZ = 'Pacific/Auckland'
    // 1:00 a.m. on December 1 in Auckland is still November 30 in UTC.
    const earlyDecember = Date.UTC(2026, 10, 30, 12)
    expect(startOfMonth(earlyDecember)).toBe(Date.UTC(2026, 10, 30, 11))
  })
})
