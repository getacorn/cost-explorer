import { defineConfig } from 'vitest/config'
import solid from 'vite-plugin-solid'

// The badge's JSX compiles the way the client build compiles it, so its test sees the real tree. Tests
// run in Node, and the overlay's test asks for a DOM itself.
export default defineConfig({
  plugins: [solid({ solid: { generate: 'universal', moduleName: 'acorn-plugin-sdk/remote' } })],
  test: { environment: 'node' },
})
