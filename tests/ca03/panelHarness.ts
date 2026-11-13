import { createRenderer, nextTick, type Component } from 'vue'

/** A small tree that stands in for the DOM: real Vue rendering, real events through handlers. */
export interface TestNode {
  type: string
  text: string
  parent: TestNode | null
  children: TestNode[]
  props: Record<string, unknown>
}

function node(type: string, text = ''): TestNode {
  return { type, text, parent: null, children: [], props: {} }
}

function detach(child: TestNode): void {
  const siblings = child.parent?.children
  if (siblings) siblings.splice(siblings.indexOf(child), 1)
  child.parent = null
}

function insert(child: TestNode, parent: TestNode, anchor?: TestNode | null): void {
  detach(child)
  const at = anchor ? parent.children.indexOf(anchor) : -1
  parent.children.splice(at < 0 ? parent.children.length : at, 0, child)
  child.parent = parent
}

const renderer = createRenderer<TestNode, TestNode>({
  patchProp(el, key, _prev, next) { el.props[key] = next },
  insert,
  remove: detach,
  createElement: (type) => node(type),
  createText: (text) => node('#text', text),
  createComment: () => node('#comment'),
  setText(el, text) { el.text = text },
  setElementText(el, text) {
    el.children = []
    el.text = text
  },
  parentNode: (el) => el.parent,
  nextSibling(el) {
    const siblings = el.parent?.children ?? []
    return siblings[siblings.indexOf(el) + 1] ?? null
  },
  insertStaticContent(content, parent, anchor) {
    const block = node('#static', content.replace(/<[^>]*>/g, ' '))
    insert(block, parent, anchor)
    return [block, block]
  },
})

export function mountPanel(component: Component, props: Record<string, unknown>) {
  const root = node('root')
  const app = renderer.createApp(component, props)
  app.mount(root)
  return { root, unmount: () => app.unmount() }
}

export function allNodes(root: TestNode): TestNode[] {
  return [root, ...root.children.flatMap(allNodes)]
}

export function textOf(root: TestNode): string {
  if (root.type === '#comment') return ''
  // The tree keeps each text in its own node; a space between them keeps words apart.
  return [root.text, ...root.children.map(textOf)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
}

export function hasClass(el: TestNode, name: string): boolean {
  const value = el.props.class
  return typeof value === 'string' && value.split(/\s+/).includes(name)
}

export const byClass = (root: TestNode, name: string) => allNodes(root).filter((el) => hasClass(el, name))
export const byType = (root: TestNode, type: string) => allNodes(root).filter((el) => el.type === type)

const fakeEvent = (extra: Record<string, unknown> = {}) => ({ preventDefault() {}, stopPropagation() {}, ...extra })

function handler(el: TestNode, name: string): (event: unknown) => unknown {
  const fn = el.props[name]
  if (typeof fn !== 'function') throw new Error(`no ${name} on <${el.type}> "${textOf(el)}"`)
  return fn as (event: unknown) => unknown
}

export function button(root: TestNode, label: string): TestNode {
  const found = byType(root, 'button').find((el) => textOf(el).includes(label))
  if (!found) throw new Error(`no button "${label}" in: ${textOf(root)}`)
  return found
}

export const hasButton = (root: TestNode, label: string) => byType(root, 'button').some((el) => textOf(el).includes(label))

export async function click(el: TestNode): Promise<void> {
  handler(el, 'onClick')(fakeEvent())
  await nextTick()
}

export async function clickButton(root: TestNode, label: string): Promise<void> {
  await click(button(root, label))
}

export function labelled(root: TestNode, label: string): TestNode {
  const found = allNodes(root).find((el) => el.props['aria-label'] === label)
  if (!found) throw new Error(`nothing labelled "${label}" in: ${textOf(root)}`)
  return found
}

export async function type(root: TestNode, label: string, value: string): Promise<void> {
  const el = labelled(root, label)
  handler(el, 'onInput')(fakeEvent({ target: { value } }))
  await nextTick()
}

export async function change(root: TestNode, label: string, value: string): Promise<void> {
  const el = labelled(root, label)
  handler(el, 'onChange')(fakeEvent({ target: { value } }))
  await nextTick()
}

export async function submit(root: TestNode): Promise<void> {
  const form = byType(root, 'form')[0]
  handler(form, 'onSubmit')(fakeEvent())
  await nextTick()
}

/** Opens a collapsed panel by its title button. */
export async function openPanel(root: TestNode): Promise<void> {
  await click(byClass(root, 'ca-panel-title--toggle')[0])
}

export async function waitFor(check: () => boolean, what = 'condition', timeoutMs = 5000): Promise<void> {
  const start = Date.now()
  for (;;) {
    await nextTick()
    if (check()) return
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

export async function waitForText(root: TestNode, text: string, timeoutMs = 5000): Promise<void> {
  try {
    await waitFor(() => textOf(root).includes(text), text, timeoutMs)
  } catch {
    throw new Error(`timed out waiting for "${text}" in: ${textOf(root)}`)
  }
}
