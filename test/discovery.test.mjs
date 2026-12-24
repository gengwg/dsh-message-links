// Boots a real `dsh` web server in a throwaway HOME with this checkout added as
// a plugin, and checks that DSH discovers the browser half and serves it.
// Needs DSH_BIN (the dsh CLI's lib/bin.js) and pnpm on PATH; skipped otherwise.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const bin = process.env.DSH_BIN
const repo = new URL('..', import.meta.url).pathname

test('dsh serves the browser half of the added plugin', { skip: bin ? false : 'set DSH_BIN', timeout: 240_000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), 'message-links-home-'))
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_DATA_HOME: join(home, '.local/share') }
  const dsh = args => execFileSync(process.execPath, [bin, ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 })
  let server
  try {
    dsh(['links-ci', '--from-default-profile', 'web', '--help'])
    // DSH refuses a plugin whose `engines.dsh` excludes it. On an alpha that is
    // expected and says nothing about whether the plugin works, so accept it
    // there; on a release it is what users would hit, so let it fail.
    const dshVersion = JSON.parse(readFileSync(join(dirname(bin), '../package.json'), 'utf8')).version
    if (dshVersion.includes('-alpha.')) {
      const { name, version } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'))
      dsh(['plugin', '--profile', 'links-ci', 'allow-version', `${name}@${version}`, '--dsh-version', dshVersion, '--accept-risk'])
    }
    dsh(['plugin', '--profile', 'links-ci', 'add', repo])
    server = spawn(process.execPath, [bin, 'links-ci', '--no-open', '--host', '127.0.0.1', '--port', '0'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
    const url = await new Promise((resolve, reject) => {
      let out = ''
      const onData = (d) => { out += d; const m = out.match(/http:\/\/127\.0\.0\.1:\d+\/\S*/); if (m) resolve(m[0]) }
      server.stdout.on('data', onData)
      server.stderr.on('data', onData)
      server.once('exit', code => reject(new Error(`dsh exited ${code}: ${out.slice(-2000)}`)))
    })

    // The tokenized address trades the token for a session cookie, then redirects.
    const first = await fetch(url, { redirect: 'manual' })
    const cookie = first.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
    const origin = new URL(url).origin
    const page = await (await fetch(new URL(first.headers.get('location') ?? '/', origin), { headers: { cookie } })).text()
    const row = page.match(/"id":"dsh-message-links","url":"([^"]+)"/)
    assert.ok(row, 'the boot manifest has no dsh-message-links row')

    const bundle = await fetch(new URL(row[1], `${origin}/`), { headers: { cookie } })
    assert.equal(bundle.status, 200)
    assert.match(await bundle.text(), /id: 'dsh-message-links'/)
  } finally {
    server?.kill()
    rmSync(home, { recursive: true, force: true })
  }
})
