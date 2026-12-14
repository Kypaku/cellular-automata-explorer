#!/usr/bin/env node
// Measures how long the rules classed Complex run before they repeat, with scripts/transients.c
// (compile it first, the commands are at its top), and writes data/rule-verdicts/transients.csv:
// the 3-colour totalistic rules classed Complex in totalistic-3color.csv, and for comparison with
// the table of Hudcova and Mikolov (arXiv:2108.01573) the 88 elementary rules that differ up to mirror
// image and colour swap. Run `npm run dataset` afterwards: it copies the summary into the rule tables.
//
//   node scripts/transients.mjs --exe ./transients [--out file] [--jobs n]     # about 20 minutes with 5 jobs
//
// By default it keeps 40 % of the processor busy, at low priority.
// Random starts are seeded by the rule and the ring size: the same code gives the same file.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rule-verdicts')
const MAX_STEPS = 1000000
const SIZES = [10, 15, 20, 25, 30, 35, 40, 50, 60, 80, 100, 130, 160, 200, 250, 300, 400]
const COLUMNS = ['space', 'code', 'cells', 'starts', 'unfinished', 'transient', 'se']
const SPACES = { elementary: 'e', 'totalistic-3color': 't' }

// Thresholds of the groups, set in the gaps of the measured values (see the README of the dataset).
const FULL = 400
const LONG = 1000
const STEEP = 1.6
const STEEP_SMALL_RING = 2000

// The 88 elementary rules that are the smallest code among their mirror image and colour swaps.
export function elementaryRepresentatives() {
  const map = (code, f) => {
    let out = 0
    for (let i = 0; i < 8; i++) if (f(code, i)) out |= 1 << i
    return out
  }
  const mirror = (c) => map(c, (r, i) => (r >> (((i & 1) << 2) | (i & 2) | (i >> 2))) & 1)
  const swap = (c) => map(c, (r, i) => !((r >> (7 - i)) & 1))
  return [...Array(256).keys()].filter((c) => c <= Math.min(mirror(c), swap(c), mirror(swap(c))))
}

// transients.csv -> { 'space/code': [{ cells, starts, unfinished, transient, se }, ...] }
export function parseTransients(csv) {
  const [head, ...lines] = csv.trim().split(/\r?\n/)
  if (head !== COLUMNS.join(',')) throw Error('transients.csv: unexpected columns')
  const out = {}
  for (const line of lines) {
    const [space, code, cells, starts, unfinished, transient, se] = line.split(',')
    const row = { cells: +cells, starts: +starts, unfinished: +unfinished, transient: transient === '' ? null : +transient, se: se === '' ? null : +se }
    ;(out[`${space}/${code}`] ||= []).push(row)
  }
  return out
}

// The largest ring on which at least 95 % of the starts repeated, the mean transient there, its growth
// (the slope of log transient over log cells from 100 cells up, so 1 = proportional to the ring; needs
// three sizes) and the group.
export function summarize(rows) {
  const good = rows.filter((r) => r.transient !== null && r.unfinished * 20 <= r.starts)
  if (!good.length) return { cells: null, transient: null, growth: null, group: 'unresolved' }
  const { cells, transient } = good.at(-1)
  const big = good.filter((r) => r.cells >= 100 && r.transient > 0)
  let growth = null
  if (big.length >= 3) {
    const x = big.map((r) => Math.log(r.cells))
    const y = big.map((r) => Math.log(r.transient))
    const mx = x.reduce((a, b) => a + b) / x.length
    const my = y.reduce((a, b) => a + b) / y.length
    growth = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0)
  }
  let group
  if (growth === null ? cells < FULL && transient > STEEP_SMALL_RING : growth > STEEP) group = 'steep'
  else if (cells < FULL) group = 'unresolved'
  else group = transient < LONG ? 'short' : 'long'
  return { cells, transient, growth, group }
}

function parseArgs(argv) {
  const args = { exe: null, out: path.join(dir, 'transients.csv'), jobs: Math.max(1, Math.floor(os.cpus().length * 0.4)) }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--exe') args.exe = path.resolve(argv[++i])
    else if (argv[i] === '--out') args.out = path.resolve(argv[++i])
    else if (argv[i] === '--jobs') args.jobs = Number(argv[++i])
    else throw Error(`unknown argument: ${argv[i]}`)
  }
  if (!args.exe) throw Error('--exe is missing: compile scripts/transients.c first')
  if (!(args.jobs >= 1)) throw Error('--jobs needs a number')
  return args
}

function measure(exe, space, code) {
  return new Promise((resolve, reject) => {
    const child = execFile(exe, [SPACES[space], code, MAX_STEPS, 'run', ...SIZES].map(String), (err, stdout) => {
      if (err) reject(Error(`${space} ${code}: ${err.message}`))
      else resolve(stdout.trim().split(/\r?\n/).map((l) => JSON.parse(l)))
    })
    try {
      os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {
      // a short measurement is already over
    }
  })
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const [head, ...lines] = fs.readFileSync(path.join(dir, 'totalistic-3color.csv'), 'utf8').trim().split(/\r?\n/)
  const iClass = head.split(',').indexOf('class')
  const complex = lines.map((l) => l.split(',')).filter((f) => f[iClass] === 'Complex').map((f) => Number(f[0]))
  const jobs = [
    ...elementaryRepresentatives().map((code) => ({ space: 'elementary', code })),
    ...complex.map((code) => ({ space: 'totalistic-3color', code })),
  ]
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++]
      job.rows = await measure(args.exe, job.space, job.code)
      if (++done % 20 === 0 || done === jobs.length) console.log(`${done}/${jobs.length}`)
    }
  }
  await Promise.all(Array.from({ length: args.jobs }, worker))
  const round = (v) => Math.round(v * 100) / 100
  const csv = jobs.flatMap(({ space, code, rows }) =>
    rows.map((r) => [space, code, r.n, r.m, r.unfinished, r.unfinished === r.m ? '' : round(r.mean), r.unfinished === r.m ? '' : round(r.se)].join(',')),
  )
  fs.writeFileSync(args.out, [COLUMNS.join(','), ...csv].join('\n') + '\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
}
