import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const temp = mkdtempSync(join(tmpdir(), 'wa-'))
process.env.HOME = temp
const { listen, dispatch } = await import('./control.mjs')
const { root } = await import('./group.mjs')
assert(root.startsWith(temp + '/'))
mkdirSync(root, { recursive: true })
const service = listen(async (name, args) => [name, args], true)
const deadline = setTimeout(() => {
  throw Error('timeout')
}, 8000)
try {
  for (const kind of ['mcp', 'channel']) {
    const p = spawn(process.execPath, ['cli.mjs', kind])
    const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
    const send = (m) =>
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
    const next = async () => JSON.parse((await lines.next()).value)
    send({
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18' },
    })
    const init = (await next()).result
    const connected = kind === 'channel' ? once(service, 'connection') : null
    send({ method: 'notifications/initialized' })
    send({ id: 2, method: 'tools/list' })
    assert.equal((await next()).result.tools.length, kind === 'channel' ? 1 : 5)
    send({
      id: 3,
      method: 'tools/call',
      params: { name: 'watch', arguments: { rule: { mode: 'mention' } } },
    })
    const r = await next()
    if (kind === 'channel') {
      assert(r.error)
      assert(init.capabilities.experimental['claude/channel'])
      await connected
      const timer = setInterval(() => dispatch('demo'), 30)
      const event = await next()
      clearInterval(timer)
      assert.equal(event.method, 'notifications/claude/channel')
      assert.equal(event.params.content, 'demo')
    } else
      assert.deepEqual(JSON.parse(r.result.content[0].text), [
        'watch',
        { rule: { mode: 'mention' } },
      ])
    p.stdin.end()
    await once(p, 'exit')
  }
  console.log('MCP, socket, channel push and tool separation: OK')
} finally {
  clearTimeout(deadline)
  service.close()
  rmSync(temp, { recursive: true, force: true })
}
