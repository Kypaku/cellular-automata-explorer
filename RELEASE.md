# Release checklist 2026

Current release: **v0.3.0** (2026-12-04). Changes: [CHANGELOG.md](CHANGELOG.md).
How the publishing works in general: README, section *Release*.

## 1. Before the release

- [ ] Working tree is clean and on `master`: `git status`, `git log --oneline -5`.
- [ ] `package.json` and `package-lock.json` have the new version (`npm version <x.y.z> --no-git-tag-version`).
- [ ] `CHANGELOG.md` has a `## <x.y.z> — <date>` section; nothing is left under *Unreleased*.
- [ ] `version` and `date-released` in `CITATION.cff` match that section.
- [ ] Dependencies are installed from the lock file: `npm ci`.
- [ ] Checks pass locally (the same as CI):
  ```bash
  npm run type-check
  npm test
  npm run build
  ```
- [ ] `npm run preview` — the built app opens, the canvas renders, a rule can be changed,
      the classification ("Analysis") runs without console errors.
- [ ] The site repo `../kypaku.github.io` exists next to this repo and has no uncommitted changes.

## 2. Release commands

One run on Windows does sections 2 and 3 (checks, `npm run release`, tag, push of `master` and
the tag, commit and push of the site; asks "Выпустить v<x.y.z>? (да/нет)" before the tag and pushes):
`powershell -ExecutionPolicy Bypass -File .\release.ps1` — with `-DryRun` it only runs the checks
and prints the commands (nothing is built, written, tagged or pushed). The owner runs it, not agents.

The same steps by hand:

```bash
npm run release -- --dry-run     # preview: what will be added (+), updated (~), deleted (-)
npm run release                  # build + sync dist/ into ../kypaku.github.io/pages/ca2026
git tag -a v0.3.0 -m "ca2026 v0.3.0"   # local annotated tag on the release commit
```

Check the dry-run list: only `index.html`, `assets/*` and public files should change;
`google*.html`, `CNAME` and `.nojekyll` must never be in the delete list.
The visit counter (Yandex Metrika) is not in this repo: it lives in the site repo as
`pages/ca2026.body.html`, and the release script puts that file right after `<body>` of every
published `.html` page (the script prints `site markup: ...` when it does). To change or remove the
counter, edit or delete that file in the site repo and publish again.
`sitemap.xml` comes from `public/`; `robots.txt` is not part of the build: crawlers read it only at
the site root, so it is kept in the root of the kypaku.github.io repo and is never touched by the release.

## 3. Left for the owner (manual steps)

These are not done by `npm run release` or by agents (`release.ps1` does steps 1 and 3 after the confirmation;
with the `SITE_DEPLOY_TOKEN` secret set, CI does step 3 — see *Automatic site deploy* below):

1. Push this repo and the tag:
   ```bash
   git push origin master
   git push origin v0.3.0        # CI runs the checks and uploads dist/ as ca2026-dist-v0.3.0
   ```
2. Check the CI run for the tag on GitHub (Actions → CI) — all three jobs green (`check`, `release-build`, `deploy-site`).
3. Publish the site: in `../kypaku.github.io` review `git status`, open
   `pages/ca2026/index.html` locally, then commit with the command the release script printed
   (`ca2026: publish build ...`) and `git push`.
4. Open the live page (`/pages/ca2026/`) after GitHub Pages finishes and do a quick smoke test.

## Automatic site deploy (CD)

The CI job `deploy-site` (`.github/workflows/ci.yml`) can do step 3 above for you: on a pushed
`v*` tag, after the checks, it checks out `Kypaku/kypaku.github.io` (branch `main` — Pages deploys
from it; the old `master` there is not used), runs
`node scripts/release.mjs --target <site>/pages/ca2026` (build + sync; `google*.html`, `CNAME`,
`.nojekyll` are kept), and if anything changed commits `ca2026: publish build <tag> <date> UTC`
as `github-actions[bot]` and pushes to `main`. That push starts the site's Pages workflow
(`static.yml`), so the page updates a few minutes after the tag. If nothing changed it stops.
Without the secret the job only prints the notice "Site deploy skipped" and stays green.

One-time setup by the owner (GitHub web UI):

1. GitHub → avatar → **Settings** → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**.
2. Name `ca2026 site deploy`; expiration as you like (e.g. 1 year — note the date, the job
   fails with an auth error after it); **Resource owner**: `Kypaku`.
3. **Repository access** → **Only select repositories** → `Kypaku/kypaku.github.io` (only this one).
4. **Permissions** → **Repository permissions** → **Contents**: *Read and write*
   (Metadata: read-only is added by itself). Nothing else. **Generate token**, copy it.
5. Repo `Kypaku/cellular-automata-explorer` → **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret**: name `SITE_DEPLOY_TOKEN`, value — the token. **Add secret**.

After that, release with `powershell -ExecutionPolicy Bypass -File .\release.ps1 -SkipSite`:
it does the checks, a local `npm run build` (only as a check), the tag and both pushes, but does not
touch `../kypaku.github.io` (steps 4, 13, 14 are skipped; the site repo is not even needed locally).
Then in Actions → CI for the tag check that `Deploy site` ran (not the "skipped" notice) and open
the live page. Without `-SkipSite` `release.ps1` still publishes the site itself, as before; with the
secret set that means two publishers, and the local site push may be rejected — use `-SkipSite`.
To turn CD off, delete the secret. A token that leaks: revoke it in the same token list.

## DOI (Zenodo)

Zenodo archives every released version and gives it a DOI. Zenodo is **not** connected to GitHub:
its GitHub integration asks for write access to all public repositories of the account. Instead
`scripts/zenodo.mjs` uploads the tag's source archive (`git archive`) through the Zenodo API, with
a Zenodo token that can only manage this account's uploads. Metadata (title, authors, abstract,
license, keywords) comes from `CITATION.cff`, so check that file before the release (section 1).

1. Once: a Zenodo account (signed up by e-mail) and a personal access token
   (*Applications → Personal access tokens*, scopes `deposit:write` and `deposit:actions`)
   saved as `~/.ca2026/zenodo-token` or in the `ZENODO_TOKEN` environment variable.
2. After the tag is pushed and the GitHub Release is created:
   `npm run zenodo` makes a draft for the version in `CITATION.cff` and prints its link;
   check the draft, then `npm run zenodo -- --publish`. A published record cannot be deleted.
   `--dry-run` prints the metadata only, `--version x.y.z` takes another tag.
3. The first upload creates two DOIs: the version DOI and the concept DOI, which always points
   to the latest version. Put the concept DOI into `CITATION.cff` as `doi: 10.5281/zenodo.<id>`,
   add the DOI badge next to the citation line in `README.md`, and commit. Later runs see that
   DOI and add new versions under it, so this edit is needed only once.

The GitHub Release (`gh release create v<x.y.z> --verify-tag --latest --title "ca2026 v<x.y.z>"
--notes-file <notes>`, notes = the release's `CHANGELOG.md` section with hard-wrapped lines joined:
GitHub shows every newline of release notes as a line break) is made by agents only when the owner
has allowed this release; `gh` on the release machine is signed in with a fine-grained token limited
to this repository (*Contents: Read and write*), stored by `gh` in the system keyring.

## After the release

- Add a new `## Unreleased` section at the top of `CHANGELOG.md` for the next changes.
- Open the repository page (https://github.com/Kypaku/cellular-automata-explorer) and check what
  visitors see: *About* (description, website link, topics), the new tag, *Releases* — the latest
  release is the new version (a tag alone does not change it), the license is shown as *MIT license*,
  the README renders with its images, and the last CI run is green.
  The same data without a browser: `https://api.github.com/repos/Kypaku/cellular-automata-explorer`
  and its `/releases`, `/license`, `/topics`, `/actions/runs`.
