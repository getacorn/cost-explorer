// The build's last step: rewrite the manifest's data source entries from the built sources, so the
// inputs Acorn asks the person to approve are the ones the code reads.
import { readFileSync, writeFileSync } from 'node:fs'
import { derivedSourceManifest } from 'acorn-plugin-sdk/data'
import { sources } from '../dist/node.js'
// DEFAULT_PANELS is in dist/node.js as well. When Acorn's manifest takes a region's default panels, write
// it into the Costs source's `panels` here.

const manifest = JSON.parse(readFileSync('acorn-plugin.json', 'utf8'))
manifest.contributions = { ...manifest.contributions, dataSources: sources.map(derivedSourceManifest) }
writeFileSync('acorn-plugin.json', JSON.stringify(manifest, null, 2) + '\n')
