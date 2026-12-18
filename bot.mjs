import makeSocket, {
  useMultiFileAuthState,
  normalizeMessageContent,
  jidNormalizedUser,
} from '@whiskeysockets/baileys'
import qrterm from 'qrcode-terminal'
import pino from 'pino'
import { randomInt } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { root, digest, load, store, fresh, router, rule } from './group.mjs'
import { listen, dispatch } from './control.mjs'

const engine = process.env.WA_ENGINE || 'claude'
if (!['claude', 'channel', 'manual'].includes(engine))
  throw Error('Invalid WA_ENGINE')
const mode = process.argv[2],
  pair = mode === 'pair',
  check = mode === 'check'
if (pair && !process.stdout.isTTY) throw Error('Pair in a private terminal')
if (!pair && !check && mode !== 'serve') process.exit(2)
mkdirSync(root, { recursive: true, mode: 0o700 })
const state = load('group.json', null)
if (pair && state) {
  console.log('已经绑定，请使用设置监听。')
  process.exit(0)
}
if (!pair && !check && !state) process.exit(0)
const log = (phase) => store('status.json', { phase, time: Date.now() })
function stop(phase, code = 1) {
  if (!check) log(phase)
  console.log(phase)
  process.exit(code)
}
process.on('uncaughtException', () => stop('runtime-error'))
process.on('unhandledRejection', () => stop('async-error'))
const { state: auth, saveCreds } = await useMultiFileAuthState(
  join(root, 'auth'),
)
let writes = Promise.resolve(),
  tries = 0
if (pair || check) setTimeout(() => stop('timeout'), check ? 35000 : 420000)
function start() {
  const sock = makeSocket({
    auth,
    logger: pino({ level: 'silent' }),
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    markOnlineOnConnect: false,
    emitOwnEvents: false,
  })
  let pin,
    after,
    api,
    closed = false
  sock.ev.on('creds.update', () => {
    writes = writes.then(saveCreds)
  })
  sock.ev.on(
    'connection.update',
    async ({ qr, connection, lastDisconnect }) => {
      if (closed) return
      if (qr) {
        if (check) stop('qr-ready', 0)
        if (!pair) stop('login-required', 0)
        log('scan')
        qrterm.generate(qr, { small: true }, (code) =>
          console.log(
            '\x1b[2J\x1b[HWhatsApp → 设置 → 已关联设备 → 关联设备\n' + code,
          ),
        )
      }
      if (connection === 'close') {
        closed = true
        const n = Number(lastDisconnect?.error?.output?.statusCode) || 0
        await writes
        if (pair && n !== 401 && ++tries < 5) return setTimeout(start, 1500)
        stop('closed-' + n, n === 401 && !pair ? 0 : 1)
      }
      if (connection !== 'open') return
      if (check) stop('connected', 0)
      const account = digest(jidNormalizedUser(sock.user.id))
      if (pair) {
        after = Math.floor(Date.now() / 1000)
        pin = String(randomInt(100000, 1000000))
        log('choose-group')
        console.log(
          '\x1b[2J\x1b[H已登录。请用本人手机在唯一目标群发送以下一行，其他群不会接入。\n/cc bind ' +
            pin,
        )
        return
      }
      if (account !== state.account) stop('account-mismatch', 0)
      async function send(group, text) {
        if (group !== state.group || closed) throw Error()
        await sock.sendMessage(group, { text })
      }
      api = router({
        state,
        send,
        log,
        dispatch:
          engine === 'claude'
            ? null
            : engine === 'channel'
              ? dispatch
              : () => {},
      })
      listen(async (name, args) => {
        switch (name) {
          case 'list_groups':
            return [{ group: 'bound', engine, rule: api.current() }]
          case 'get_messages':
            return api.history()
          case 'watch':
            return args.rule
              ? api.apply(rule(args.rule))
              : api.control(args.instruction)
          case 'unwatch':
            return api.apply(rule({ mode: 'off' }))
          case 'send_message':
            if (
              api.current().mode === 'off' ||
              typeof args.text !== 'string' ||
              !args.text.trim() ||
              args.text.length > 2400
            )
              throw Error()
            await send(state.group, 'WA Bridge · ' + args.text)
            return { sent: true }
          default:
            throw Error()
        }
      }, engine === 'channel')
      setInterval(() => api.tick()?.catch(() => {}), 20000)
      log('online')
    },
  )
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (check || closed) return
    for (const m of messages) {
      const { remoteJid: group, id, fromMe } = m.key
      if (!/^[0-9-]+@g\.us$/.test(group) || (!pair && group !== state.group))
        continue
      if (type !== 'notify' && !(fromMe && type === 'append')) continue
      const body = normalizeMessageContent(m.message)
      const text = body?.conversation || body?.extendedTextMessage?.text
      const at = Number(m.messageTimestamp)
      if (!text) continue
      if (pair) {
        if (
          !pin ||
          fromMe !== true ||
          !(at >= after) ||
          text.trim() !== '/cc bind ' + pin
        )
          continue
        pin = null
        await writes
        store('group.json', {
          ...fresh(group),
          account: digest(jidNormalizedUser(sock.user.id)),
        })
        stop('群聊已绑定', 0)
      }
      const mentions = body.extendedTextMessage?.contextInfo?.mentionedJid || []
      const mine = [sock.user.id, sock.user.lid]
        .filter(Boolean)
        .map((x) => jidNormalizedUser(x))
      api
        ?.onMessage({
          group,
          id,
          text,
          at,
          mentioned: mentions.some((j) => mine.includes(jidNormalizedUser(j))),
        })
        ?.catch(() => {})
    }
  })
}
start()
