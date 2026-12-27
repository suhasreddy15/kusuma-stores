import { defineConfig } from 'vite'
import vinext from 'vinext'
import { cloudflare } from '@cloudflare/vite-plugin'
import { fileURLToPath } from 'node:url'

const workerFile = (name) =>
  fileURLToPath(new URL('./cloudflare/' + name, import.meta.url))
export default defineConfig({
  resolve: {
    alias: {
      './convert-image': workerFile('convert-image.mjs'),
      './postgres': workerFile('postgres.mjs'),
      '@electric-sql/pglite': workerFile('no-local-db.mjs'),
    },
  },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
    }),
  ],
})
