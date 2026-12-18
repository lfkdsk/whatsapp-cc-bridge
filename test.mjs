import assert from 'node:assert/strict'
import { fresh, router } from './group.mjs'
const group = '12345@g.us',
  state = fresh(group)
const received = [],
  sent = []
const { onMessage: on } = router({
  state,
  save: () => {},
  ask: async (q, s) => {
    received.push([JSON.parse(q.split('群消息：').pop()), s.id, s.started])
    await new Promise((r) => setTimeout(r, 20))
    s.started = true
    return 'OK'
  },
  send: async (room, text) => sent.push([room, text]),
})
const msg = { group, id: 'abc', text: '/cc 你好', at: state.since }
on({ ...msg, group: '12345@s.whatsapp.net' })
on({ ...msg, group: '56789@g.us' })
on({ ...msg, id: 'other', text: '普通聊天' })
on({ ...msg, at: state.since - 500 })
on({ ...msg, text: '/cc bind 000' })
on({ ...msg, fromMe: true })
on(msg)
await on({ ...msg, id: 'def', text: '/cc 还记得吗', fromMe: false })
assert.deepEqual(received, [
  ['你好', state.session.id, false],
  ['还记得吗', state.session.id, true],
])
assert.deepEqual(sent, [
  [group, 'WA Bridge · OK'],
  [group, 'WA Bridge · OK'],
])
console.log(
  'self and peer, shared context, serial order, dedup, group isolation, prefix, old messages: OK',
)
const { rule } = await import('./group.mjs')
const replies = []
const rt = router({
  state: fresh(group),
  save: () => {},
  ask: async () => 'yes',
  send: async (...args) => replies.push(args),
})
rt.apply(rule({ mode: 'mention' }))
await rt.onMessage({ ...msg, id: '1', text: '无提及' })
await rt.onMessage({ ...msg, id: '2', text: '被提及', mentioned: true })
assert.equal(replies.length, 1)
rt.apply(rule({ mode: 'observe' }))
await rt.onMessage({ ...msg, id: '3', text: '只记录' })
assert.equal(rt.history().length, 2)
assert.equal(replies.length, 1)
await rt.onMessage({ ...msg, id: '4', text: '/cc watch all' })
assert.equal(rt.current().mode, 'observe')
assert.equal(replies.length, 2)
rt.apply(rule({ mode: 'keywords', keywords: ['Test'] }))
await rt.onMessage({ ...msg, id: '5', text: 'testing' })
assert.equal(replies.length, 3)
const pending = rt.onMessage({ ...msg, id: '6' })
rt.apply(rule({ mode: 'off' }))
await pending
await rt.onMessage({ ...msg, id: '7' })
assert.equal(replies.length, 3)
assert.deepEqual(rt.history(), [])
console.log('mentions, observe, keywords, admin isolation, pause: OK')
