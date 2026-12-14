import { computed, ref, watch } from 'vue'
import { useMediaQuery } from './useMediaQuery'

export type SideTab = 'controls' | 'tags' | 'famous'

/* Where the rule + initial-conditions blocks live: 'side' = in the tabbed side
   column (default), 'main' = the original full-width spot above the diagram. */
type ControlsPlacement = 'side' | 'main'
const CONTROLS_PLACEMENT_KEY = 'ca-controls-placement'

/* The blocks above the diagram take about 900 px: in a smaller window they push it
   out of sight, so there they always stay in the side column. The choice is kept
   and works again in a window that is large enough. */
export const ROOM_ABOVE_DIAGRAM = '(min-width: 1400px) and (min-height: 1100px)'

function readPlacement(): ControlsPlacement {
  try {
    return localStorage.getItem(CONTROLS_PLACEMENT_KEY) === 'main' ? 'main' : 'side'
  } catch {
    return 'side'
  }
}

export function useControlsPlacement() {
  const canMove = useMediaQuery(ROOM_ABOVE_DIAGRAM)
  const placement = ref<ControlsPlacement>(readPlacement())
  const controlsInSide = computed(() => placement.value === 'side' || !canMove.value)
  const activeSideTab = ref<SideTab>(controlsInSide.value ? 'controls' : 'tags')

  // The controls tab exists only while the blocks are in the side column.
  watch(controlsInSide, (inSide) => {
    if (inSide) {
      activeSideTab.value = 'controls'
    } else if (activeSideTab.value === 'controls') {
      activeSideTab.value = 'tags'
    }
  }, { flush: 'sync' })

  function toggleControlsPlacement(): void {
    placement.value = placement.value === 'side' ? 'main' : 'side'
    try {
      localStorage.setItem(CONTROLS_PLACEMENT_KEY, placement.value)
    } catch {
      /* storage unavailable - placement just won't persist */
    }
  }

  return { canMove, controlsInSide, activeSideTab, toggleControlsPlacement }
}
