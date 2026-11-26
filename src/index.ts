import type { NodePlugin, Principal } from 'acorn-plugin-types'
import { SESSION_BREAKDOWN, sessionBreakdown, type BreakdownRow } from './breakdown'
import { costRows } from './rail'
import { PLUGIN_ID, readSource } from './read'
import { TASK_SPEND, taskSpend, TURN_SPEND, turnSpend, type TaskSpendRow } from './spend'

// scripts/manifest.mjs reads the sources from the build to write the manifest entries.
export const sources = [taskSpend, turnSpend, sessionBreakdown]
export { DEFAULT_PANELS } from './defaultPanels'

/** The host reads the rail again at most this often after turns finish. */
const REFRESH_MS = 5000

// A task-confined agent credential reads nothing here, as the sources themselves refuse it.
const trusted = (principal: Principal) =>
  principal.kind === 'device' || (principal.kind === 'internal' && principal.scope === 'service')

let refresh: ReturnType<typeof setTimeout> | undefined

export default {
  // Must equal the manifest id.
  name: PLUGIN_ID,
  init(ctx) {
    // A finished turn changes the month's spend, so ask the host to read the rail again.
    ctx.events.on('plugin:agents:turn-facts', () => {
      refresh ??= setTimeout(() => {
        refresh = undefined
        ctx.events.status()
      }, REFRESH_MS)
    })

    // The mount is stripped, so `/v1/p/acorn-cost-explorer/task-spend` arrives as `/task-spend`.
    ctx.routes.fetch(async (request, context) => {
      const { pathname, searchParams } = new URL(request.url)
      if (pathname === `/${TASK_SPEND}`) return taskSpend.fetch(request, context)
      if (pathname === `/${TURN_SPEND}`) return turnSpend.fetch(request, context)
      if (pathname === `/${SESSION_BREAKDOWN}`) return sessionBreakdown.fetch(request, context)
      if (!trusted(context.principal)) return Response.json({ error: 'forbidden' }, { status: 403 })
      const invocation = { principal: context.principal, signal: request.signal }
      try {
        if (request.method === 'GET' && pathname === '/costs') {
          // The host sends the active workspace, and the Node checks it when the source reads.
          const workspaceId = searchParams.get('workspace')
          if (!workspaceId) return Response.json({ items: [] })
          const rows = await readSource<TaskSpendRow['data']>(ctx.dataSources, invocation, TASK_SPEND, {
            workspaceId,
            parameters: {},
            inputs: { turns: { parameters: {} } },
          })
          return Response.json({ items: costRows(rows) })
        }
        if (request.method === 'GET' && pathname === '/breakdown') {
          // A session's badge names the session. A Costs row names its task.
          const session = searchParams.get('session') ?? ''
          const task = searchParams.get('task') ?? ''
          if (!session && !task) return Response.json({ error: 'session or task is required' }, { status: 400 })
          const rows: BreakdownRow[] = await readSource<BreakdownRow['data']>(ctx.dataSources, invocation, SESSION_BREAKDOWN, {
            parameters: { session, task },
            inputs: { lines: { parameters: {} }, turns: { parameters: {} } },
          })
          return Response.json({ rows })
        }
      } catch (error) {
        return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 })
      }
      return new Response('not found', { status: 404 })
    })
  },
  dispose() {
    clearTimeout(refresh)
    refresh = undefined
  },
} satisfies NodePlugin
