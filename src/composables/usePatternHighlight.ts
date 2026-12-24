import { ref, shallowRef, watch, type Ref } from 'vue'
import { CA_PIXEL_SIZE, HIGHLIGHT_COLORS } from '../constants/ca'
import { matchPatterns } from '../utils/caAnalysis'
import type { HighlightPattern } from '../types/ca'

export interface PatternHighlightDeps {
  canvasRef: Ref<HTMLCanvasElement | null>
  /** The diagram on screen; replaced after every redraw of the canvas. */
  grid: Readonly<Ref<Uint8Array[]>>
}

/**
 * Colours the chosen patterns on the main diagram. The canvas as drawn by the
 * simulator is kept aside while something is highlighted, so that changing or
 * removing the highlight never has to evolve the automaton again.
 */
export function usePatternHighlight(deps: PatternHighlightDeps) {
  const { canvasRef, grid } = deps

  const patterns = ref<HighlightPattern[]>([])
  /** Off: the diagram is shown plain, the chosen patterns stay in the list. */
  const visible = ref(true)
  /** Number of places of each pattern on the diagram, in list order. */
  const counts = shallowRef<number[]>([])

  let nextId = 1
  // The diagram without the highlight; null while the canvas itself is plain.
  let plain: HTMLCanvasElement | null = null

  /** Adds a pattern on top of the list (the upper one wins an overlap) in the first unused colour. */
  function addPattern(width: number, height: number, cells: number[]): void {
    const used = new Set(patterns.value.map((pattern) => pattern.color))
    const color =
      HIGHLIGHT_COLORS.find((candidate) => !used.has(candidate)) ??
      HIGHLIGHT_COLORS[patterns.value.length % HIGHLIGHT_COLORS.length]
    patterns.value.unshift({ id: nextId++, width, height, cells: [...cells], color })
  }

  function removePattern(id: number): void {
    patterns.value = patterns.value.filter((pattern) => pattern.id !== id)
  }

  function clearPatterns(): void {
    patterns.value = []
  }

  function restorePlain(ctx: CanvasRenderingContext2D): void {
    if (plain) {
      ctx.drawImage(plain, 0, 0)
    }
  }

  function redraw(): void {
    const { owner, counts: found } = matchPatterns(grid.value, patterns.value)
    counts.value = found
    const canvas = canvasRef.value
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) {
      return
    }
    restorePlain(ctx)
    if (!visible.value || !found.some((count) => count > 0)) {
      plain = null
      return
    }
    if (!plain) {
      plain = document.createElement('canvas')
      plain.width = canvas.width
      plain.height = canvas.height
      plain.getContext('2d')?.drawImage(canvas, 0, 0)
    }
    // Multiplying keeps the cells readable: the light background takes the colour, the states its darker shades.
    ctx.globalCompositeOperation = 'multiply'
    const width = grid.value[0].length
    for (let y = 0; y < grid.value.length; y++) {
      let x = 0
      while (x < width) {
        const start = x
        const index = owner[y * width + x]
        while (x < width && owner[y * width + x] === index) {
          x++
        }
        if (index > 0) {
          ctx.fillStyle = patterns.value[index - 1].color
          ctx.fillRect(start * CA_PIXEL_SIZE, y * CA_PIXEL_SIZE, (x - start) * CA_PIXEL_SIZE, CA_PIXEL_SIZE)
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // A new grid means the simulator has just repainted the whole canvas. Sync, so
  // that the plain picture is never seen between the two.
  watch(
    grid,
    () => {
      plain = null
      if (patterns.value.length > 0) {
        redraw()
      }
    },
    { flush: 'sync' }
  )
  watch([patterns, visible], redraw, { deep: true })

  return { patterns, visible, counts, addPattern, removePattern, clearPatterns }
}
