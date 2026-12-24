/**
 * dsh-message-links, browser half: http(s) addresses in the messages you send
 * become links that open in a new tab (the desktop app opens them in your
 * browser).
 *
 * It shadows upstream's renderer for plain-text runs of a sent message instead
 * of adding a UserText rule. A rule's match would start at the address and
 * swallow any credential inside it (`https://user:password@host`,
 * `?token=...`), drawing it unmasked; plain-text runs never contain the ranges
 * secret masking took, so links cannot reveal them. Every piece is still drawn
 * by upstream's own text component, looked up at render time, so upstream
 * changes to how text is drawn keep showing.
 *
 * Hand-written in the module-loader form DSH client bundles use; there is no
 * build step.
 */
window.__ModuleLoader__.load({
  id: 'dsh-message-links',
  factory(require) {
    const { createElement: h, Fragment } = require('react')
    const { UserTextRun } = require('@deepseek-ai/dsh-client-ui-primitives')

    const SLOT = 'conversation.user.text.node'
    const CLASS = 'dsh-message-links'
    // Upstream registers its plain-text renderer at 100; the lowest priority renders.
    const PRIORITY = 50
    const TAG = Symbol.for('dsh-message-links')

    // A scheme not glued to an ASCII word (CJK text often has no space before
    // an address), an optional bracketed IPv6 host, then everything up to
    // whitespace, a quote, an angle or square bracket, or CJK punctuation.
    const STOP = '\\s<>"\'`[\\]{}|\\\\^，。、；：！？（）【】《》「」『』'
    const ADDRESS = new RegExp(`(?<![A-Za-z0-9_@])https?:\\/\\/(?:\\[[0-9A-Fa-f:.]+\\])?[^${STOP}]*`, 'giu')
    const TRAILING = new Set(['.', ',', ';', ':', '!', '?', '…', '*', '_', '~'])
    // An address running into the end of its run with one of these is cut off,
    // and linking the part before would send you somewhere else: after `:` the
    // next node is the password of `user:password@host`, after `=` or `&` a
    // masked query value.
    const CONTINUES = new Set([':', '=', '&', '@'])
    // So is one stopped by a character it goes on past: `?filter[status]=open`,
    // `/api/{id}`, or, in a query only, `q=a|b` and `q='a'` (elsewhere a quote
    // is a closing one, or `example.com's`).
    const CUT = /[[{]\S/y
    const CUT_IN_QUERY = /[|'"][\p{L}\p{N}]/uy

    /** Length of an address once trailing punctuation and an unbalanced ")" are dropped. */
    function trimmedLength(value) {
      let open = 0
      let close = 0
      for (const c of value) {
        if (c === '(') open += 1
        else if (c === ')') close += 1
      }
      let end = value.length
      while (end > 0) {
        const last = value[end - 1]
        if (TRAILING.has(last)) { end -= 1; continue }
        if (last === ')' && close > open) { end -= 1; close -= 1; continue }
        break
      }
      return end
    }

    /** Whether the address ending at `end` is only the first part of a longer one. */
    function isCutOff(address, text, end) {
      if (end === text.length) return CONTINUES.has(address.at(-1))
      CUT.lastIndex = CUT_IN_QUERY.lastIndex = end
      return CUT.test(text) || (address.includes('?') && CUT_IN_QUERY.test(text))
    }

    /**
     * Find http(s) addresses in a text.
     * @param {string} text
     * @returns {{start: number, end: number, href: string}[]} UTF-16 ranges into `text`.
     */
    function linkRanges(text) {
      const ranges = []
      for (const match of text.matchAll(ADDRESS)) {
        if (isCutOff(match[0], text, match.index + match[0].length)) continue
        const href = match[0].slice(0, trimmedLength(match[0]))
        let url
        try { url = new URL(href) } catch { continue }
        if (url.hostname === '' || url.hostname === '.') continue
        ranges.push({ start: match.index, end: match.index + href.length, href })
      }
      return ranges
    }

    const STYLE = `.${CLASS}{color:var(--dsw-alias-link);font-weight:500;text-decoration:none}`
      + `.${CLASS}:hover,.${CLASS}:focus-visible{outline:none;text-decoration:underline dotted var(--dsw-alias-link);text-underline-offset:3px}`

    function apply(ctx) {
      ctx.effect(() => {
        const style = document.createElement('style')
        style.textContent = STYLE
        document.head.appendChild(style)
        return () => style.remove()
      }, 'message-links: style')

      // Upstream's own renderer is the highest-priority `text` entry; another
      // plugin shadowing it, or a second copy of this one, sits lower or is tagged.
      function upstreamText() {
        let best
        for (const e of ctx.slots.entries(SLOT)) {
          if (e.options.key !== 'text' || e.component?.[TAG]) continue
          if (best === undefined || (e.options.priority ?? 0) > (best.options.priority ?? 0)) best = e
        }
        return best?.component
      }

      function MessageLinks(props) {
        const Plain = upstreamText()
        const draw = (node, key) => Plain
          ? h(Plain, { ...props, key, node, raw: node.data.text })
          : h(UserTextRun, { key, text: node.data.display ?? node.data.text })
        const { node } = props
        if (!props.interactive || node.data.display !== undefined) return draw(node)
        const text = node.data.text
        const ranges = linkRanges(text)
        if (ranges.length === 0) return draw(node)

        const piece = (start, end) => ({ id: 'text', start: node.start + start, end: node.start + end, data: { text: text.slice(start, end) } })
        const children = []
        let at = 0
        for (const r of ranges) {
          if (r.start > at) children.push(draw(piece(at, r.start), at))
          children.push(h('a', { key: r.start, className: CLASS, href: r.href, target: '_blank', rel: 'noopener noreferrer' }, draw(piece(r.start, r.end))))
          at = r.end
        }
        if (at < text.length) children.push(draw(piece(at, text.length), at))
        return h(Fragment, null, ...children)
      }

      MessageLinks[TAG] = true
      ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, key: 'text', priority: PRIORITY }, MessageLinks))
    }

    return { name: 'dsh-message-links', inject: ['slots'], apply, linkRanges }
  },
})
