# dsh-message-links

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) plugin that
makes http(s) addresses in the messages you send clickable. Links open in a new
browser tab. A desktop shell decides what it lets through:
[DSH for Linux](https://github.com/gengwg/dsh-linux), for example, opens
`http://` and `https://` links in your browser and refuses other schemes.

It keeps upstream's secret masking intact: a link never contains a masked value.
When a password or token sits inside an address (`https://user:password@host`,
`?token=...`), only the part before it can become a link, and not when that part
ends in `:`, `=`, `&` or `@`, since it would point somewhere else.

## Install

Not published to npm; install from a clone. In the app, open **Plugins**, choose
**Add plugin** and pick the cloned directory. With the CLI (needs
[pnpm](https://pnpm.io)):

```sh
git clone https://github.com/gengwg/dsh-message-links
dsh plugin --profile web add "$PWD/dsh-message-links"
```

Reload the page or restart dsh to load it. To remove it:
`dsh plugin --profile web remove dsh-message-links`.

## What gets linked

- `http://` and `https://` addresses with a host. Other schemes stay text.
- Trailing sentence punctuation and an unmatched `)` stay outside the link,
  so `(see https://example.com/a_(b)).` links `https://example.com/a_(b)`.
- Angle brackets, quotes and CJK punctuation end an address.
- An address with brackets, or with a quote or `|` in its query, such as
  `?filter[status]=open`, stays text: linking the part before would open
  another page.
- Only in sent messages, not in queued-message previews.

## How it works

Upstream draws a sent message as a list of pieces: plain-text runs, masked
secrets, file and session references. This plugin replaces the renderer for
plain-text runs, using upstream's documented shadowing (a lower slot priority),
and wraps addresses in links. Every piece is still drawn by upstream's own text
component, looked up at render time, so upstream changes to how text looks keep
showing. If that component cannot be found, it falls back to upstream's
`UserTextRun`; if the plugin throws, DSH drops it and upstream's renderer takes
over.

It does not add a UserText rule, which is the usual way to recognize text. A
rule's match starts at the address, so it would swallow a credential inside the
address and draw it unmasked.

## Compatibility and upgrades

DSH `>=0.2.2-rc.5 <0.4.0`. CI checks three things against the pinned release and
against the current `latest` and `alpha`, weekly as well as on every push:

- upstream still draws plain text through the keyed renderer this plugin shadows,
  and that renderer matches the version this plugin was reviewed against;
- upstream's real secret rule plus this plugin never link or reveal a masked value;
- a real `dsh` web server discovers the plugin and serves its browser half.

The discovery check accepts an `alpha` newer than that range, so a red `alpha`
run means something broke, not only that the range needs widening.

## Development

`client.js` is hand-written in the module form DSH loads; there is no build step.

```sh
npm test                                     # unit tests
DSH_NODE_MODULES=<dsh>/node_modules \
DSH_BIN=<dsh>/lib/bin.js npm test            # plus the upstream checks
```

## See also

- [dsh-session-nav](https://github.com/gengwg/dsh-session-nav): keys for moving between sessions and workspaces.
- [DSH for Linux](https://github.com/gengwg/dsh-linux): an unofficial Linux desktop client for DeepSeek Harness.

## License

First-party code and documentation are available under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE), a source-available license. Third-party components retain their own licenses. Earlier versions released under MIT remain under MIT.
