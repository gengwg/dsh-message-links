import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadClient } from './harness.mjs'

const { linkRanges } = loadClient().exports
const hrefs = text => linkRanges(text).map(r => text.slice(r.start, r.end))

test('finds an http(s) address inside a sentence', () => {
  assert.deepEqual(hrefs('see https://example.com/a?b=1&c=2#d now'), ['https://example.com/a?b=1&c=2#d'])
  assert.deepEqual(hrefs('local http://localhost:3000/x'), ['http://localhost:3000/x'])
})

test('finds several addresses', () => {
  assert.deepEqual(hrefs('https://a.example and https://b.example/x'), ['https://a.example', 'https://b.example/x'])
})

test('reports offsets into the original text', () => {
  assert.deepEqual(linkRanges('go https://x.example.'), [{ start: 3, end: 20, href: 'https://x.example' }])
})

test('leaves sentence punctuation outside the address', () => {
  assert.deepEqual(hrefs('Open https://example.com/page.'), ['https://example.com/page'])
  assert.deepEqual(hrefs('https://example.com/a, then https://example.com/b!'), ['https://example.com/a', 'https://example.com/b'])
  assert.deepEqual(hrefs('"https://example.com/q"'), ['https://example.com/q'])
})

test('keeps balanced parentheses and drops an unbalanced closing one', () => {
  assert.deepEqual(hrefs('(see https://en.wikipedia.org/wiki/Mercury_(planet))'), ['https://en.wikipedia.org/wiki/Mercury_(planet)'])
  assert.deepEqual(hrefs('[docs](https://example.com/docs)'), ['https://example.com/docs'])
})

test('stops at angle brackets and full-width punctuation', () => {
  assert.deepEqual(hrefs('<https://example.com/x>'), ['https://example.com/x'])
  assert.deepEqual(hrefs('链接：https://example.com/中文路径，谢谢。'), ['https://example.com/中文路径'])
  assert.deepEqual(hrefs('（https://example.com/a）'), ['https://example.com/a'])
})

test('links only http and https', () => {
  assert.deepEqual(hrefs('javascript:alert(1) file:///etc/passwd ftp://x.example data:text/html,hi'), [])
})

test('ignores a scheme with no host', () => {
  assert.deepEqual(hrefs('type https:// then the host'), [])
  assert.deepEqual(hrefs('https://.'), [])
})

test('ignores an address glued to a word', () => {
  assert.deepEqual(hrefs('xhttps://example.com'), [])
})

// Secret masking splits `https://alice:<password>@host` into text, secret, text;
// the first run alone would otherwise link to the wrong host.
test('skips an address cut off by the end of its run', () => {
  assert.deepEqual(hrefs('db https://alice:'), [])
  assert.deepEqual(hrefs('cb https://example.com/cb?token='), [])
  assert.deepEqual(hrefs('https://example.com/a?b=1&'), [])
})

test('skips an address cut at a character its query or path uses', () => {
  assert.deepEqual(hrefs('https://x.example/issues?filter[status]=open&page=2'), [])
  assert.deepEqual(hrefs('https://x.example/issues?ids[]=1&ids[]=2'), [])
  assert.deepEqual(hrefs('https://x.example/app/[slug]/page.tsx'), [])
  assert.deepEqual(hrefs('https://x.example/api/{id}/items'), [])
  assert.deepEqual(hrefs('https://x.example/search?q=a|b'), [])
  assert.deepEqual(hrefs('https://x.example/search?name=\'x\' or https://x.example/search?name="x"'), [])
})

test('still links an address wrapped in or followed by those characters', () => {
  assert.deepEqual(hrefs("'https://x.example/?a=1', '[https://x.example/?a=2]' {https://x.example/?a=3}"),
    ['https://x.example/?a=1', 'https://x.example/?a=2', 'https://x.example/?a=3'])
  assert.deepEqual(hrefs('"https://x.example/?a=1"'), ['https://x.example/?a=1'])
  assert.deepEqual(hrefs('| https://x.example/?a=1 |https://x.example/?a=2|'), ['https://x.example/?a=1', 'https://x.example/?a=2'])
  assert.deepEqual(hrefs("https://x.example/repo's README"), ['https://x.example/repo'])
})

test('still links an address that ends its run normally', () => {
  assert.deepEqual(hrefs('see https://example.com/'), ['https://example.com/'])
  assert.deepEqual(hrefs('see https://example.com/page.'), ['https://example.com/page'])
  assert.deepEqual(hrefs('https://alice: then https://example.com'), ['https://alice', 'https://example.com'])
})

test('links an address glued to CJK text', () => {
  assert.deepEqual(hrefs('请看https://example.com/a 谢谢'), ['https://example.com/a'])
  assert.deepEqual(hrefs('リンクhttps://example.com'), ['https://example.com'])
})

test('links an address before a final question mark or hash', () => {
  assert.deepEqual(hrefs('Is it https://example.com?'), ['https://example.com'])
  assert.deepEqual(hrefs('see https://example.com/x#'), ['https://example.com/x#'])
})

test('links a bracketed IPv6 host', () => {
  assert.deepEqual(hrefs('local http://[::1]:8080/x ok'), ['http://[::1]:8080/x'])
})

test('trims a long run of closing parentheses in linear time', () => {
  const text = 'https://a.example/' + ')'.repeat(200_000)
  const started = performance.now()
  assert.deepEqual(hrefs(text), ['https://a.example/'])
  assert.ok(performance.now() - started < 1000)
})

test('accepts an upper-case scheme', () => {
  assert.deepEqual(hrefs('HTTPS://EXAMPLE.COM/A'), ['HTTPS://EXAMPLE.COM/A'])
})
