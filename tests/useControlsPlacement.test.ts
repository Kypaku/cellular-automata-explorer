import { readFileSync } from 'node:fs'
import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROOM_ABOVE_DIAGRAM, useControlsPlacement } from '../src/composables/useControlsPlacement'

function browser(roomy: boolean, stored: string | null = null) {
  const values = new Map<string, string>(stored === null ? [] : [['ca-controls-placement', stored]])
  const listeners = new Set<() => void>()
  const list = {
    matches: roomy,
    addEventListener: (_: string, f: () => void) => { listeners.add(f) },
    removeEventListener: (_: string, f: () => void) => { listeners.delete(f) },
  }
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v) } })
  vi.stubGlobal('window', { matchMedia: (query: string) => (query === ROOM_ABOVE_DIAGRAM ? list : { ...list, matches: false }) })
  const scope = effectScope()
  const api = scope.run(() => useControlsPlacement())!
  const resize = (matches: boolean) => {
    list.matches = matches
    listeners.forEach((f) => f())
  }
  return { api, resize, values, listeners, scope }
}

afterEach(() => vi.unstubAllGlobals())

describe('useControlsPlacement', () => {
  it('keeps the controls beside the diagram in a small window, whatever was chosen before', () => {
    const { api } = browser(false, 'main')
    expect(api.canMove.value).toBe(false)
    expect(api.controlsInSide.value).toBe(true)
    expect(api.activeSideTab.value).toBe('controls')
  })

  it('applies the stored choice in a large window', () => {
    const { api } = browser(true, 'main')
    expect(api.controlsInSide.value).toBe(false)
    expect(api.activeSideTab.value).toBe('tags')
  })

  it('follows the window size without losing the choice', () => {
    const { api, resize, values } = browser(true, 'main')
    resize(false)
    expect(api.controlsInSide.value).toBe(true)
    expect(api.activeSideTab.value).toBe('controls')
    expect(values.get('ca-controls-placement')).toBe('main')
    resize(true)
    expect(api.controlsInSide.value).toBe(false)
    expect(api.activeSideTab.value).toBe('tags')
  })

  it('moves the blocks with the button and stores it', () => {
    const { api, values } = browser(true)
    expect(api.activeSideTab.value).toBe('controls')
    api.toggleControlsPlacement()
    expect([api.controlsInSide.value, api.activeSideTab.value, values.get('ca-controls-placement')]).toEqual([false, 'tags', 'main'])
    api.activeSideTab.value = 'famous'
    api.toggleControlsPlacement()
    expect([api.controlsInSide.value, api.activeSideTab.value, values.get('ca-controls-placement')]).toEqual([true, 'controls', 'side'])
  })

  it('leaves the open tab alone when the size changes and the controls are in the side column anyway', () => {
    const { api, resize } = browser(true)
    api.activeSideTab.value = 'famous'
    resize(false)
    expect(api.activeSideTab.value).toBe('famous')
  })

  it('works without media queries and stops listening with its scope', () => {
    const { listeners, scope } = browser(true)
    expect(listeners.size).toBe(1)
    scope.stop()
    expect(listeners.size).toBe(0)
    vi.stubGlobal('window', {})
    expect(effectScope().run(() => useControlsPlacement())!.controlsInSide.value).toBe(true)
  })
})

it('page width and two-column layout switch at the same window width', () => {
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const twoColumns = read('../src/assets/cellular-automaton.css').match(/@media \(min-width: (\d+)px\) \{\n {2}\.ca-layout/)?.[1]
  const fullWidth = read('../src/App.vue').match(/@media \(min-width: (\d+)px\) \{\n {2}\.app-shell \{\n {4}max-width: none/)?.[1]
  expect(twoColumns).toBe('1000')
  expect(fullWidth).toBe(twoColumns)
})
