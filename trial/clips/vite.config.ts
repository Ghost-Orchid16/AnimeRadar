import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The trial page on its own: npx vite build --config trial/clips/vite.config.ts
// The website's build then takes it along as it is, as the page /clips/.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  publicDir: false,
  plugins: [react()],
  build: { outDir: '../../public/clips', emptyOutDir: true },
})
