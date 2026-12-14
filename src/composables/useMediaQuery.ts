import { onScopeDispose, ref, type Ref } from 'vue'

/** Tracks a CSS media query; false where media queries are not available. */
export function useMediaQuery(query: string): Readonly<Ref<boolean>> {
  const list = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query) : null
  const matches = ref(list?.matches ?? false)
  if (list) {
    const update = () => {
      matches.value = list.matches
    }
    list.addEventListener('change', update)
    onScopeDispose(() => list.removeEventListener('change', update))
  }
  return matches
}
