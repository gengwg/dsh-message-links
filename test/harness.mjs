// Loads client.js the way DSH's module system does: the bundle calls
// window.__ModuleLoader__.load({ id, factory }) and the factory receives a
// require() over the platform's seeded modules. React is replaced by a tiny
// element recorder so tests can read the rendered tree.
import { readFileSync } from 'node:fs'

export const Fragment = Symbol('Fragment')
export function UserTextRun(props) { return { type: 'UserTextRun', props } }

const react = {
  Fragment,
  createElement(type, props, ...children) {
    return { type, props: { ...props, ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) } }
  },
}
const seeds = {
  react,
  '@deepseek-ai/dsh-client-ui-primitives': { UserTextRun },
}

export function loadClient() {
  let registration
  const window = { __ModuleLoader__: { load(r) { registration = r } } }
  new Function('window', readFileSync(new URL('../client.js', import.meta.url), 'utf8'))(window)
  const exports = registration.factory((name) => {
    if (!(name in seeds)) throw new Error(`unexpected require("${name}")`)
    return seeds[name]
  })
  return { id: registration.id, exports }
}

/** A client context recording what apply() registers, with upstream's own text entry present. */
export function fakeContext() {
  const upstream = { options: { name: 'conversation.user.text.node', key: 'text', priority: 100 }, component: function PlainUserText() {} }
  const entries = [upstream]
  const styles = []
  const disposers = []
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    slots: {
      inject(_name, fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
      register(options, component) {
        const entry = { options, component }
        entries.push(entry)
        return () => entries.splice(entries.indexOf(entry), 1)
      },
      entries(name) { return entries.filter(e => e.options.name === name) },
    },
  }
  const document = {
    createElement() { return { textContent: '', remove() { styles.splice(styles.indexOf(this), 1) } } },
    head: { appendChild(el) { styles.push(el) } },
  }
  return { ctx, upstream, entries, styles, document, dispose() { while (disposers.length) disposers.pop()() } }
}
