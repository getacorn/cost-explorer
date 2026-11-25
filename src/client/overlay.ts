import type { AcornBridge } from 'acorn-plugin-sdk'
import type { BreakdownRow } from '../breakdown'
import { basisLabel, usd } from '../money'
import { PLUGIN_ID } from '../read'
import { summarize, type Summary, type ThreadNode } from '../summary'
import type { BreakdownInput } from './SessionCostBadge'

// The breakdown overlay: plain DOM in the overlay's iframe. The bundle's JSX compiles to Acorn's tree
// for the badge, so this half uses none. The SDK's bridge applies the host's appearance push to
// `:root`, and styles.css reads only host tokens, so a theme change repaints it.

type Child = Node | string | null | false
function h(tag: string, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value)
  for (const child of children) if (child) element.append(child)
  return element
}
const table = (head: string[], rows: HTMLElement[]) =>
  h('table', {}, h('thead', {}, h('tr', {}, ...head.map((cell) => h('th', {}, cell)))), h('tbody', {}, ...rows))
const money = (amount: number | null) => h('td', { class: 'ce-num' }, amount === null ? '—' : usd(amount))

export const PRICE_NOTE =
  "This is often a price difference, not lost spend. Claude's reported cost differs from your price table: Opus 5.5 reports about 1.15 times the table's price, and Fable and Sonnet about half."

function threadRows(nodes: ThreadNode[], depth = 0): HTMLElement[] {
  return nodes.flatMap((node) => [
    h(
      'tr',
      {},
      h('td', { style: `padding-left: calc(${depth} * var(--space-4, 16px))` }, node.label),
      money(node.ownUsd),
      money(node.totalUsd),
    ),
    ...threadRows(node.children, depth + 1),
  ])
}

export function renderSummary(summary: Summary): HTMLElement {
  const turns = summary.turns.length
  const gap = summary.notExplainedUsd
  const pieced = summary.pieces.reduce((total, piece) => total + piece.costUsd, 0)
  return h(
    'div',
    { class: 'ce-root' },
    h(
      'header',
      { class: 'ce-total' },
      h('span', { class: 'ce-amount' }, usd(summary.totalUsd)),
      summary.basis && h('span', { class: 'ce-basis', 'data-basis': summary.basis }, basisLabel(summary.basis)),
      h('span', { class: 'ce-muted' }, `${turns} finished ${turns === 1 ? 'turn' : 'turns'}`),
    ),
    summary.unpricedTurns > 0 &&
      h('p', { class: 'ce-note' }, `${summary.unpricedTurns} ${summary.unpricedTurns === 1 ? 'turn has' : 'turns have'} no figure, because the model has no price in your price table.`),
    gap > 0 && h('p', { class: 'ce-note' }, h('strong', {}, `Not explained: ${usd(gap)}. `), "The provider's reported cost minus the priced lines. ", PRICE_NOTE),
    gap < 0 &&
      h('p', { class: 'ce-note' }, h('strong', {}, `Not explained: ${usd(gap)}. `), `The priced lines come to ${usd(-gap)} more than the reported cost. `, PRICE_NOTE),
    summary.notBrokenDownUsd > 0 &&
      h('p', { class: 'ce-note' }, h('strong', {}, `Not broken down: ${usd(summary.notBrokenDownUsd)}. `), "Turns with no cost lines, such as a Claude turn whose transcript Claude Code deleted, or a harness Agents can't split."),
    h(
      'section',
      {},
      h('h2', {}, 'Pieces'),
      h(
        'div',
        { class: 'ce-bar', role: 'img', 'aria-label': summary.pieces.map((piece) => `${piece.label} ${usd(piece.costUsd)}`).join(', ') },
        ...summary.pieces.map((piece) =>
          h('span', { 'data-piece': piece.piece, style: `flex-grow: ${pieced ? piece.costUsd / pieced : 0}`, title: `${piece.label}: ${usd(piece.costUsd)}` }),
        ),
      ),
      h(
        'ul',
        { class: 'ce-legend' },
        ...summary.pieces.map((piece) =>
          h('li', {}, h('span', { class: 'ce-swatch', 'data-piece': piece.piece }), `${piece.label} `, h('span', { class: 'ce-muted' }, usd(piece.costUsd))),
        ),
      ),
    ),
    h('section', {}, h('h2', {}, 'Threads'), table(['Thread', 'Own', 'With subagents'], threadRows(summary.threads))),
    summary.tools.length > 0 &&
      h(
        'section',
        {},
        h('h2', {}, 'Tools'),
        h('p', { class: 'ce-muted' }, "Call cost is the model writing the calls. Context cost is the results, re-sent on every later request. Requests counts the requests that paid for the tool, not its calls."),
        table(
          ['Tool', 'Requests', 'Call cost', 'Context cost', 'Total'],
          summary.tools.map((tool) =>
            h('tr', {}, h('td', {}, tool.tool), h('td', { class: 'ce-num' }, String(tool.requests)), money(tool.callUsd), money(tool.contextUsd), money(tool.costUsd)),
          ),
        ),
      ),
    h(
      'section',
      {},
      h('h2', {}, 'Turns'),
      table(
        ['Turn', 'Cost', 'From', 'Lines', 'Not explained'],
        summary.turns.map((turn) =>
          h(
            'tr',
            {},
            h('td', {}, turn.number === null ? 'Unknown turn' : `Turn ${turn.number}`),
            money(turn.costUsd),
            h('td', {}, turn.basis ? basisLabel(turn.basis) : '—'),
            turn.brokenDown ? money(turn.linesUsd) : h('td', {}, 'Not broken down'),
            turn.brokenDown ? money(turn.notExplainedUsd) : h('td', {}, '—'),
          ),
        ),
      ),
    ),
    h(
      'footer',
      { class: 'ce-muted' },
      'Prices come from your own price table, in Limits and cost. The header badge counts a turn while it runs, and this view counts it once it finishes.',
    ),
  )
}

/** Reads the session the badge named and draws it, or says what went wrong. */
export async function mountOverlay(bridge: AcornBridge, root: HTMLElement): Promise<void> {
  const input = bridge.context.input as Partial<BreakdownInput> | undefined
  const say = (text: string) => root.replaceChildren(h('p', { class: 'ce-root ce-note' }, text))
  if (!input?.sessionId) return say("This view opens from a session's cost badge.")
  say("Reading the session's cost lines…")
  try {
    const { rows } = await bridge.api.get<{ rows: BreakdownRow[] }>(
      `/v1/p/${PLUGIN_ID}/breakdown?session=${encodeURIComponent(input.sessionId)}`,
    )
    root.replaceChildren(rows.length ? renderSummary(summarize(rows, input.prices ?? {})) : h('p', { class: 'ce-root ce-note' }, 'This session has no finished turns yet.'))
  } catch (error) {
    say(`The breakdown could not be read: ${error instanceof Error ? error.message : String(error)}`)
  }
}
