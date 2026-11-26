# Cost explorer

An Acorn plugin that shows where agent spend went. It adds a **Costs** list to the workspace's left
rail: this calendar month's tasks, most costly first, with panels beside the list. It replaces the
session cost badge in the Agent pane with one you can press, which opens that session's cost broken
down by thread, piece, and tool. A task's row in Costs opens the same breakdown for the whole task.

It holds opinions only. Every number comes from the agents plugin's sources: **Agent turns**, **Agent
cost lines**, **Agent daily cost**, and **Agent session totals**. It stores nothing and spends no model
tokens.

## What it adds

| Contribution | What you see |
| --- | --- |
| Data source **Agent spend by task** | One row per task this month: cost, billed and included in plan, sessions, turns, and where the cost came from |
| Data source **Agent spend by turn** | One row per turn this month, labeled by login, plan, billing, and who started it. Four starter panels |
| Data source **Agent session cost breakdown** | One session's or one task's cost lines beside its turns' figures, plus the rows that explain the gap |
| Rail source **Costs** | This workspace's tasks this month, ranked by spend, each with its cost. Up to six panels beside the list |
| A badge on `agents:session-header` | The session's cost. Press it for the breakdown |
| Overlay **Cost breakdown** | A session's total, threads, pieces, tools, and turns. Or a task's total, then each of its sessions |

The rail list and the badge also draw in the terminal client. The panels and the breakdown don't,
and pressing the badge there does nothing.

Turn off **Agent session cost** in **Settings › Plugins** when you install this. Both draw a cost badge
in the same place, and this one counts the same way.

## The money rules

`src/money.ts` holds them. A turn's cost is the API price: what Claude or Codex reported, or the tokens
at your own price table in **Limits and cost**. Its label says where the figure came from and how the
login pays:

| Label | When |
| --- | --- |
| **Reported** | The provider reported the cost, on an API key or a login whose billing Agents doesn't know |
| **Calculated** | Acorn priced the tokens with your price table |
| **Included in plan** | The login is on a subscription plan, so the figure is what it would have cost on an API key |
| **Unpriced** | The model has no price in your table |
| **Mixed** | A sum of turns with more than one label. Unpriced turns don't count toward it |

- **Billed to an API key** counts turns whose login pays by the token. **Included in a plan** counts
  turns on a plan login. A turn whose billing Agents doesn't know counts in neither, so the cost can be
  more than the two added together.
- The login and its plan are what Agents recorded when the turn finished, so switching plans later
  doesn't relabel old spend.
- There are no plan fees and no share of limits. The Agent pane's **Plan usage** panel shows limits.
- Everything is in USD.

## The month

The rail and both spend sources cover this calendar month on the Node's clock. Agents' daily cost uses
the same day, so a month ends at midnight where the Node is, not at UTC midnight.

Each read asks Agent turns for its newest turns a page at a time and stops at the first turn from last
month. A month of turns costs a month of reads.

## The panels

The Costs rail takes panels on **Agent spend by task**, **Agent spend by turn**, **Agent turns**,
**Agent daily cost**, and **Agent session totals**, up to six. The starters:

| Starter | Source |
| --- | --- |
| Most costly tasks this month | Agent spend by task |
| Spend by day this month, by project | Agent spend by turn |
| Spend by model this month | Agent spend by turn |
| Spend by who started the turn this month | Agent spend by turn |
| Spend per login this month | Agent spend by turn |
| Spend by piece this month | Agent daily cost, a starter Agents ships |
| Most costly tools this month | Agent daily cost, a starter Agents ships |

`src/defaultPanels.ts` names the six the rail should start with: the four per-turn starters and the
two Agents ships. The rail list already ranks tasks, so the task starter isn't one of them. Acorn has no
manifest key for default panels yet, so the region starts empty until it does.

Each starter reads the source it's offered on. The panel launcher moves only that source onto the
workspace you picked, so a starter that read another plugin's source would read the whole Node. That's
why the per-turn starters have a source of their own.

## The breakdown

Press a session's badge. The overlay reads **Agent session cost breakdown** for that session and draws:

- The total, with its label.
- The thread tree: the session's own thread, then each subagent under the thread that started it, with
  its own cost and its cost with its subagents.
- A bar of the pieces: startup, your prompts, Acorn context, tools, replies, compaction, and other.
- The tools. **Calls** counts each tool's calls, across every thread and turn. **Call cost** is the
  model writing the calls, which is the line's output tokens. **Context cost** is the results, re-sent
  on every later request, which is the rest.
- The turns, each with its figure, its lines, and its gap.

Two rows make the breakdown add up to the turns:

- **Not explained** is a turn's reported cost minus its priced lines. It's often a price difference,
  not lost spend. Claude's reported cost differs from Acorn's price table. Opus 5.5 reports about 1.15
  times the table's price, and Fable and Sonnet about half. Below zero, the lines cost more than the
  provider reported, and the overlay says so under the bar.
- **Not broken down** is a turn with no cost lines, such as a Claude turn whose transcript Claude Code
  deleted after 30 days, or a harness Agents can't split.

Press a task's row in Costs and the overlay reads the breakdown for the task. It draws the task's total
and its notes, then each session, most costly first, with its pieces, threads, and tools. The first
session is open and the rest are folded. An archived or cancelled task reads the same, because Agents
keeps turn facts and cost lines after the task is gone. The row keeps you in Costs. It doesn't go to
the task.

The badge counts a turn while it runs. The overlay counts it once it finishes, so the two can differ
by the running turn.

## What it leaves out

- A row press that works in Acorn as it is. A rail `openOverlay` opens the overlay without the row
  (`packages/client-core/src/host/chrome/actions.ts`), so the overlay can't tell which task you pressed
  and says so. The overlay reads the row from the frame's `item`, so it works once Acorn hands an
  overlay the row it was opened from.
- The call and context split for a task's tools. A row has no model prices to hand over, as the
  session header does, so the task view shows each tool's calls and total only.
- Session titles in the task view. Agent turns carry none, so a session shows the start of its ID.

- The call and context split for a model the session header gave no price for, such as a subagent on
  another model. That tool's total still shows.
- Other periods than this month in the spend sources. Agent turns and Agent daily cost panels cover any
  period.
- Budgets, alerts, plan fees, other currencies, and sessions run outside Acorn.

## Build and install

The SDK and the plugin types aren't on npm. This plugin needs SDK 1.3.0. It knows Agent turns'
`account`, `plan`, and `billing`, and its test `fixtures` know Agent cost lines and Agent daily cost.
Pack both from an Acorn checkout of the branch `agent-cost-lines-and-login-on-turn-facts` into this
folder's `packs/`, where `PACKS` is that folder's absolute path:

```sh
pnpm --filter acorn-plugin-sdk pack --pack-destination PACKS
pnpm --filter acorn-plugin-types pack --pack-destination PACKS
```

Then, in this folder:

```sh
npm install
npm test
npm run check
npm run build
```

The build writes `dist/node.js` and `dist/client.js`, and rewrites the manifest's data source entries
from the sources in `src/`.

Install the folder from **Settings › Plugins › Install… › Local folder**. Approve the client bundle and
**Reads your data**, which reads Agent turns and Agent cost lines from Agents. Turn off **Agent session
cost**. Then open **Costs** in the left rail.

The plugin needs the agents plugin with its **Agent cost lines** and **Agent daily cost** sources, and
the `account`, `plan`, and `billing` fields on **Agent turns**.

```text
acorn-plugin.json            the manifest, rewritten by the build
src/money.ts                 the money rules, pure
src/spend.ts                 Agent spend by task and Agent spend by turn, with their starters
src/breakdown.ts             Agent session cost breakdown, and its gap rows
src/summary.ts               what the overlay draws, from the breakdown's rows, pure
src/rail.ts                  the Costs rail's rows
src/read.ts                  reading a month of an input, and reading a source back through the host
src/index.ts                 the Node entry: serves the sources and routes, and subscribes
src/client/index.ts          the client entry: the badge's tree in a worker, the overlay in a frame
src/client/SessionCostBadge.tsx  the badge, with sessionCost.ts and sessionCostLabel.ts from agent-cost
src/client/overlay.ts        the breakdown overlay, plain DOM, for a session or a task
src/defaultPanels.ts         the six panels the Costs rail should start with
scripts/manifest.mjs         rewrites the manifest's source entries on each build
```
