import assert from 'node:assert/strict'
import test from 'node:test'
import { sendChannelMessage } from '../whatsapp.js'

test('channel response uses a native URL button', async () => {
  let relayed
  const sock = {
    user: { id: '94754829447@s.whatsapp.net' },
    async relayMessage(jid, message, options) {
      relayed = { jid, message, options }
    }
  }

  await sendChannelMessage(
    sock,
    '94750001111@s.whatsapp.net',
    'Reply text',
    'https://whatsapp.com/channel/0029Vb953PJAojYtKxJCAY43'
  )

  const serialized = JSON.stringify(relayed.message)
  assert.match(serialized, /cta_url/)
  assert.match(serialized, /View channel/)
  assert.equal(
    serialized.includes('https://whatsapp.com/channel/0029Vb953PJAojYtKxJCAY43'),
    true
  )
  assert.equal(relayed.jid, '94750001111@s.whatsapp.net')
})
