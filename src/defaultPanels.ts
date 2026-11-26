import { PLUGIN_ID } from './read'
import { TURN_SPEND } from './spend'

// The six panels the Costs rail starts with, by source and starter title. scripts/manifest.mjs writes
// them into the Costs region's `defaults`. Acorn places them in order, up to the region's `max`.
//
// The rail list already ranks tasks, so the task starter isn't here. The rest answer, in order: when
// the money went, on what model, on which login and harness, who started it, what it went on, and
// which tools.
export const DEFAULT_PANELS = [
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by day this month, by project' },
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by model this month' },
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by login and harness this month' },
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by who started the turn this month' },
  // Starters the agents plugin ships on Agent daily cost, in plugins/agents/src/shared/dailyCostSource.ts.
  { source: 'agents:daily-cost', starter: 'Spend by piece this month' },
  { source: 'agents:daily-cost', starter: 'Most costly tools this month' },
] as const
