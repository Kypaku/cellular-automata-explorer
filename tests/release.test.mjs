// scripts/release.mjs: the published build must be a production build.
// A shell with NODE_ENV=development (e.g. a terminal of an Electron dev app)
// made `vite build` bundle Vue's development build: 392 kB instead of 328 kB,
// with dev-only warnings, and the build output did not say so.
//
// Plain .mjs like themeCss.test.mjs: release.mjs is untyped Node code and the
// app tsconfig (which type-checks tests/**/*.ts) has no Node types.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyPlan,
  baseMatchesTarget,
  bodySnippetFile,
  buildEnv,
  htmlTransform,
  insertAfterBody,
  looksLikeDevBuild,
  parseArgs,
  planRelease,
} from '../scripts/release.mjs'

const require = createRequire(import.meta.url)
const vueRuntime = (file) => readFileSync(require.resolve(`@vue/runtime-core/dist/${file}`), 'utf8')

describe('release build environment', () => {
  it('forces NODE_ENV=production over an inherited development value', () => {
    expect(buildEnv({ NODE_ENV: 'development', PATH: '/bin' })).toEqual({ NODE_ENV: 'production', PATH: '/bin' })
  })

  it('sets NODE_ENV=production when it is not set', () => {
    expect(buildEnv({}).NODE_ENV).toBe('production')
  })

  it('does not change the passed environment', () => {
    const env = { NODE_ENV: 'development' }
    buildEnv(env)
    expect(env.NODE_ENV).toBe('development')
  })
})

describe('development build detection', () => {
  it("recognizes Vue's development runtime", () => {
    expect(looksLikeDevBuild(vueRuntime('runtime-core.cjs.js'))).toBe(true)
  })

  it("does not flag Vue's production runtime", () => {
    expect(looksLikeDevBuild(vueRuntime('runtime-core.cjs.prod.js'))).toBe(false)
  })
})

// CI (deploy-site job) runs on Linux and passes an absolute --target that is not
// ../kypaku.github.io/pages/ca2026, e.g. /home/runner/work/ca2026/ca2026/site/pages/ca2026.
describe('target outside ../ (absolute path, POSIX or Windows)', () => {
  const tmpDirs = []
  afterEach(() => {
    for (const d of tmpDirs.splice(0)) rmSync(d, { recursive: true, force: true })
  })
  const write = (file, text) => {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, text)
  }

  it('resolves --target to an absolute path, both spellings', () => {
    const abs = path.join(os.tmpdir(), 'site', 'pages', 'ca2026')
    expect(parseArgs(['--target', abs]).target).toBe(abs)
    expect(parseArgs([`--target=${abs}`]).target).toBe(abs)
    expect(path.isAbsolute(parseArgs(['--target', 'site/pages/ca2026']).target)).toBe(true)
  })

  it('matches the build base for CI and Windows paths', () => {
    expect(baseMatchesTarget('/pages/ca2026/', '/home/runner/work/ca2026/ca2026/site/pages/ca2026')).toBe(true)
    expect(baseMatchesTarget('/pages/ca2026/', '/home/runner/work/site/pages/ca2026/')).toBe(true)
    expect(baseMatchesTarget('/pages/ca2026/', 'C:\\Users\\me\\site\\pages\\ca2026')).toBe(true)
    expect(baseMatchesTarget('/pages/ca2026/', '/home/runner/work/site/pages/ca2026-old')).toBe(false)
    expect(baseMatchesTarget('/pages/ca2026/', '/home/runner/work/site/ca2026')).toBe(false)
  })

  it('syncs into an absolute temp folder, keeps verification files, prunes empty dirs', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'ca2026-release-'))
    tmpDirs.push(root)
    const dist = path.join(root, 'dist')
    const target = path.join(root, 'site', 'pages', 'ca2026')
    write(path.join(dist, 'index.html'), 'new index')
    write(path.join(dist, 'assets', 'index-new.js'), 'new js')
    write(path.join(dist, 'sitemap.xml'), 'same')
    write(path.join(target, 'index.html'), 'old index')
    write(path.join(target, 'assets', 'index-old.js'), 'old js')
    write(path.join(target, 'sitemap.xml'), 'same')
    write(path.join(target, 'stale', 'old.txt'), 'stale')
    write(path.join(target, 'google0123abcd.html'), 'verification')
    write(path.join(target, 'CNAME'), 'example.org')
    write(path.join(target, '.nojekyll'), '')

    const plan = planRelease(dist, target)
    expect(plan).toEqual({
      add: ['assets/index-new.js'],
      update: ['index.html'],
      same: ['sitemap.xml'],
      remove: ['assets/index-old.js', 'stale/old.txt'],
      keep: ['.nojekyll', 'CNAME', 'google0123abcd.html'],
    })

    applyPlan(plan, dist, target)
    expect(readFileSync(path.join(target, 'index.html'), 'utf8')).toBe('new index')
    expect(readdirSync(path.join(target, 'assets'))).toEqual(['index-new.js'])
    expect(existsSync(path.join(target, 'stale'))).toBe(false)
    expect(readFileSync(path.join(target, 'google0123abcd.html'), 'utf8')).toBe('verification')
    expect(existsSync(path.join(target, 'CNAME'))).toBe(true)
    expect(existsSync(path.join(target, '.nojekyll'))).toBe(true)

    const again = planRelease(dist, target)
    expect(again.add.length + again.update.length + again.remove.length).toBe(0)
  })

  // The visit counter lives only in the site repo (pages/ca2026.body.html), not in this repo.
  it('inserts the site-only snippet after <body> of .html pages, and only there', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'ca2026-release-'))
    tmpDirs.push(root)
    const dist = path.join(root, 'dist')
    const target = path.join(root, 'site', 'pages', 'ca2026')
    expect(bodySnippetFile(target)).toBe(path.join(root, 'site', 'pages', 'ca2026.body.html'))
    expect(bodySnippetFile(target + path.sep)).toBe(path.join(root, 'site', 'pages', 'ca2026.body.html'))
    write(path.join(dist, 'index.html'), '<html><head></head><body class="x"><div id="app"></div></body></html>')
    write(path.join(dist, 'examples.html'), '<body>examples</body>')
    write(path.join(dist, 'assets', 'index.js'), 'console.log("<body>")')
    write(path.join(target, 'examples.html'), '<body>\n<!-- counter -->\nexamples</body>')
    write(path.join(target, 'assets', 'index.js'), 'console.log("<body>")')
    const transform = htmlTransform('\n<!-- counter -->\n')

    const plan = planRelease(dist, target, [], transform)
    expect(plan).toMatchObject({ add: ['index.html'], update: [], same: ['assets/index.js', 'examples.html'] })
    applyPlan(plan, dist, target, transform)
    expect(readFileSync(path.join(target, 'index.html'), 'utf8')).toBe(
      '<html><head></head><body class="x">\n<!-- counter -->\n<div id="app"></div></body></html>'
    )
    expect(readFileSync(path.join(target, 'assets', 'index.js'), 'utf8')).toBe('console.log("<body>")')

    // Without the snippet file the pages go out as built, and the counter is removed from them.
    expect(htmlTransform('  \n')).toBe(null)
    expect(planRelease(dist, target).update).toEqual(['examples.html', 'index.html'])
    expect(insertAfterBody('<p>no body tag</p>', 'x')).toBe('<p>no body tag</p>')
  })
})
