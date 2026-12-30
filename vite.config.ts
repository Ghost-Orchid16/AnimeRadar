import react from '@vitejs/plugin-react'
import { build, defineConfig, type Plugin } from 'vite'

/** Builds the loading screen and puts it into the page itself, so that it is there before anything else has arrived. */
const opening = (): Plugin => ({
  name: 'opening',
  transformIndexHtml: {
    order: 'post',
    async handler(html) {
      const built = await build({
        configFile: false,
        publicDir: false,
        logLevel: 'warn',
        build: { write: false, rolldownOptions: { input: 'src/opening/start.ts', output: { format: 'iife' } } },
      })
      if (!('output' in built)) throw new Error('The loading screen was not built')
      const script = `<script>${built.output[0].code.trim()}</script>`
      // The styles come after it, or it would have to wait for them.
      const styles = html.match(/<link rel="stylesheet".*?>/g) ?? []
      for (const link of styles) html = html.replace(link, '')
      return html.replace('<div id="root"></div>', (root) => [root, script, ...styles].join('\n    '))
    },
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), opening()],
})
