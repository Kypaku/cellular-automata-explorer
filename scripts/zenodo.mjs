#!/usr/bin/env node
// Archives a released version on Zenodo and gets it a DOI (RELEASE.md, "DOI (Zenodo)").
// Zenodo is not connected to GitHub (that needs write access to all public repositories);
// this script uploads the tag's source archive through the Zenodo deposit API instead.
//
//   node scripts/zenodo.mjs                     # draft for the version in CITATION.cff
//   node scripts/zenodo.mjs --version 0.3.0     # draft for another tag
//   node scripts/zenodo.mjs --publish           # draft + publish (a published record cannot be deleted)
//   node scripts/zenodo.mjs --dry-run           # print the metadata, touch nothing
//   node scripts/zenodo.mjs --sandbox           # sandbox.zenodo.org (needs its own token)
//
// Token: env ZENODO_TOKEN, else the file ~/.ca2026/zenodo-token (scopes deposit:write, deposit:actions).
// The first version starts a new concept; later ones become new versions of the concept DOI
// written in CITATION.cff (doi: 10.5281/zenodo.<concept id>).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Reads the few CITATION.cff fields Zenodo needs. Not a YAML parser: plain scalars,
// one folded block (abstract), and lists of scalars or of one-level maps.
export function parseCitation(text) {
  const lines = text.split(/\r?\n/)
  const out = {}
  const unquote = (v) => v.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1')
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z-]+):\s*(.*)$/.exec(lines[i])
    if (!m) continue
    const [, key, rest] = m
    if (rest === '>-' || rest === '>' || rest === '|') {
      const block = []
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) block.push(lines[++i].trim())
      out[key] = block.join(' ')
    } else if (rest === '') {
      const items = []
      while (i + 1 < lines.length && /^\s+(-\s|\S)/.test(lines[i + 1])) {
        const line = lines[++i]
        const item = /^\s+-\s+(.*)$/.exec(line)
        const field = /^\s+(?:-\s+)?([A-Za-z-]+):\s*(.*)$/.exec(line)
        if (field) {
          if (item) items.push({})
          items[items.length - 1][field[1]] = unquote(field[2])
        } else if (item) items.push(unquote(item[1]))
      }
      out[key] = items
    } else out[key] = unquote(rest)
  }
  return out
}

export function conceptId(cff) {
  const m = /^10\.5281\/zenodo\.(\d+)$/.exec(cff.doi || '')
  return m ? m[1] : null
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function zenodoMetadata(cff, version, date) {
  const repo = cff['repository-code']
  const description = [
    `<p>${escapeHtml(cff.abstract || cff.title)}</p>`,
    cff.url ? `<p>Live version: <a href="${cff.url}">${cff.url}</a></p>` : '',
    `<p>Source code: <a href="${repo}">${repo}</a></p>`,
  ].join('')
  return {
    upload_type: 'software',
    title: cff.title,
    creators: (cff.authors || []).map((a) => ({ name: `${a['family-names']}, ${a['given-names']}` })),
    description,
    version,
    publication_date: date,
    access_right: 'open',
    license: String(cff.license || '').toLowerCase(),
    keywords: cff.keywords || [],
    related_identifiers: [
      { identifier: `${repo}/tree/v${version}`, relation: 'isSupplementTo', resource_type: 'software', scheme: 'url' },
    ],
  }
}

function parseArgs(argv) {
  const args = { version: null, publish: false, dryRun: false, sandbox: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--publish') args.publish = true
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '--sandbox') args.sandbox = true
    else if (a === '--version') args.version = argv[++i]
    else if (a.startsWith('--version=')) args.version = a.slice(10)
    else if (a === '--help' || a === '-h') args.help = true
    else throw Error(`unknown argument: ${a}`)
  }
  return args
}

export function readToken() {
  if (process.env.ZENODO_TOKEN) return process.env.ZENODO_TOKEN.trim()
  const file = path.join(os.homedir(), '.ca2026', 'zenodo-token')
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim()
  throw Error(`no token: set ZENODO_TOKEN or put it into ${file}`)
}

// zenodo.org resolves to several addresses; some of them time out or drop the connection now
// and then. GET, PUT and DELETE are repeated after any network error (they are idempotent),
// POST only after a connect error, when the request was not sent at all.
async function send(method, url, init, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, init)
      return { res, text: await res.text() }
    } catch (e) {
      const code = e.cause?.code || e.message
      const safe = method !== 'POST' || /CONNECT_TIMEOUT|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN/.test(code)
      if (i >= tries || !safe) throw Error(`${method} ${url}: ${code}`)
      console.log(`  ${method} failed (${code}), retry ${i}`)
      await new Promise((r) => setTimeout(r, 2000 * i))
    }
  }
}

export function client(base, token) {
  return async function api(method, url, body, raw = false) {
    const full = url.startsWith('http') ? url : base + url
    console.log(`  ${method} ${full.replace(base, '')}`)
    const { res, text } = await send(method, full, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        // Zenodo answers 403 to fetch's default User-Agent ("node").
        'User-Agent': 'ca2026-release-script',
        Accept: 'application/json',
        ...(raw ? { 'Content-Type': 'application/octet-stream' } : body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: raw ? body : body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) throw Error(`${method} ${full.replace(base, '')}: ${res.status} ${text.slice(0, 500)}`)
    return text ? JSON.parse(text) : null
  }
}

// Zenodo may ignore ?status=draft and list published records too, so the state is checked here.
export const isDraft = (d) => !d.submitted && d.state !== 'done'

// Removes the files carried over into a draft; never touches a published record.
export async function clearDraft(api, draft) {
  if (!isDraft(draft)) throw Error(`${draft.id} is a published record, not a draft: nothing was changed`)
  for (const f of draft.files || []) await api('DELETE', `/deposit/depositions/${draft.id}/files/${f.id}`)
}

function sourceArchive(version) {
  const tag = `v${version}`
  execFileSync('git', ['rev-parse', '--verify', `${tag}^{tag}`], { cwd: root, stdio: 'ignore' })
  const name = `cellular-automata-explorer-${tag}.zip`
  const data = execFileSync('git', ['archive', '--format=zip', `--prefix=cellular-automata-explorer-${version}/`, tag], {
    cwd: root,
    maxBuffer: 512 * 1024 * 1024,
  })
  return { name, data }
}

function tagDate(version) {
  return execFileSync('git', ['log', '-1', '--format=%cs', `v${version}`], { cwd: root, encoding: 'utf8' }).trim()
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'))
    return
  }
  const cff = parseCitation(fs.readFileSync(path.join(root, 'CITATION.cff'), 'utf8'))
  const version = args.version || cff.version
  const date = version === cff.version && cff['date-released'] ? cff['date-released'] : tagDate(version)
  const metadata = zenodoMetadata(cff, version, date)
  const archive = sourceArchive(version)
  const concept = conceptId(cff)
  console.log(`version ${version}, ${archive.name} (${archive.data.length} bytes), concept ${concept || 'new'}`)
  if (args.dryRun) {
    console.log(JSON.stringify(metadata, null, 2))
    return
  }

  const base = args.sandbox ? 'https://sandbox.zenodo.org/api' : 'https://zenodo.org/api'
  const api = client(base, readToken())

  let draft
  if (concept) {
    const latest = await api('GET', `/records/${concept}/versions/latest`)
    if (latest.metadata?.version === version) throw Error(`version ${version} is already published: ${latest.links?.self_html || latest.id}`)
    // A draft of a new version left by an earlier run (e.g. without --publish) is reused:
    // asking for another new version while it exists fails with "Please remove all files first".
    const open = (await api('GET', '/deposit/depositions?status=draft')) || []
    const pending = open.find((d) => isDraft(d) && String(d.conceptrecid) === String(concept))
    if (pending) {
      draft = await api('GET', `/deposit/depositions/${pending.id}`)
    } else {
      const res = await api('POST', `/deposit/depositions/${latest.id}/actions/newversion`)
      draft = await api('GET', res.links.latest_draft)
    }
    await clearDraft(api, draft)
  } else {
    const open = (await api('GET', '/deposit/depositions?status=draft')) || []
    const found = open.find((d) => isDraft(d) && d.metadata?.title === metadata.title)
    // The list leaves out links.bucket, so read the draft itself.
    draft = found ? await api('GET', `/deposit/depositions/${found.id}`) : await api('POST', '/deposit/depositions', {})
    await clearDraft(api, draft)
  }
  if (!draft.links?.bucket) throw Error(`draft ${draft.id} has no file bucket link`)
  await api('PUT', `${draft.links.bucket}/${encodeURIComponent(archive.name)}`, archive.data, true)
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
