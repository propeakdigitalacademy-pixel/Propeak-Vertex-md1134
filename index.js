import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys'
import pino from 'pino'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createBotHandler } from './bot.js'
import { createStateStore } from './state.js'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const AUTH_DIRECTORY = path.join(ROOT, 'auth_info_baileys')
const logger = pino({ level: process.env.LOG_LEVEL ?? 'warn' })
let reconnectTimer
let stopping = false
let pairingNumber

async function promptPhoneNumber() {
  const terminal = createInterface({ input: stdin, output: stdout })
  try {
    return await terminal.question('WhatsApp number in international format: ')
  } finally {
    terminal.close()
  }
}

export function cleanPhoneNumber(value) {
  const number = String(value ?? '').replace(/\D/g, '')
  if (number.length < 8 || number.length > 15) {
    throw new Error('Enter a valid phone number with its country code.')
  }
  return number
}

export async function startBot({ phoneNumber, authDirectory = AUTH_DIRECTORY } = {}) {
  const store = createStateStore(ROOT)
  const state = await store.load()
  const { state: authState, saveCreds } = await useMultiFileAuthState(authDirectory)

  if (!authState.creds.registered) {
    pairingNumber = cleanPhoneNumber(phoneNumber ?? pairingNumber ?? await promptPhoneNumber())
    const socket = makeWASocket({
      auth: authState,
      logger,
      printQRInTerminal: false
    })
    const code = await socket.requestPairingCode(pairingNumber)
    stdout.write(`Pairing code: ${code}\n`)
    return attachSocket(socket, saveCreds, state, store)
  }

  const socket = makeWASocket({
    auth: authState,
    logger,
    printQRInTerminal: false
  })
  return attachSocket(socket, saveCreds, state, store)
}

function attachSocket(socket, saveCreds, state, store) {
  const resolveJid = async (jid) => {
    if (!jid.endsWith('@lid')) return jid
    return await socket.signalRepository.lidMapping.getPNForLID(jid) ?? jid
  }
  const handler = createBotHandler({ sock: socket, state, store, resolveJid })

  socket.ev.on('creds.update', saveCreds)
  socket.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const message of messages) {
      void handler.handleMessage(message).catch((error) => {
        logger.error({ err: error }, 'Message handling failed')
      })
    }
  })

  socket.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') {
      stdout.write('IOlod is connected.\n')
      return
    }
    if (connection !== 'close' || stopping) return

    const statusCode = lastDisconnect?.error?.output?.statusCode
    if (statusCode === DisconnectReason.loggedOut) {
      stdout.write('WhatsApp session ended. Remove auth_info_baileys and pair again.\n')
      return
    }
    clearTimeout(reconnectTimer)
    reconnectTimer = setTimeout(() => {
      startBot({ phoneNumber: pairingNumber }).catch((error) => {
        logger.error({ err: error }, 'Reconnect failed')
      })
    }, 3000)
  })

  return socket
}

async function main() {
  await startBot()
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    stdout.write(`${error.message}\n`)
    process.exitCode = 1
  })
}

process.on('SIGINT', () => {
  stopping = true
  clearTimeout(reconnectTimer)
  process.exit(0)
})

process.on('SIGTERM', () => {
  stopping = true
  clearTimeout(reconnectTimer)
  process.exit(0)
})
