import { PLUGIN_ID } from './read'
import { TURN_SPEND } from './spend'

// The six panels the Costs rail should start with, by source and starter title. Acorn has no manifest
// key for a region's default panels yet. scripts/manifest.mjs writes these once it does.
//
// The rail list already ranks tasks, so the task starter isn't here. The rest answer, in order: when
// the money went, on what model, billed or in a plan, who started it, what it went on, and which tools.
export const DEFAULT_PANELS = [
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by day this month, by project' },
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by model this month' },
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend per login this month' },
  { source: `${PLUGIN_ID}:${TURN_SPEND}`, starter: 'Spend by who started the turn this month' },
  // Starters the agents plugin ships on Agent daily cost, in plugins/agents/src/shared/dailyCostSource.ts.
  { source: 'agents:daily-cost', starter: 'Spend by piece this month' },
  { source: 'agents:daily-cost', starter: 'Most costly tools this month' },
] as const
