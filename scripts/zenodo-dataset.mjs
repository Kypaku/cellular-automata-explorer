#!/usr/bin/env node
// Uploads the rule-verdict dataset (data/rule-verdicts/, written by `npm run dataset`) to
// Zenodo as its own record, upload type "dataset", CC BY 4.0. Its version is the CA2026
// version that computed the verdicts (package.json). The record is found by its title: the
// first run starts a new concept, later versions become new versions of it.
//
//   node scripts/zenodo-dataset.mjs              # draft (shows the reserved DOI)
//   node scripts/zenodo-dataset.mjs --publish    # draft + publish (a published record cannot be deleted)
//   node scripts/zenodo-dataset.mjs --revision 2   # corrected files for the same CA2026 version: 0.4.0-r2
//   node scripts/zenodo-dataset.mjs --dry-run    # print the metadata and file list, touch nothing
//   node scripts/zenodo-dataset.mjs --sandbox    # sandbox.zenodo.org (needs its own token)
//
// Token: as for scripts/zenodo.mjs.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { clearDraft, client, conceptId, isDraft, parseCitation, readToken } from './zenodo.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'data', 'rule-verdicts')

export const TITLE =
  'Behaviour classes and gliders of all elementary, 3-colour totalistic and 2-colour 5-cell totalistic one-dimensional cellular automata'

// Class counts for the description, from the CSV files themselves.
export function countClasses(csv) {
  const [head, ...lines] = csv.trim().split(/\r?\n/)
  const cols = head.split(',')
  const iInit = cols.indexOf('init')
  const iClass = cols.indexOf('class')
  const iGl = cols.indexOf('gliders')
  const out = {}
  for (const line of lines) {
    const f = line.split(',')
    const c = (out[f[iInit]] ||= { rules: 0, gliders: 0 })
    c.rules++
    c[f[iClass]] = (c[f[iClass]] || 0) + 1
    if (f[iGl] === '1') c.gliders++
  }
  return out
}

// Rules whose transient_group is `long`.
export function countLong(csv) {
  const [head, ...lines] = csv.trim().split(/\r?\n/)
  const i = head.split(',').indexOf('transient_group')
  return lines.filter((l) => l.split(',')[i] === 'long').length
}

const CLASSES = ['Dead', 'Fixed', 'Periodic', 'Chaotic', 'Complex']
const SPACES = [
  ['elementary.csv', 'elementary (2 states, 3 cells)'],
  ['totalistic-3color.csv', '3-colour totalistic (3 cells)'],
  ['totalistic-2color-5cell.csv', '2-colour totalistic, 5 cells'],
]

export function datasetMetadata({ version, commit, date, software, softwareVersionDoi, repo, site, counts, longCount }) {
  const rows = []
  for (const [file, label] of SPACES) {
    for (const [init, c] of Object.entries(counts[file])) {
      rows.push(`<tr><td>${label}, ${init}</td><td>${c.rules}</td>${CLASSES.map((k) => `<td>${c[k] || 0}</td>`).join('')}<td>${c.gliders}</td></tr>`)
    }
  }
  const description = [
    '<p>Automated verdicts of the CA2026 cellular automaton explorer for every rule of three complete rule spaces of',
    ' one-dimensional cellular automata: the 256 elementary rules, the 2187 3-colour',
    ' totalistic rules with 3 cells (Wolfram codes) and the 64 2-colour totalistic rules with 5 cells.',
    ' Each row gives the behaviour class (Dead, Fixed, Periodic, Chaotic, Complex; loosely',
    " following Wolfram's four classes), the statistics behind it, whether moving localized structures (gliders)",
    ' were found, and a link that opens the rule in the online explorer.</p>',
    `<table><tr><th>Space, start</th><th>Rules</th>${CLASSES.map((k) => `<th>${k}</th>`).join('')}<th>Gliders</th></tr>${rows.join('')}</table>`,
    '<p>The verdicts come from fixed heuristics with fixed thresholds, not a ground truth: use them to find',
    ' candidates and compare rule spaces. The class from a random start is a vote over up to 15 seeded starts; the',
    ' votes and starts columns show how close it was. The Complex class also catches chaos confined between static',
    ' walls and domains that are still settling. The glider test also counts moving walls between two different areas,',
    ' and it misses gliders that chaos swallows early in most starts.',
    ' README.md lists these limits, the method, every column, the parameters and the changes between versions.</p>',
    '<p>For the 3-colour rules classed Complex, transients.csv gives the mean number of steps from a random start until',
    ' the row repeats, on rings of 10 to 400 cells (the measurement of Hudcová and Mikolov, arXiv:2108.01573). The',
    ` transient_group column singles out the ${longCount} rules that run long without growing explosively, as candidates for`,
    ' class 4; most of the others settle soon or are chaotic.</p>',
    '<p>Rules that are the same up to a mirror image or a swap of colours are tested once, by the smallest code among them,',
    ' and share the verdict (new in version 0.6.2; before, near a threshold two equal rules could get different verdicts).',
    ' The columns tested_code and symmetry tell which rule was tested. The elementary rules are no longer tested from a single cell. Version 0.6.3 has no class Stable any more: its 64 elementary rules, whose rows only move sideways, are Periodic. New in 0.6.2: rules that come out Dead or Fixed are run again on 801 cells, and lone gliders that the glider test missed are found (columns ring_cells and glider_test). Version 0.6.1 corrected the glider test of 0.6.0;',
    ' version 0.5.0 corrected the classes of 0.4.0.</p>',
    '<p>Random starts are seeded by the rule, so every verdict is reproducible: <code>npm run dataset</code> in the',
    ` source repository at commit <a href="${repo}/tree/${commit}">${commit.slice(0, 7)}</a> (classifier of CA2026`,
    ` ${version}) rewrites byte-identical files, except transients.csv, which scripts/transients.c measures. complex-3color.png shows all 3-colour rules classed Complex.</p>`,
    `<p>Interactive table, every number opens the rules behind it: <a href="${site}dataset.html">${site}dataset.html</a><br>Online explorer: <a href="${site}">${site}</a><br>Source code: <a href="${repo}">${repo}</a></p>`,
  ].join('')
  return {
    upload_type: 'dataset',
    title: TITLE,
    creators: software.creators,
    description,
    version,
    publication_date: date,
    access_right: 'open',
    license: 'cc-by-4.0',
    keywords: [
      'cellular automata',
      'one-dimensional cellular automata',
      'elementary cellular automata',
      'totalistic cellular automata',
      'Wolfram classes',
      'rule space',
      'gliders',
      'complexity',
    ],
    related_identifiers: [
      { identifier: softwareVersionDoi, relation: 'isDerivedFrom', resource_type: 'software', scheme: 'doi' },
      { identifier: `${repo}/tree/${commit}/data/rule-verdicts`, relation: 'isSupplementTo', resource_type: 'dataset', scheme: 'url' },
      { identifier: `${site}dataset.html`, relation: 'isSourceOf', resource_type: 'other', scheme: 'url' },
    ],
  }
}

function parseArgs(argv) {
  const args = { publish: false, dryRun: false, sandbox: false, revision: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--publish') args.publish = true
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '--sandbox') args.sandbox = true
    else if (a === '--revision') {
      args.revision = argv[++i]
      if (!/^([2-9]|[1-9]\d+)$/.test(args.revision || '')) throw Error('--revision needs a number from 2 up')
    } else if (a === '--help' || a === '-h') args.help = true
    else throw Error(`unknown argument: ${a}`)
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'))
    return
  }
  const cff = parseCitation(fs.readFileSync(path.join(root, 'CITATION.cff'), 'utf8'))
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version
  if (version !== cff.version) throw Error(`package.json ${version} and CITATION.cff ${cff.version} differ`)
  // Version of the dataset record; the software version stays the one that computed the verdicts.
  const recordVersion = args.revision ? `${version}-r${args.revision}` : version
  const files = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort()
  for (const need of ['README.md', 'parameters.json', 'transients.csv', ...SPACES.map((s) => s[0])]) {
    if (!files.includes(need)) throw Error(`${need} is missing in ${dir}: run npm run dataset`)
  }
  const counts = Object.fromEntries(SPACES.map(([f]) => [f, countClasses(fs.readFileSync(path.join(dir, f), 'utf8'))]))
  const longCount = countLong(fs.readFileSync(path.join(dir, 'totalistic-3color.csv'), 'utf8'))
  const base = args.sandbox ? 'https://sandbox.zenodo.org/api' : 'https://zenodo.org/api'
  const today = new Date().toLocaleDateString('sv')
  const software = { creators: (cff.authors || []).map((a) => ({ name: `${a['family-names']}, ${a['given-names']}` })) }
  // The files must be what the named commit writes.
  const dirty = execFileSync('git', ['status', '--porcelain', '--', 'data', 'scripts', 'src', 'package.json'], { cwd: root, encoding: 'utf8' })
  if (dirty.trim() && !args.dryRun) throw Error(`commit these first:\n${dirty}`)
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const meta = (softwareVersionDoi) =>
    ({
      ...datasetMetadata({ version, commit, date: today, software, softwareVersionDoi, repo: cff['repository-code'], site: cff.url, counts, longCount }),
      version: recordVersion,
    })

  if (args.dryRun) {
    console.log(JSON.stringify(meta('10.5281/zenodo.<version of CA2026 ' + version + '>'), null, 2))
    console.log(files.map((f) => `${f} ${fs.statSync(path.join(dir, f)).size}`).join('\n'))
    return
  }
  const api = client(base, readToken())

  // DOI of the software version that computed the verdicts.
  const concept = conceptId(cff)
  if (!concept) throw Error('CITATION.cff has no Zenodo DOI')
  const versions = await api('GET', `/records?q=conceptrecid:${concept}&all_versions=true&size=100`)
  const sw = versions.hits.hits.find((h) => h.metadata.version === version)
  if (!sw) throw Error(`CA2026 ${version} is not on Zenodo yet: run npm run zenodo first`)
  const metadata = meta(sw.doi)

  const mine = (await api('GET', `/deposit/depositions?size=100`)) || []
  const same = mine.filter((d) => d.title === TITLE || d.metadata?.title === TITLE)
  const draftFound = same.find(isDraft)
  const published = same.filter((d) => d.submitted).sort((a, b) => b.id - a.id)[0]
  let draft
  if (draftFound) {
    draft = await api('GET', `/deposit/depositions/${draftFound.id}`)
  } else if (published) {
    if (published.metadata?.version === recordVersion) throw Error(`dataset ${recordVersion} is already published: ${published.links?.html}`)
    const res = await api('POST', `/deposit/depositions/${published.id}/actions/newversion`)
    draft = await api('GET', res.links.latest_draft)
  } else {
    draft = await api('POST', '/deposit/depositions', {})
  }
  await clearDraft(api, draft)
  if (!draft.links?.bucket) throw Error(`draft ${draft.id} has no file bucket link`)
  for (const f of files) await api('PUT', `${draft.links.bucket}/${encodeURIComponent(f)}`, fs.readFileSync(path.join(dir, f)), true)
  draft = await api('PUT', `/deposit/depositions/${draft.id}`, { metadata })
  console.log(`draft ${draft.id}: ${draft.links.html}`)
  console.log(`reserved DOI: ${draft.metadata?.prereserve_doi?.doi || '?'}`)
  if (!args.publish) {
    console.log('not published (add --publish)')
    return
  }
  const done = await api('POST', `/deposit/depositions/${draft.id}/actions/publish`)
  console.log(`published: ${done.links.record_html || done.links.html}`)
  console.log(`DOI ${done.doi}, concept DOI ${done.conceptdoi}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
}
