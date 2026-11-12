import { ref, watch, type Ref } from 'vue'
import { CA_PIXEL_SIZE } from '../constants/ca'
import { applySeedStroke, clearedSeed, isInSeedDrawBand, pointerToColumn, rowToSeed, seedToRow } from '../utils/caSeedDraw'

export interface SeedDrawDeps {
  canvasRef: Ref<HTMLCanvasElement | null>
  /** The diagram on screen; its first row is what a stroke edits. */
  grid: Readonly<Ref<Uint8Array[]>>
  W: Ref<number>
  stateCount: Ref<number>
  /** State colours (index = state value). */
  palette: Readonly<Ref<string[]>>
  seedInputValue: Ref<string>
  /** Makes a seed string the custom initial row and redraws (useCellularAutomaton().applySeed). */
  applySeed: (seed: string) => void
}

/**
 * "Draw the initial row" mode for the diagram canvas: while it is on, a press
 * in the top strip of the canvas starts a stroke, dragging sets the cells
 * under the pointer to the chosen state, and releasing makes the row the
 * custom initial row (the evolution is recomputed once, on release). While
 * the mode is off the pointer handlers do nothing.
 */
export function useSeedDraw(deps: SeedDrawDeps) {
  const { canvasRef, grid, W, stateCount, palette, seedInputValue, applySeed } = deps

  const drawMode = ref(false)
  /** The state a stroke puts into the cells. */
  const drawState = ref(1)

  watch(
    stateCount,
    (count) => {
      if (drawState.value >= count) {
        drawState.value = count - 1
      }
    },
    { flush: 'sync' }
  )

  // The stroke in progress: its pointer, the row being edited and the last column touched.
  let pointerId: number | null = null
  let row: Uint8Array | null = null
  let lastCol = -1

  function toggleDrawMode(): void {
    drawMode.value = !drawMode.value
    if (!drawMode.value) {
      cancelStroke()
    }
  }

  function setDrawState(state: number): void {
    if (Number.isInteger(state) && state >= 0 && state < stateCount.value) {
      drawState.value = state
    }
  }

  /** Empties the initial row (every cell in the background state). */
  function clearSeed(): void {
    cancelStroke()
    applySeed(clearedSeed(W.value))
  }

  /** The row a stroke starts from: what is on screen, else the stored seed. */
  function startRow(): Uint8Array {
    const first = grid.value[0]
    return first && first.length === W.value ? first.slice() : seedToRow(seedInputValue.value, W.value, stateCount.value)
  }

  function paint(from: number, to: number): void {
    const ctx = canvasRef.value?.getContext('2d')
    if (!ctx) {
      return
    }
    const start = Math.min(from, to)
    ctx.fillStyle = palette.value[drawState.value] ?? palette.value[0]
    ctx.fillRect(start * CA_PIXEL_SIZE, 0, (Math.abs(to - from) + 1) * CA_PIXEL_SIZE, CA_PIXEL_SIZE)
  }

  function strokeTo(col: number): void {
    if (!row || col < 0) {
      return
    }
    const from = lastCol < 0 ? col : lastCol
    row = applySeedStroke(row, from, col, drawState.value, stateCount.value)
    paint(from, col)
    lastCol = col
  }

  function cancelStroke(): void {
    pointerId = null
    row = null
    lastCol = -1
  }

  function onPointerDown(event: PointerEvent): void {
    const canvas = canvasRef.value
    if (!drawMode.value || !canvas || pointerId !== null || event.button !== 0) {
      return
    }
    const box = canvas.getBoundingClientRect()
    if (!isInSeedDrawBand(event.clientX, event.clientY, box, Math.max(1, grid.value.length))) {
      return
    }
    event.preventDefault()
    pointerId = event.pointerId
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Without capture the stroke simply ends when the pointer leaves the canvas.
    }
    row = startRow()
    lastCol = -1
    strokeTo(pointerToColumn(event.clientX, box, W.value))
  }

  function onPointerMove(event: PointerEvent): void {
    const canvas = canvasRef.value
    if (!canvas || event.pointerId !== pointerId) {
      return
    }
    strokeTo(pointerToColumn(event.clientX, canvas.getBoundingClientRect(), W.value))
  }

  /** Ends the stroke and recomputes the diagram from the drawn row. */
  function onPointerUp(event: PointerEvent): void {
    if (event.pointerId !== pointerId) {
      return
    }
    const drawn = row
    cancelStroke()
    if (drawn) {
      applySeed(rowToSeed(drawn))
    }
  }

  return { drawMode, drawState, toggleDrawMode, setDrawState, clearSeed, onPointerDown, onPointerMove, onPointerUp }
}
