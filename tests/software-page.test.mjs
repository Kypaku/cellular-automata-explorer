import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHECKED, OURS, PROGRAMS } from '../scripts/software-data'

const html = readFileSync(new URL('../public/software.html', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sourceText = (source) => {
  const url = new URL(source)
  const parts = url.pathname.split('/').filter(Boolean)
  return parts.length ? `${url.host}: ${decodeURIComponent(parts.at(-1))}` : url.host
}

describe('software page', () => {
  it('contains each program and all comparison facts from the data', () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
    expect(new Set(ids).size).toBe(ids.length)
    for (const program of PROGRAMS) {
      expect(html).toContain(`<section id="${program.id}">`)
      for (const value of [program.name, program.url, program.rules, program.code]) {
        expect(html).toContain(value)
      }
      const block = html.match(new RegExp(`<section id="${program.id}">([\\s\\S]*?)<\\/section>`))[1]
      expect(block).toContain(`<p><strong>Strengths:</strong> ${program.better}</p>`)
      expect(block).toContain(`<p><strong>Choose it</strong> ${program.choose}</p>`)
      const row = html.match(new RegExp(`<tr>\\s*<th scope="row"><a href="${escapeRegex(program.url)}">${escapeRegex(program.name)}</a></th>([\\s\\S]*?)</tr>`))[0]
      if (program.where === 'Browser') expect(row).toMatch(/data-label="Browser"><strong>Yes<\/strong><\/td>/)
      else expect(row).toContain(`<span>${program.where}</span>`)
      if (program.codeUrl) expect(html).toContain(program.codeUrl)
      for (const source of program.source) expect(block).toContain(`href="${source}">${sourceText(source)}</a>`)
    }
  })

  it('lists CA2026 last and presents its strengths and limits equally', () => {
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(1)
    expect(rows.at(-1)[0]).toMatch(/>CA2026<\/a> <span class="badge">this site<\/span>/)
    expect(rows.at(-1)[0]).not.toContain('CA2026 (OURS)')
    expect(rows.at(-1)[0]).toContain('this site')
    expect(html).toContain('<section id="ca2026">')
    expect(html).toContain(`<p><strong>Strengths:</strong> ${OURS.strengths}</p>`)
    expect(html).toContain(`<p><strong>Limits:</strong> ${OURS.limits}</p>`)
  })

  it('writes the checked date in prose and has responsive table labels', () => {
    const [year, month, day] = CHECKED.split('-').map(Number)
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    expect(html).toContain(`${day} ${months[month - 1]} ${year}`)
    for (const label of ['Rules', 'Browser', 'Code']) expect(html).toContain(`data-label="${label}"`)
    expect(html).toContain('@media (max-width: 42rem)')
    expect(html).toContain('<h2 id="comparison-title">Programs at a glance</h2>')
    expect(html).toContain('<table aria-labelledby="comparison-title">')
    expect(html).toMatch(/td:nth-child\(2\), th:nth-child\(2\) \{ width: 42%; \}/)
  })
})
