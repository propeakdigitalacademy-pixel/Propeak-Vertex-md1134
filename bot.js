import { CHANNEL_URL } from './config.js'
import { askLlama } from './llama.js'
import { isOwner, isValidPrefix, normalizeJid } from './state.js'
import { sendChannelMessage } from './whatsapp.js'

export function getMessageText(message = {}) {
  const content = message.message ?? {}
  return String(
    content.conversation
      ?? content.extendedTextMessage?.text
      ?? content.imageMessage?.caption
      ?? content.videoMessage?.caption
      ?? content.documentMessage?.caption
      ?? content.buttonsResponseMessage?.selectedButtonId
      ?? content.listResponseMessage?.singleSelectReply?.selectedRowId
      ?? ''
  ).trim()
}

export function getSenderJid(message, sock) {
  const key = message.key ?? {}
  return normalizeJid(key.participant || (key.fromMe ? sock.user?.id : key.remoteJid))
}

export function parseCommand(text, prefix) {
  if (!text.startsWith(prefix)) return null
  const body = text.slice(prefix.length).trim()
  if (!body) return null
  const [command, ...args] = body.split(/\s+/u)
  return { command: command.toLowerCase(), args, argumentText: args.join(' ') }
}

function getTargetJid(message, argumentText) {
  const context = message.message?.extendedTextMessage?.contextInfo
    ?? message.message?.imageMessage?.contextInfo
    ?? message.message?.videoMessage?.contextInfo
    ?? {}
  const mentionedJid = context.mentionedJid?.[0]
  const quotedJid = context.participant
  if (mentionedJid) return normalizeJid(mentionedJid)
  if (context.quotedMessage && quotedJid) return normalizeJid(quotedJid)
  return normalizeJid(argumentText)
}

function numberForJid(jid) {
  return jid?.split('@')[0] ?? ''
}

export function createBotHandler({
  sock,
  state,
  store,
  fetchImpl = fetch,
  sendChannel = sendChannelMessage,
  resolveJid = async (jid) => jid
}) {
  async function sendText(remoteJid, text, withChannelButton = false) {
    if (withChannelButton) {
      await sendChannel(sock, remoteJid, text, CHANNEL_URL)
      return
    }
    await sock.sendMessage(remoteJid, { text })
  }

  async function handleMessage(message) {
    const remoteJid = message.key?.remoteJid
    if (!remoteJid || remoteJid === 'status@broadcast') return false
    const text = getMessageText(message)
    if (!text) return false

    let senderJid = getSenderJid(message, sock)
    if (senderJid?.endsWith('@lid')) {
      senderJid = normalizeJid(await resolveJid(senderJid)) ?? senderJid
    }
    const owner = isOwner(state, senderJid)
    if (state.mode === 'private' && !owner) return true

    const parsed = parseCommand(text, state.prefix)
    if (!parsed) return false

    const { command, argumentText } = parsed

    if (command === 'llama') {
      if (!argumentText) {
        await sendText(remoteJid, `Use ${state.prefix}llama followed by a message.`, true)
        return true
      }
      try {
        const reply = await askLlama(argumentText, fetchImpl)
        await sendText(remoteJid, reply, true)
      } catch (error) {
        await sendText(remoteJid, error.message, true)
      }
      return true
    }

    if (['setprefix', 'addowner', 'remowner', 'mode'].includes(command) && !owner) return true

    if (command === 'setprefix') {
      const nextPrefix = argumentText.trim()
      if (!isValidPrefix(nextPrefix)) {
        await sendText(remoteJid, 'Choose one non-space, non-emoji character for the prefix.')
        return true
      }
      state.prefix = nextPrefix
      await store.saveSettings(state)
      await sendText(remoteJid, `Prefix changed to ${nextPrefix}.`)
      return true
    }

    if (command === 'addowner' || command === 'remowner') {
      let target = getTargetJid(message, argumentText)
      if (target?.endsWith('@lid')) target = normalizeJid(await resolveJid(target)) ?? target
      if (!target) {
        await sendText(remoteJid, `Use ${state.prefix}${command} with an international phone number, a mention, or a reply.`)
        return true
      }
      if (target === state.primaryOwner) {
        await sendText(remoteJid, 'The primary owner is already protected.')
        return true
      }

      if (command === 'addowner') {
        if (!state.owners.includes(target)) state.owners.push(target)
        await store.saveOwners(state)
        await sendText(remoteJid, `Owner access granted to ${numberForJid(target)}.`)
      } else {
        state.owners = state.owners.filter((jid) => jid !== target)
        await store.saveOwners(state)
        await sendText(remoteJid, `Owner access removed from ${numberForJid(target)}.`)
      }
      return true
    }

    if (command === 'mode') {
      const mode = argumentText.trim().toLowerCase()
      if (!['private', 'public'].includes(mode)) {
        await sendText(remoteJid, `Use ${state.prefix}mode private or ${state.prefix}mode public.`, true)
        return true
      }
      state.mode = mode
      await store.saveSettings(state)
      await sendText(remoteJid, `Mode changed to ${mode}.`, true)
      return true
    }

    return false
  }

  return { handleMessage }
}
