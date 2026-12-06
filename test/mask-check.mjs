// Run upstream's real secret rule through upstream's real UserText evaluator,
// then this plugin's link finder over every plain-text run, and print the
// result as JSON. Spawned by upstream.test.mjs with --experimental-transform-types:
// the upstream sources are TypeScript, and Node will not transform files under
// node_modules, so they are copied to a temporary directory first.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadClient } from './harness.mjs'

const upstream = join(process.env.DSH_NODE_MODULES, '@deepseek-ai')
const dir = mkdtempSync(join(tmpdir(), 'message-links-'))
try {
  cpSync(join(upstream, 'dsh-client-ui-conversation/src'), join(dir, 'conversation'), { recursive: true })
  cpSync(join(upstream, 'dsh-client-ui-secret-mask/src'), join(dir, 'secret-mask'), { recursive: true })
  const { UserTextDocument } = await import(join(dir, 'conversation/client/conversation/user-text-document.ts'))
  const { createSecretRule } = await import(join(dir, 'secret-mask/client/secret-rule.ts'))
  const { linkRanges } = loadClient().exports

  const results = JSON.parse(process.argv[2]).map((text) => {
    const nodes = new UserTextDocument().evaluate({ text, facts: {} }, [createSecretRule()])
    return {
      text,
      secrets: nodes.filter(n => n.id === 'secret').map(n => text.slice(n.start, n.end)),
      links: nodes.filter(n => n.id === 'text').flatMap(n => linkRanges(n.data.text).map(r => r.href)),
    }
  })
  process.stdout.write(JSON.stringify(results))
} finally {
  rmSync(dir, { recursive: true, force: true })
}
