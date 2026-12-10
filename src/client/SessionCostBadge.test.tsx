import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNode, type AcornBridge, type RemoteNode, type TreeMount } from 'acorn-plugin-sdk'
import { solidTree } from 'acorn-plugin-sdk/remote'
import { SessionCostBadge } from './SessionCostBadge'
import type { SessionHeaderProps } from './sessionHeaderContract'

const price = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 }
const props: SessionHeaderProps = {
  taskId: 'task-1',
  sessionId: 'session-1',
  providerId: 'claude-code',
  tokenAccounting: 'cumulative',
  costAccounting: 'cumulative',
  turns: [
    { turnId: 't1', model: 'claude-opus-5-5', usage: { cost: { amount: 0.4, currency: 'USD' } }, price },
    { turnId: 't2', model: 'claude-opus-5-5', usage: { cost: { amount: 1.25, currency: 'USD' } }, price },
  ],
}

// Mounts the badge on a detached root and returns the node it drew.
async function mount(openOverlay: TreeMount['host']['openOverlay'], drawn: SessionHeaderProps = props): Promise<RemoteNode> {
  const node = createNode('root')
  solidTree(SessionCostBadge as never)({} as AcornBridge, {
    entry: 'sessionCost',
    root: { node, dispatch: () => {}, dispose: () => {} },
    props: () => drawn,
    onProps: () => {},
    onUnmount: () => {},
    host: { invoke: () => Promise.reject(new Error('unused')), openOverlay },
  })
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  return node.children[0]!
}
const text = (node: RemoteNode): string => (node.type === '#text' ? String(node.props.value) : node.children.map(text).join(''))

afterEach(() => vi.restoreAllMocks())

describe('the session cost badge', () => {
  it("draws Agent session cost's figure as a chip you can press", async () => {
    const chip = await mount(vi.fn())
    expect(chip.type).toBe('Chip')
    expect(chip.props).toMatchObject({ size: 'xs', title: 'Session cost reported by the provider. Press for where it went.' })
    expect(text(chip)).toBe('$1.25')
  })

  it('adds spawned sessions to the figure and splits it in the tip', async () => {
    const reported = (turnId: string, amount: number) => ({
      turnId,
      model: 'claude-opus-5-5',
      usage: { cost: { amount, currency: 'USD' } },
      price,
    })
    const chip = await mount(vi.fn(), { ...props, subagentTurns: [reported('c1', 2), reported('c2', 0.25)] })
    expect(text(chip)).toBe('$3.50')
    expect(chip.props.title).toBe(
      'This session: $1.25\nSubagent sessions: $2.25\n\nSession cost reported by the provider. Press for where it went.',
    )
  })

  it("prices a spawned turn's cached input at the cache rates", async () => {
    // 15K uncached at $2, 1K out at $12, 80K cache reads at $0.20, 5K cache writes at $2.50: $0.0705.
    // Every input token at the full rate would be $0.212.
    const codexPrice = { input: 2, output: 12, cacheWrite: 2.5, cacheRead: 0.2 }
    const usage = { inputTokens: 100_000, outputTokens: 1_000, cachedInputTokens: 80_000, cacheWriteInputTokens: 5_000 }
    const chip = await mount(vi.fn(), {
      ...props,
      subagentTurns: [{ turnId: 'c1', model: 'gpt-5.6-terra', usage, price: codexPrice }],
    })
    expect(chip.props.title).toContain('Subagent sessions: ≈$0.07\n')
    expect(text(chip)).toBe('≈$1.32')
  })

  it("opens the breakdown with the session and each model's price", async () => {
    const openOverlay = vi.fn(async () => null)
    const chip = await mount(openOverlay as never)
    ;(chip.props.onPress as () => void)()
    expect(openOverlay).toHaveBeenCalledWith('breakdown', { sessionId: 'session-1', prices: { 'claude-opus-5-5': price } })
  })

  it('stays as it is in the terminal, which has no overlays', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const refusal = Object.assign(new Error('no overlays'), { code: 'unsupported_host' })
    const chip = await mount(vi.fn(() => Promise.reject(refusal)) as never)
    ;(chip.props.onPress as () => void)()
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(warn).not.toHaveBeenCalled()
    expect(chip.type).toBe('Chip')
  })

  it('says so when the overlay fails for another reason', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const chip = await mount(vi.fn(() => Promise.reject(new Error('too soon'))) as never)
    ;(chip.props.onPress as () => void)()
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(warn).toHaveBeenCalledOnce()
  })
})
