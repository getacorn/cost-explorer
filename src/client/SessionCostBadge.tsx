import type { AcornBridge, TreeMount } from 'acorn-plugin-sdk'
import { Chip } from 'acorn-plugin-sdk/remote'
import { Show } from 'solid-js'
import { estimateSessionCost, sessionCacheUsage } from './sessionCost'
import { sessionCacheLabel, sessionCostLabel } from './sessionCostLabel'
import type { SessionHeaderProps, SessionHeaderTokenPrice } from './sessionHeaderContract'

/** What the badge hands the breakdown overlay. */
export type BreakdownInput = { sessionId: string; prices: Record<string, SessionHeaderTokenPrice> }

/** Each model's price, from the session's turns, so the overlay can split a tool's cost into its calls
 *  and its results. The newest turn wins when a model's price changed. */
export function modelPrices(props: SessionHeaderProps): Record<string, SessionHeaderTokenPrice> {
  const prices: Record<string, SessionHeaderTokenPrice> = {}
  for (const turn of props.turns) if (turn.model && turn.price) prices[turn.model] = turn.price
  return prices
}

type Props = SessionHeaderProps & { bridge: AcornBridge; host: TreeMount['host'] }

// The Agent session cost badge, with the same figure, as a `Chip` because it's pressed. Pressing it
// opens the breakdown. A host with no overlays, which is what the terminal is, refuses with
// `unsupported_host`, and the badge stays as it is.
export function SessionCostBadge(props: Props) {
  const cost = () => estimateSessionCost(props)
  const open = () => {
    const input: BreakdownInput = { sessionId: props.sessionId, prices: modelPrices(props) }
    props.host.openOverlay('breakdown', input).catch((error: unknown) => {
      if ((error as { code?: unknown } | null)?.code !== 'unsupported_host')
        console.warn('[acorn-cost-explorer] the breakdown did not open', error)
    })
  }
  return (
    <Show when={cost()}>
      {(value) => {
        // Accessors, because this callback runs once while each new turn changes the numbers.
        const estimated = () => value().source === 'estimated'
        const tip = () => {
          const source = estimated()
            ? 'Estimated from the tokens used and the prices in Limits and cost. Your bill may differ.'
            : 'Session cost reported by the provider.'
          const cache = sessionCacheUsage(props)
          return `${cache ? `${source} ${sessionCacheLabel(cache)}` : source} Press for where it went.`
        }
        return (
          <Chip size="xs" title={tip()} onPress={open}>
            {sessionCostLabel(value().amountUsd, estimated())}
          </Chip>
        )
      }}
    </Show>
  )
}
