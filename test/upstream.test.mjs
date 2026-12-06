// Checks against an installed DSH (DSH_NODE_MODULES=<dsh>/node_modules) that the
// upstream behavior this plugin relies on still holds. CI runs it against the
// pinned release and, weekly, against `latest` and `alpha`, so an upstream
// change shows up as a failing check before anyone upgrades.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const root = process.env.DSH_NODE_MODULES
const skip = root ? false : 'set DSH_NODE_MODULES to an installed DSH node_modules'
const read = rel => readFileSync(join(root, '@deepseek-ai', rel), 'utf8')

test('upstream draws plain text with a keyed renderer this plugin can shadow', { skip }, () => {
  assert.match(read('dsh-client-ui-conversation/src/client/apply.ts'),
    /slots\.register\(\{ name: 'conversation\.user\.text\.node', key: 'text', priority: 100 \}, PlainUserText\)/)
  const userText = read('dsh-client-ui-conversation/src/client/user-text/UserText.tsx')
  assert.match(userText, /const owner = \{ node, raw, interactive \}/)
  assert.match(userText, /entryKey: node\.id,/)
})

// This plugin hands every piece back to upstream's renderer, so upstream changes
// flow through. A change here still deserves a look: a renderer that starts
// using injected props would get none when this plugin calls it.
test('upstream plain-text renderer is the one this plugin was reviewed against', { skip }, () => {
  const source = read('dsh-client-ui-conversation/src/client/user-text/UserText.tsx')
  const body = source.match(/export function PlainUserText[\s\S]*?\n}\n/)?.[0]
  assert.ok(body, 'PlainUserText not found')
  assert.equal(createHash('sha256').update(body).digest('hex'),
    '11dd130e66850ebb1d274bf51240efda37c6b0f956abccce182d576f06e82d20',
    `PlainUserText changed; review it against client.js, then update this fingerprint:\n${body}`)
})

test('links never reach a credential that secret masking took', { skip }, () => {
  const token = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
  const cases = [
    'db https://alice:Sup3rS3cretPw@db.example.com/x',
    `cb https://example.com/cb?token=${token} end`,
    `path https://example.com/${token}/more`,
    'plain https://example.com/docs',
  ]
  const out = JSON.parse(execFileSync(process.execPath,
    ['--experimental-transform-types', '--no-warnings', new URL('./mask-check.mjs', import.meta.url).pathname, JSON.stringify(cases)],
    { encoding: 'utf8' }))
  assert.deepEqual(out.map(r => r.secrets.length > 0), [true, true, true, false], 'upstream stopped masking one of the cases')
  for (const r of out) {
    for (const href of r.links) for (const s of r.secrets) assert.ok(!href.includes(s), `${href} contains a masked value`)
  }
  assert.deepEqual(out.map(r => r.links), [
    [],
    [],
    ['https://example.com/'],
    ['https://example.com/docs'],
  ])
})
