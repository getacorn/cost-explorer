// The build's last step: rewrite the manifest's data source entries from the built sources, so the
// inputs Acorn asks the person to approve are the ones the code reads, and the Costs region's default
// panels from src/defaultPanels.ts.
import { readFileSync, writeFileSync } from 'node:fs'
import { derivedSourceManifest } from 'acorn-plugin-sdk/data'
import { DEFAULT_PANELS, sources } from '../dist/node.js'

const manifest = JSON.parse(readFileSync('acorn-plugin.json', 'utf8'))
const costs = manifest.contributions.sources.find((source) => source.id === 'costs')
costs.panels = { ...costs.panels, defaults: DEFAULT_PANELS.map(({ source, starter }) => ({ source, starter })) }
manifest.contributions = { ...manifest.contributions, dataSources: sources.map(derivedSourceManifest) }
writeFileSync('acorn-plugin.json', JSON.stringify(manifest, null, 2) + '\n')
