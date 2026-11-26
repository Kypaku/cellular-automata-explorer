import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

// Serve the same citation metadata in the published simulator as in the repository.
function softwareMetadata(version: string): Plugin {
  return {
    name: 'ca2026-software-metadata',
    transformIndexHtml: (html) => html.replaceAll('__APP_VERSION__', version),
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'CITATION.cff',
        source: readFileSync(new URL('./CITATION.cff', import.meta.url)),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: '/pages/ca2026/',
  plugins: [softwareMetadata(pkg.version), UnoCSS(), vue()],
  // These tests click through real panels; a .vue file built for ssr has no render function or handlers.
  test: { testTransformMode: { web: ['**/tests/ca03/panels.test.ts'] } },
})
