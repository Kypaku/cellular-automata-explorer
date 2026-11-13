import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}

// index.html carries "softwareVersion": "__APP_VERSION__" in its JSON-LD block;
// fill it from package.json so the published page always names the released version.
function appVersionInHtml(version: string): Plugin {
  return {
    name: 'ca2026-app-version-in-html',
    transformIndexHtml: (html) => html.replaceAll('__APP_VERSION__', version),
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: '/pages/ca2026/',
  plugins: [appVersionInHtml(pkg.version), UnoCSS(), vue()],
  // These tests click through real panels; a .vue file built for ssr has no render function or handlers.
  test: { testTransformMode: { web: ['**/tests/ca03/panels.test.ts'] } },
})
