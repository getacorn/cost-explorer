import type { AcornBridge } from 'acorn-plugin-sdk'
import type { BreakdownRow } from '../breakdown'
import { basisLabel, usd } from '../money'
import { PLUGIN_ID } from '../read'
import { sessionSummaries, summarize, type Summary, type ThreadNode, type TokenPrice } from '../summary'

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

function header(summary: Summary, count: string, title: string | null): HTMLElement[] {
  const gap = summary.notExplainedUsd
  return [
    ...(title ? [h('h1', { class: 'ce-title' }, title)] : []),
    h(
      'header',
      { class: 'ce-total' },
      h('span', { class: 'ce-amount' }, usd(summary.totalUsd)),
      summary.basis && h('span', { class: 'ce-basis', 'data-basis': summary.basis }, basisLabel(summary.basis)),
      h('span', { class: 'ce-muted' }, count),
    ),
    ...[
      summary.unpricedTurns > 0 &&
        h('p', { class: 'ce-note' }, `${summary.unpricedTurns} ${summary.unpricedTurns === 1 ? 'turn has' : 'turns have'} no figure, because the model has no price in your price table.`),
      gap > 0 && h('p', { class: 'ce-note' }, h('strong', {}, `Not explained: ${usd(gap)}. `), "The provider's reported cost minus the priced lines. ", PRICE_NOTE),
      gap < 0 &&
        h('p', { class: 'ce-note' }, h('strong', {}, `Not explained: ${usd(gap)}. `), `The priced lines come to ${usd(-gap)} more than the reported cost. `, PRICE_NOTE),
      summary.notBrokenDownUsd > 0 &&
        h('p', { class: 'ce-note' }, h('strong', {}, `Not broken down: ${usd(summary.notBrokenDownUsd)}. `), "Turns with no cost lines, such as a Claude turn whose transcript Claude Code deleted, or a harness Agents can't split."),
    ].filter((note): note is HTMLElement => Boolean(note)),
  ]
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

/** The pieces, threads, and tools: what one session's cost went on. `heading` is h3 inside a task. */
function sections(summary: Summary, heading = 'h2'): Child[] {
  const pieced = summary.pieces.reduce((total, piece) => total + piece.costUsd, 0)
  return [
    h(
      'section',
      {},
      h(heading, {}, 'Pieces'),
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
    h('section', {}, h(heading, {}, 'Threads'), table(['Thread', 'Own', 'With subagents'], threadRows(summary.threads))),
    summary.tools.length > 0 &&
      h(
        'section',
        { 'data-section': 'tools' },
        h(heading, {}, 'Tools'),
        h('p', { class: 'ce-muted' }, 'Call cost is the model writing the calls. Context cost is the results, re-sent on every later request.'),
        table(
          ['Tool', 'Calls', 'Call cost', 'Context cost', 'Total'],
          summary.tools.map((tool) =>
            h('tr', {}, h('td', {}, tool.tool), h('td', { class: 'ce-num' }, String(tool.calls)), money(tool.callUsd), money(tool.contextUsd), money(tool.costUsd)),
          ),
        ),
      ),
  ]
}

const footer = () =>
  h(
    'footer',
    { class: 'ce-muted' },
    'Prices come from your own price table, in Limits and cost. The header badge counts a turn while it runs, and this view counts it once it finishes.',
  )

export function renderSummary(summary: Summary): HTMLElement {
  return h(
    'div',
    { class: 'ce-root' },
    ...header(summary, `${plural(summary.turns.length, 'finished turn', 'finished turns')}`, null),
    ...sections(summary),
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
    footer(),
  )
}

/** A task: its total, then each session, most costly first, folded so a long task stays short. */
export function renderTask(rows: BreakdownRow[], prices: Record<string, TokenPrice> = {}): HTMLElement {
  const total = summarize(rows, prices)
  const sessions = sessionSummaries(rows, prices)
  const title = rows.find((row) => row.data.taskTitle)?.data.taskTitle ?? null
  const count = `${plural(sessions.length, 'session', 'sessions')}, ${plural(total.turns.length, 'finished turn', 'finished turns')}`
  return h(
    'div',
    { class: 'ce-root' },
    ...header(total, count, title),
    ...sessions.map(({ sessionId, summary }, index) =>
      h(
        'details',
        { class: 'ce-session', 'data-session': sessionId, ...(index === 0 ? { open: '' } : {}) },
        h(
          'summary',
          {},
          h('span', {}, `Session ${sessionId.slice(0, 8)}`),
          h('span', { class: 'ce-muted' }, plural(summary.turns.length, 'turn', 'turns')),
          h('span', { class: 'ce-num' }, usd(summary.totalUsd)),
        ),
        h('div', { class: 'ce-root' }, ...sections(summary, 'h3')),
      ),
    ),
    footer(),
  )
}

/** What a badge or a Costs row hands over. A badge names a session and its models' prices. A row names a
 *  task, which has no prices, so its tools show totals without the call and context split. */
type OverlayInput = { sessionId?: string; taskId?: string; prices?: Record<string, TokenPrice> }

/** Reads the session or task the opener named and draws it, or says what went wrong. */
export async function mountOverlay(bridge: AcornBridge, root: HTMLElement): Promise<void> {
  const input = (bridge.context.input ?? {}) as OverlayInput
  // A Costs row's id is its task. The frame gets it as `item` when Acorn passes the picked row to an overlay.
  const taskId = input.taskId ?? bridge.context.item
  const say = (text: string) => root.replaceChildren(h('p', { class: 'ce-root ce-note' }, text))
  const query = input.sessionId ? `session=${encodeURIComponent(input.sessionId)}` : taskId ? `task=${encodeURIComponent(taskId)}` : null
  if (!query) return say(NO_TARGET)
  say('Reading the cost lines…')
  try {
    const { rows } = await bridge.api.get<{ rows: BreakdownRow[] }>(`/v1/p/${PLUGIN_ID}/breakdown?${query}`)
    const prices = input.prices ?? {}
    if (!rows.length) return say(input.sessionId ? 'This session has no finished turns yet.' : 'This task has no finished turns.')
    root.replaceChildren(input.sessionId ? renderSummary(summarize(rows, prices)) : renderTask(rows, prices))
  } catch (error) {
    say(`The breakdown could not be read: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export const NO_TARGET =
  "Acorn didn't say which task or session to show. A session's cost badge in the Agent pane opens its breakdown."
