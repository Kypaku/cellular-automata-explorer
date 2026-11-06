import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// No DOM or added packages: check the actual theme declarations with pure
// sRGB contrast functions, including the warning's translucent background.
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const css = read('src/assets/cellular-automaton.css')
const app = read('src/App.vue')
const theme = read('src/style.css')
type RGB = [number, number, number]

function declaration(source: string, selector: string, property: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const block = source.match(new RegExp(`(?:^|\n)${escaped}\\s*\\{([^}]+)\\}`))?.[1]
  const value = block?.match(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+);`))?.[1]
  if (!value) throw new Error(`Missing ${selector} { ${property} }`)
  return value.trim()
}

function rgb(hex: string): RGB {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Expected opaque hex color: ${hex}`)
  return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16)) as RGB
}

function composite(rgba: string, background: RGB): RGB {
  const parts = rgba.match(/^rgba\(([^)]+)\)$/)?.[1].split(',').map(Number)
  if (!parts || parts.length !== 4) throw new Error(`Expected rgba color: ${rgba}`)
  return background.map((channel, i) => parts[i] * parts[3] + channel * (1 - parts[3])) as RGB
}

function luminance(color: RGB): number {
  const linear = color.map(channel => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722
}

function contrast(a: RGB, b: RGB): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

describe('cx030: text and keyboard focus contrast in both themes', () => {
  it('uses the sRGB reference endpoints and alpha compositing', () => {
    expect(contrast(rgb('#ffffff'), rgb('#000000'))).toBe(21)
    expect(contrast(rgb('#123456'), rgb('#123456'))).toBe(1)
    expect(composite('rgba(255, 0, 0, 0.5)', [0, 0, 0])).toEqual([127.5, 0, 0])
  })

  for (const mode of ['light', 'dark'] as const) {
    const scope = mode === 'light' ? '.ca-wrap' : 'html.dark .ca-wrap'
    const variable = (name: string) => declaration(css, scope, name)
    const resolve = (value: string): RGB => rgb(value.startsWith('var(') ? variable(value.slice(4, -1)) : value)

    it(`${mode}: storage warning text reaches 4.5:1 after alpha compositing`, () => {
      const background = composite(
        declaration(app, '.app-storage-warning', 'background'),
        rgb(declaration(theme, `html.${mode}`, 'background-color')),
      )
      const foreground = rgb(declaration(app, mode === 'dark' ? 'html.dark .app-storage-warning' : '.app-storage-warning', 'color'))
      expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5)
    })

    it(`${mode}: render warnings reach 4.5:1`, () => {
      const foreground = rgb(declaration(css, mode === 'dark' ? 'html.dark .ca-render-warn' : '.ca-render-warn', 'color'))
      expect(contrast(foreground, resolve(variable('--ca-panel')))).toBeGreaterThanOrEqual(4.5)
    })

    for (const selector of ['.ca-famous-class', '.ca-famous-meta']) {
      it(`${mode}: ${selector} reaches 4.5:1 on normal and selected cards`, () => {
        const foreground = resolve(declaration(css, selector, 'color'))
        for (const card of ['.ca-wrap .ca-famous-card', '.ca-wrap .ca-famous-card--active']) {
          expect(contrast(foreground, resolve(declaration(css, card, 'background')))).toBeGreaterThanOrEqual(4.5)
        }
      })
    }

    it(`${mode}: result focus outline reaches 3:1 against both adjacent surfaces`, () => {
      const focusRule = css.match(/\.ca-sub-result:focus-visible,[\s\S]*?\{([^}]+)\}/)?.[1] ?? ''
      const outline = focusRule.match(/outline:\s*2px solid ([^;]+);/)?.[1]
      expect(outline).toBeDefined()
      for (const surface of ['--ca-panel', '--ca-chip-bg']) {
        expect(contrast(resolve(outline!), resolve(variable(surface)))).toBeGreaterThanOrEqual(3)
      }
    })
  }
})

describe('cx030: panel titles and legend cells became buttons without changing their look', () => {
  it('the base button:focus ring stays off for a mouse click, on for the keyboard', () => {
    const baseRing = theme.match(/button:focus,\s*button:focus-visible\s*\{([^}]+)\}/)?.[1] ?? ''
    expect(baseRing).toMatch(/outline:/)
    for (const selector of ['.ca-wrap .ca-panel-title--toggle', '.ca-sq--clickable']) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const mouse = css.match(new RegExp(`${escaped}:focus:not\\(:focus-visible\\)[^{]*\\{([^}]+)\\}`))?.[1] ?? ''
      expect(mouse).toMatch(/outline:\s*none;/)
      expect(css).toMatch(new RegExp(`${escaped}:focus-visible[^{]*\\{[^}]*outline:\\s*2px solid`))
    }
  })

  it('a legend cell shows its new color at once, without the base button fade', () => {
    expect(declaration(theme, 'button', 'transition')).toContain('background-color')
    expect(declaration(css, '.ca-sq--clickable', 'transition')).toBe('none')
  })
})
