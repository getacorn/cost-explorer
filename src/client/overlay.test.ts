// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { AcornBridge } from 'acorn-plugin-sdk'
import { fixtures } from 'acorn-plugin-sdk/testing'
import { breakdownRows } from '../breakdown'
import { mountOverlay, PRICE_NOTE } from './overlay'

const rows = breakdownRows(
  fixtures('agents:cost-lines', [
    { turnId: 't1', thread: 'main', piece: 'startup', costUsd: 0.3 },
    { turnId: 't1', thread: 'main', piece: 'tool', tool: 'Bash', calls: 4, costUsd: 0.6, outputTokens: 1000, model: 'claude-opus-5-5' },
  ]),
  fixtures('agents:turns', [
    { turnId: 't1', ordinal: 0, costUsd: 1, costSource: 'reported', billing: 'api' },
    { turnId: 't2', ordinal: 1, costUsd: 0.25, costSource: 'reported', billing: 'api' },
  ]),
)

const bridge = (input: unknown, get: AcornBridge['api']['get']) => ({ context: { input }, api: { get } }) as unknown as AcornBridge

describe('the breakdown overlay', () => {
  it('reads the session the badge named and draws the labeled total, the gap, and each table', async () => {
    const get = vi.fn(async () => ({ rows }))
    const root = document.createElement('div')
    const prices = { 'claude-opus-5-5': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 } }
    await mountOverlay(bridge({ sessionId: 'session 1', prices }, get as never), root)
    expect(get).toHaveBeenCalledWith('/v1/p/acorn-cost-explorer/breakdown?session=session%201')
    const text = root.textContent!
    expect(root.querySelector('.ce-amount')!.textContent).toBe('$1.25')
    expect(root.querySelector('.ce-basis')!.textContent).toBe('Reported')
    // Reported $1.00 minus $0.90 of priced lines, said to be a price difference.
    expect(text).toContain('Not explained: $0.10.')
    expect(text).toContain(PRICE_NOTE)
    expect(text).toContain('Not broken down: $0.25.')
    expect(text).toContain('Prices come from your own price table')
    const tools = [...root.querySelectorAll('section')].find((section) => section.querySelector('h2')!.textContent === 'Tools')!
    expect([...tools.querySelectorAll('th')].map((cell) => cell.textContent)).toEqual(['Tool', 'Calls', 'Call cost', 'Context cost', 'Total'])
    const tool = [...tools.querySelectorAll('tr')].find((row) => row.textContent!.startsWith('Bash'))!
    // 1,000 output tokens at $20 a million is the call. The rest is the result, re-sent.
    expect([...tool.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['Bash', '4', '$0.02', '$0.58', '$0.60'])
    expect(root.querySelectorAll('.ce-bar [data-piece]')).toHaveLength(4)
  })

  it('says what went wrong instead of drawing nothing', async () => {
    const root = document.createElement('div')
    await mountOverlay(bridge(undefined, vi.fn()), root)
    expect(root.textContent).toBe("This view opens from a session's cost badge.")
    await mountOverlay(bridge({ sessionId: 's' }, vi.fn(async () => Promise.reject(new Error('forbidden')))), root)
    expect(root.textContent).toBe('The breakdown could not be read: forbidden')
    await mountOverlay(bridge({ sessionId: 's' }, vi.fn(async () => ({ rows: [] })) as never), root)
    expect(root.textContent).toBe('This session has no finished turns yet.')
  })
})
