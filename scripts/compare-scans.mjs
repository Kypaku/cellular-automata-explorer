#!/usr/bin/env node
// Compares two scans from scripts/scan-rules.ts rule by rule.
//
//   node scripts/compare-scans.mjs before.json after.json [--allow Chaotic>Complex,Undefined>Complex]
//
// Prints, per rule space, how many rules kept or changed their class and glider verdict,
// a matrix of class transitions and the changed rules. Exits with 1 when a rule changed
// in a way not listed in --allow (class transitions as From>To, glider ones as
// gliders:true>false), or when the two scans do not cover the same rules.
import fs from 'node:fs'

const [beforeFile, afterFile, ...rest] = process.argv.slice(2)
if (!beforeFile || !afterFile) {
  console.error('usage: node scripts/compare-scans.mjs before.json after.json [--allow From>To,...]')
  process.exit(2)
}
const allowIdx = rest.indexOf('--allow')
const allowed = new Set(allowIdx >= 0 ? rest[allowIdx + 1].split(',') : [])

const load = (f) => new Map(JSON.parse(fs.readFileSync(f, 'utf8')).map((r) => [`${r.space}:${r.key}`, r]))
const before = load(beforeFile)
const after = load(afterFile)

let failed = false
const missing = [...before.keys()].filter((k) => !after.has(k))
const extra = [...after.keys()].filter((k) => !before.has(k))
if (missing.length || extra.length) {
  console.log(`rule sets differ: ${missing.length} missing after, ${extra.length} new after`)
  failed = true
}

const spaces = [...new Set([...before.values()].map((r) => r.space))]
const unexpected = []
for (const space of spaces) {
  const keys = [...before.keys()].filter((k) => before.get(k).space === space && after.has(k))
  const matrix = new Map()
  const glider = new Map()
  const changed = []
  for (const k of keys) {
    const b = before.get(k)
    const a = after.get(k)
    const t = `${b.class}>${a.class}`
    matrix.set(t, (matrix.get(t) || 0) + 1)
    const g = `gliders:${b.gliders}>${a.gliders}`
    glider.set(g, (glider.get(g) || 0) + 1)
    if (b.class !== a.class || b.gliders !== a.gliders) changed.push({ k, b, a, t, g })
    if (b.class !== a.class && !allowed.has(t)) unexpected.push(`${k} ${t}`)
    if (b.gliders !== a.gliders && !allowed.has(g)) unexpected.push(`${k} ${g}`)
  }
  const same = keys.length - changed.length
  console.log(`\n== ${space}: ${keys.length} rules, ${same} unchanged, ${changed.length} changed`)
  for (const [t, n] of [...matrix].sort((x, y) => y[1] - x[1])) {
    const [from, to] = t.split('>')
    if (from !== to) console.log(`  class ${t}: ${n}`)
  }
  for (const [g, n] of glider) {
    const [from, to] = g.slice(8).split('>')
    if (from !== to) console.log(`  ${g}: ${n}`)
  }
  const show = changed.slice(0, 40).map(({ k, t, g, b, a }) => {
    const parts = []
    if (b.class !== a.class) parts.push(t)
    if (b.gliders !== a.gliders) parts.push(g)
    return `${k.slice(space.length + 1)} ${parts.join(' ')}`
  })
  if (show.length) console.log(`  changed: ${show.join('; ')}${changed.length > 40 ? ` … (+${changed.length - 40})` : ''}`)
}

if (unexpected.length) {
  console.log(`\nNOT ALLOWED (${unexpected.length}): ${unexpected.slice(0, 60).join('; ')}`)
  failed = true
}
console.log(failed ? '\nFAIL' : '\nOK: every change is in the allowed list')
process.exit(failed ? 1 : 0)
