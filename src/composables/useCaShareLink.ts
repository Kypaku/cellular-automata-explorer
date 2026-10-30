import { computed, onBeforeUnmount, ref, watch, type Ref, type WatchStopHandle } from 'vue'
import { encodeShareLink, parseShareLink, type ShareLinkState } from '../utils/caShareLink'

/** How long the rule must stay unchanged before the address bar is updated. */
const HASH_WRITE_DELAY_MS = 300

export interface CaShareLinkDeps {
  /** The diagram-defining state of the explorer (useCellularAutomaton().shareState). */
  shareState: Readonly<Ref<ShareLinkState>>
  /** Applies a validated link state like a manual edit (useCellularAutomaton().applyShareState). */
  applyShareState: (state: ShareLinkState) => void
}

/**
 * Keeps the URL hash and the explorer in sync: a rule link in the address is
 * applied on start and on `hashchange` (back/forward, a pasted link), and
 * every rule change is written back with `history.replaceState` (debounced,
 * no new history entries, no reload). An invalid link is ignored with a
 * console warning and a short message for the UI.
 */
export function useCaShareLink(deps: CaShareLinkDeps) {
  const { shareState, applyShareState } = deps

  /** Hash body (without '#') describing the current diagram. */
  const hashBody = computed(() => encodeShareLink(shareState.value))
  /** Full link to the current diagram. */
  const shareUrl = computed(() => {
    if (typeof window === 'undefined') {
      return `#${hashBody.value}`
    }
    const { origin, pathname, search } = window.location
    return `${origin}${pathname}${search}#${hashBody.value}`
  })
  /** Why the link in the address bar was ignored ('' when there is nothing to report). */
  const linkWarning = ref('')

  let writeTimer: ReturnType<typeof setTimeout> | null = null
  let started = false
  let stopWatch: WatchStopHandle | null = null

  function applyHash(hash: string): void {
    const parsed = parseShareLink(hash)
    if (parsed.kind === 'none') {
      return
    }
    if (parsed.kind === 'invalid') {
      linkWarning.value = `The rule link in the address was ignored: ${parsed.error}.`
      console.warn(`[ca2026] ignored rule link "${hash}": ${parsed.error}`)
      return
    }
    linkWarning.value = ''
    if (encodeShareLink(parsed.state) === hashBody.value) {
      return
    }
    try {
      applyShareState(parsed.state)
    } catch (error) {
      linkWarning.value = 'The rule link in the address could not be applied.'
      console.warn('[ca2026] could not apply rule link', error)
    }
  }

  function writeHash(): void {
    writeTimer = null
    const next = `#${hashBody.value}`
    if (window.location.hash === next) {
      return
    }
    linkWarning.value = ''
    try {
      window.history.replaceState(window.history.state, '', next)
    } catch (error) {
      console.warn('[ca2026] could not update the address bar', error)
    }
  }

  function onHashChange(): void {
    applyHash(window.location.hash)
  }

  /**
   * Applies the link already in the address (if any) and starts syncing.
   * Call once, after the explorer has been initialized.
   */
  function start(): void {
    if (started || typeof window === 'undefined') {
      return
    }
    started = true
    // Watch from here on, so the start-up render does not count as a change:
    // a page opened without a link keeps a clean address until the rule is
    // edited, and an ignored link stays visible next to its warning.
    stopWatch = watch(hashBody, () => {
      if (writeTimer !== null) {
        clearTimeout(writeTimer)
      }
      writeTimer = setTimeout(writeHash, HASH_WRITE_DELAY_MS)
    })
    applyHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
  }

  onBeforeUnmount(() => {
    if (writeTimer !== null) {
      clearTimeout(writeTimer)
    }
    stopWatch?.()
    if (started) {
      window.removeEventListener('hashchange', onHashChange)
    }
  })

  return { hashBody, shareUrl, linkWarning, start }
}
