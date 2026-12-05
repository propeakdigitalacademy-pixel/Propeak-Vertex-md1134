import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createBotHandler } from '../bot.js'
import { createStateStore } from '../state.js'

const primaryOwner = '94754829447@s.whatsapp.net'
const groupJid = '120363000000000000@g.us'

async function createHarness({ mode = 'public', prefix = '.', owners = [] } = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'iolod-test-'))
  await writeFile(path.join(directory, 'settings.json'), JSON.stringify({ mode, prefix }))
  await writeFile(path.join(directory, 'owner.json'), JSON.stringify({ primaryOwner, owners }))
  const store = createStateStore(directory)
  const state = await store.load()
  const sent = []
  const channelSent = []
  const sock = {
    user: { id: primaryOwner },
    async sendMessage(jid, content) {
      sent.push({ jid, content })
    }
  }
  let fetchCount = 0
  const handler = createBotHandler({
    sock,
    state,
    store,
    fetchImpl: async (url) => {
      fetchCount += 1
      assert.equal(new URL(url).searchParams.get('q'), 'hello')
      return { ok: true, async json() { return { ok: true, reply: 'Hello there 🚀' } } }
    },
    sendChannel: async (_sock, jid, text, url) => channelSent.push({ jid, text, url })
  })

  return {
    directory,
    handler,
    state,
    sent,
    channelSent,
    get fetchCount() { return fetchCount }
  }
}

function directMessage(text, sender = primaryOwner) {
  return {
    key: { remoteJid: sender, fromMe: sender === primaryOwner },
    message: { conversation: text }
  }
}

function groupMessage(text, sender = primaryOwner, contextInfo) {
  return {
    key: { remoteJid: groupJid, participant: sender },
    message: contextInfo
      ? { extendedTextMessage: { text, contextInfo } }
      : { conversation: text }
  }
}

test('public .llama replies without emoji and includes the channel link', async () => {
  const h = await createHarness()
  try {
    await h.handler.handleMessage(directMessage('.llama hello', '94750001111@s.whatsapp.net'))
    assert.equal(h.fetchCount, 1)
    assert.equal(h.channelSent.length, 1)
    assert.equal(h.channelSent[0].text, 'Hello there')
    assert.equal(h.channelSent[0].url, 'https://whatsapp.com/channel/0029Vb953PJAojYtKxJCAY43')
    assert.equal(h.sent.length, 0)
  } finally {
    await rm(h.directory, { recursive: true, force: true })
  }
})

test('owner commands from non-owners are silent and private mode ignores non-owners', async () => {
  const h = await createHarness()
  try {
    await h.handler.handleMessage(directMessage('.mode private', '94750001111@s.whatsapp.net'))
    assert.equal(h.sent.length, 0)
    assert.equal(h.state.mode, 'public')

    await h.handler.handleMessage(directMessage('.mode private'))
    assert.equal(h.state.mode, 'private')
    assert.equal(h.channelSent.length, 1)

    await h.handler.handleMessage(directMessage('.llama hello', '94750001111@s.whatsapp.net'))
    assert.equal(h.fetchCount, 0)
    assert.equal(h.sent.length, 0)
  } finally {
    await rm(h.directory, { recursive: true, force: true })
  }
})

test('owners can be added by mention and removed by quoted reply', async () => {
  const h = await createHarness()
  const addedOwner = '94750001111@s.whatsapp.net'
  try {
    await h.handler.handleMessage(groupMessage('.addowner @person', primaryOwner, {
      mentionedJid: [addedOwner]
    }))
    assert.deepEqual(h.state.owners, [addedOwner])
    assert.match(h.sent.at(-1).content.text, /Owner access granted/)

    await h.handler.handleMessage(groupMessage('.mode private', addedOwner))
    assert.equal(h.state.mode, 'private')

    await h.handler.handleMessage(groupMessage('.remowner', primaryOwner, {
      participant: addedOwner,
      quotedMessage: { conversation: 'previous message' }
    }))
    assert.deepEqual(h.state.owners, [])

    const saved = JSON.parse(await readFile(path.join(h.directory, 'owner.json'), 'utf8'))
    assert.deepEqual(saved.owners, [])
  } finally {
    await rm(h.directory, { recursive: true, force: true })
  }
})

test('prefix changes persist and only exact command names are handled', async () => {
  const h = await createHarness()
  try {
    await h.handler.handleMessage(directMessage('.setprefix §'))
    assert.equal(h.state.prefix, '§')
    assert.equal(JSON.parse(await readFile(path.join(h.directory, 'settings.json'), 'utf8')).prefix, '§')

    await h.handler.handleMessage(directMessage('§llamasomething hello', '94750001111@s.whatsapp.net'))
    assert.equal(h.fetchCount, 0)

    await h.handler.handleMessage(directMessage('§llama hello', '94750001111@s.whatsapp.net'))
    assert.equal(h.fetchCount, 1)
  } finally {
    await rm(h.directory, { recursive: true, force: true })
  }
})

test('the primary owner cannot be removed', async () => {
  const h = await createHarness()
  try {
    await h.handler.handleMessage(directMessage('.remowner +94 75 482 9447'))
    assert.equal(h.state.primaryOwner, primaryOwner)
    assert.deepEqual(h.state.owners, [])
    assert.match(h.sent.at(-1).content.text, /primary owner/)
  } finally {
    await rm(h.directory, { recursive: true, force: true })
  }
})
