// Tree search (useAgentTreeSearch) driven headless: requestAnimationFrame is
// replaced by a queue that the test drains, so a whole run finishes synchronously.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAgentTreeSearch } from '../src/composables/useAgentTreeSearch'

function drainFrames(queue: FrameRequestCallback[]): void {
  for (let guard = 0; queue.length && guard < 10000; guard++) {
    ;(queue.shift() as FrameRequestCallback)(0)
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('agent tree search', () => {
  it('lists every best rule once, even after the height was raised and children re-measured', () => {
    const queue: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const tree = useAgentTreeSearch()
    tree.start({
      stateCount: 2,
      mode: 'local',
      neighborhood: 3,
      depth: 1,
      width: 31,
      init: 'random',
      height: 20,
      maxHeight: 400,
      heightGrowth: 2,
      // 0% → every child set triggers a height raise, so every child is re-measured.
      survivorPercent: 0,
      memorySize: 4,
      sequenceLength: 3,
      health: 3,
      stagnantRepeats: 3,
      branching: 4,
      mutationRate: 0.2,
      frozenPenalty: 0.5,
      maxDepth: 4,
      maxRules: 60,
      restart: true,
      maxRoots: 5,
    })
    drainFrames(queue)
    expect(tree.running.value).toBe(false)
    expect(tree.calibrations.value).toBeGreaterThan(0)
    const genomes = tree.rows.map((row) => row.genome)
    expect(genomes.length).toBeGreaterThan(0)
    expect(new Set(genomes).size).toBe(genomes.length)
  })
})
