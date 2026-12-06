import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadClient, fakeContext, Fragment, UserTextRun } from './harness.mjs'

function applied() {
  const { exports } = loadClient()
  const f = fakeContext()
  globalThis.document = f.document
  exports.apply(f.ctx)
  const ours = f.entries.find(e => e.component !== f.upstream.component)
  return { exports, f, Link: ours.component, ours }
}
const textNode = (text, start = 0, extra = {}) => ({ id: 'text', start, end: start + text.length, data: { text, ...extra } })

test('declares the services it uses and a module name', () => {
  const { id, exports } = loadClient()
  assert.equal(id, 'dsh-message-links')
  assert.equal(exports.name, 'dsh-message-links')
  assert.deepEqual([...exports.inject].sort(), ['slots'])
})

test('shadows the plain-text renderer from below upstream priority', () => {
  const { ours, f } = applied()
  assert.equal(ours.options.name, 'conversation.user.text.node')
  assert.equal(ours.options.key, 'text')
  assert.ok(ours.options.priority < f.upstream.options.priority, 'lowest priority renders')
})

test('hands text without an address to upstream unchanged', () => {
  const { Link, f } = applied()
  const props = { node: textNode('no links here'), raw: 'no links here', interactive: true }
  const out = Link(props)
  assert.equal(out.type, f.upstream.component)
  assert.equal(out.props.node, props.node)
})

test('hands non-interactive text to upstream unchanged', () => {
  const { Link, f } = applied()
  const out = Link({ node: textNode('https://example.com'), raw: 'https://example.com', interactive: false })
  assert.equal(out.type, f.upstream.component)
})

test('hands display replacements to upstream unchanged', () => {
  const { Link, f } = applied()
  const node = textNode('https://example.com', 0, { display: ' ' })
  assert.equal(Link({ node, raw: node.data.text, interactive: true }).type, f.upstream.component)
})

test('wraps each address in a link and draws every piece through upstream', () => {
  const { Link, f } = applied()
  const text = 'see https://example.com/x now'
  const out = Link({ node: textNode(text, 10), raw: text, interactive: true })
  assert.equal(out.type, Fragment)
  const [before, link, after] = out.props.children
  assert.equal(before.type, f.upstream.component)
  assert.deepEqual(before.props.node, textNode('see ', 10))
  assert.equal(link.type, 'a')
  assert.equal(link.props.href, 'https://example.com/x')
  assert.equal(link.props.target, '_blank')
  assert.equal(link.props.rel, 'noopener noreferrer')
  assert.equal(link.props.children.type, f.upstream.component)
  assert.deepEqual(link.props.children.props.node, textNode('https://example.com/x', 14))
  assert.deepEqual(after.props.node, textNode(' now', 35))
})

test('delegates to upstream even when another plugin also shadows plain text', () => {
  const { Link, f, ours } = applied()
  const other = { options: { name: 'conversation.user.text.node', key: 'text', priority: 10 }, component: function Other() {} }
  f.entries.unshift(other)
  assert.equal(Link({ node: textNode('plain'), raw: 'plain', interactive: true }).type, f.upstream.component)
  // A second copy of this plugin is skipped too.
  f.entries.push({ options: { ...ours.options, priority: 200 }, component: Object.assign(function Copy() {}, { [Symbol.for('dsh-message-links')]: true }) })
  assert.equal(Link({ node: textNode('plain'), raw: 'plain', interactive: true }).type, f.upstream.component)
})

test('falls back to UserTextRun when upstream has no text renderer', () => {
  const { Link, f } = applied()
  f.entries.splice(f.entries.indexOf(f.upstream), 1)
  const out = Link({ node: textNode('plain'), raw: 'plain', interactive: true })
  assert.equal(out.type, UserTextRun)
  assert.equal(out.props.text, 'plain')
})

test('adds its stylesheet once and removes it on dispose', () => {
  const { f } = applied()
  assert.equal(f.styles.length, 1)
  assert.match(f.styles[0].textContent, /--dsw-alias-link/)
  f.dispose()
  assert.equal(f.styles.length, 0)
  assert.equal(f.entries.length, 1)
})
