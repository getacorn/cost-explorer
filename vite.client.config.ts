import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

// The client half, as one browser file. The badge's JSX compiles to calls into the SDK's remote
// module, so it becomes Acorn's tree, not DOM. The overlay draws plain DOM and uses no JSX. Solid and
// the SDK are inlined, because a client bundle can't import, and the build runs after the node half's,
// so it keeps dist/node.js.
export default defineConfig({
  plugins: [solid({ solid: { generate: 'universal', moduleName: 'acorn-plugin-sdk/remote' } })],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: false,
    minify: false,
    reportCompressedSize: false,
    lib: { entry: 'src/client/index.ts', formats: ['es'], fileName: () => 'client.js' },
  },
})
