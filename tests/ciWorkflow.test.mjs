// .github/workflows/ci.yml, job deploy-site: the SITE_DEPLOY_TOKEN (write
// access to kypaku.github.io) must not sit in site/.git/config while `npm ci`
// and `vite build` run third-party code. actions/checkout persists the token it
// was given unless `persist-credentials: false`; then only the push step gets it.
//
// Plain .mjs like themeCss.test.mjs: the workflow is read as text with node:fs,
// and the app tsconfig has no Node types.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

/** The step blocks (from one `- ` at step indentation to the next) of a job. */
function jobSteps(job) {
  const start = workflow.indexOf(`\n  ${job}:\n`)
  if (start < 0) throw new Error(`no job "${job}" in ci.yml`)
  const rest = workflow.slice(start + 1)
  const next = rest.slice(1).search(/\n  [a-z][\w-]*:\n/)
  const body = next < 0 ? rest : rest.slice(0, next + 1)
  const steps = body.split('\n      - ').slice(1)
  if (steps.length === 0) throw new Error(`no steps in job "${job}"`)
  return steps
}

describe('ci.yml deploy-site: the site token', () => {
  const steps = jobSteps('deploy-site')

  it('every checkout in the job leaves no credentials behind', () => {
    const checkouts = steps.filter((step) => /uses: actions\/checkout@/.test(step))
    expect(checkouts.length).toBe(2)
    for (const step of checkouts) {
      expect(step).toMatch(/\n\s+persist-credentials: false\n/)
    }
  })

  it('reaches only the site checkout and the push step, not npm ci or the build', () => {
    const withToken = steps.filter((step) => step.includes('secrets.SITE_DEPLOY_TOKEN'))
    expect(withToken.length).toBe(2)
    expect(withToken[0]).toMatch(/Check out the site repo/)
    expect(withToken[1]).toMatch(/git -c "http\.https:\/\/github\.com\/\.extraheader=[^"]*" push origin/)
    for (const step of steps) {
      if (/npm ci|release\.mjs/.test(step)) {
        expect(step).not.toMatch(/secrets\.SITE_DEPLOY_TOKEN|\bSITE_TOKEN\b/)
      }
    }
  })
})
