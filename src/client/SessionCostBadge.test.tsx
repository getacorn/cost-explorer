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
async function mount(openOverlay: TreeMount['host']['openOverlay']): Promise<RemoteNode> {
  const node = createNode('root')
  solidTree(SessionCostBadge as never)({} as AcornBridge, {
    entry: 'sessionCost',
    root: { node, dispatch: () => {}, dispose: () => {} },
    props: () => props,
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
