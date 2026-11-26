// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { AcornBridge } from 'acorn-plugin-sdk'
import { fixtures } from 'acorn-plugin-sdk/testing'
import { breakdownRows } from '../breakdown'
import { mountOverlay, NO_TARGET, PRICE_NOTE, renderSummary } from './overlay'
import { summarize } from '../summary'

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

const bridge = (input: unknown, get: AcornBridge['api']['get'], item?: string) =>
  ({ context: { input, ...(item ? { item } : {}) }, api: { get } }) as unknown as AcornBridge

// One archived task with two sessions. Agents keeps both after the task is gone.
const taskRows = breakdownRows(
  fixtures('agents:cost-lines', [
    { turnId: 'a', sessionId: 'aaaaaaaa-1', thread: 'main', piece: 'output', costUsd: 0.4 },
    { turnId: 'b', sessionId: 'bbbbbbbb-2', thread: 'main', piece: 'tool', tool: 'Read', calls: 7, costUsd: 2 },
  ]),
  fixtures('agents:turns', [
    { turnId: 'a', sessionId: 'aaaaaaaa-1', taskTitle: 'Old task', ordinal: 0, costUsd: 0.4, costSource: 'reported', billing: 'plan' },
    { turnId: 'b', sessionId: 'bbbbbbbb-2', taskTitle: 'Old task', ordinal: 0, costUsd: 2, costSource: 'reported', billing: 'plan' },
  ]),
)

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
    // Each note is its label and figure. What the label means is the label's tooltip.
    expect([...root.querySelectorAll('.ce-note')].map((note) => note.textContent)).toEqual(['Not explained $0.10', 'Not broken down $0.25'])
    expect(root.querySelector('.ce-note strong')!.getAttribute('title')).toContain(PRICE_NOTE)
    expect(text).not.toContain(PRICE_NOTE)
    expect(text).not.toContain('Prices come from your own price table')
    // Every table sits in a box that scrolls it sideways.
    expect([...root.querySelectorAll('table')].every((table) => table.parentElement!.classList.contains('ce-table'))).toBe(true)
    const tools = root.querySelector('[data-section="tools"]')!
    const heads = [...tools.querySelectorAll('th')]
    expect(heads.map((cell) => cell.textContent)).toEqual(['Tool', 'Calls', 'Call cost', 'Context cost', 'Total'])
    // The two costs are defined in their headers' tooltips, and the section has no paragraph.
    expect(heads.map((cell) => Boolean(cell.getAttribute('title')))).toEqual([false, false, true, true, false])
    expect(tools.querySelector('p')).toBeNull()
    const tool = [...tools.querySelectorAll('tr')].find((row) => row.textContent!.startsWith('Bash'))!
    // 1,000 output tokens at $20 a million is the call. The rest is the result, re-sent.
    expect([...tool.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['Bash', '4', '$0.02', '$0.58', '$0.60'])
    expect(root.querySelectorAll('.ce-bar [data-piece]')).toHaveLength(4)
  })

  it("reads the task a Costs row names, and draws each session's pieces, threads, and tools", async () => {
    const get = vi.fn(async () => ({ rows: taskRows }))
    const root = document.createElement('div')
    // A row's id is its task, handed over as the frame's item.
    await mountOverlay(bridge(undefined, get as never, 'task 1'), root)
    expect(get).toHaveBeenCalledWith('/v1/p/acorn-cost-explorer/breakdown?task=task%201')
    expect(root.querySelector('.ce-title')!.textContent).toBe('Old task')
    expect(root.querySelector('.ce-amount')!.textContent).toBe('$2.40')
    expect(root.querySelector('.ce-basis')!.textContent).toBe('Included in plan')
    expect(root.textContent).toContain('2 sessions, 2 finished turns')
    const sessions = [...root.querySelectorAll('details.ce-session')]
    // Most costly first, and only the first is open.
    expect(sessions.map((session) => session.getAttribute('data-session'))).toEqual(['bbbbbbbb-2', 'aaaaaaaa-1'])
    expect(sessions.map((session) => session.hasAttribute('open'))).toEqual([true, false])
    expect(sessions[0]!.querySelector('summary')!.textContent).toBe('Session bbbbbbbb1 turn$2.00')
    expect([...sessions[0]!.querySelectorAll('h3')].map((heading) => heading.textContent)).toEqual(['Pieces', 'Threads', 'Tools'])
    // A row hands over no prices, so the split is unknown, but the calls and the total stand.
    const read = [...sessions[0]!.querySelectorAll('[data-section="tools"] td')].map((cell) => cell.textContent)
    expect(read).toEqual(['Read', '7', '—', '—', '$2.00'])
  })

  it('counts unpriced turns beside the total instead of a sentence', () => {
    const unpriced = renderSummary(
      summarize(
        breakdownRows(
          fixtures('agents:cost-lines', []),
          fixtures('agents:turns', [
            { turnId: 'u1', ordinal: 0, costUsd: null, costSource: 'unpriced', billing: 'api' },
            { turnId: 'u2', ordinal: 1, costUsd: null, costSource: 'unpriced', billing: 'api' },
          ]),
        ),
      ),
    )
    expect([...unpriced.querySelectorAll('.ce-total > span')].map((span) => span.textContent)).toEqual(['$0.00', 'Unpriced', '2 finished turns', '2 unpriced'])
    expect(unpriced.querySelector('.ce-note')).toBeNull()
  })

  it('takes a task named in the input as well', async () => {
    const get = vi.fn(async () => ({ rows: [] }))
    const root = document.createElement('div')
    await mountOverlay(bridge({ taskId: 't' }, get as never), root)
    expect(get).toHaveBeenCalledWith('/v1/p/acorn-cost-explorer/breakdown?task=t')
    expect(root.textContent).toBe('This task has no finished turns.')
  })

  it('says what went wrong instead of drawing nothing', async () => {
    const root = document.createElement('div')
    await mountOverlay(bridge(undefined, vi.fn()), root)
    expect(root.textContent).toBe(NO_TARGET)
    await mountOverlay(bridge({ sessionId: 's' }, vi.fn(async () => Promise.reject(new Error('forbidden')))), root)
    expect(root.textContent).toBe('The breakdown could not be read: forbidden')
    await mountOverlay(bridge({ sessionId: 's' }, vi.fn(async () => ({ rows: [] })) as never), root)
    expect(root.textContent).toBe('This session has no finished turns yet.')
  })
})
