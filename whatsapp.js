import { generateWAMessageFromContent, proto } from '@whiskeysockets/baileys'

export async function sendChannelMessage(sock, jid, text, channelUrl) {
  const interactiveMessage = proto.Message.InteractiveMessage.create({
    body: proto.Message.InteractiveMessage.Body.create({ text }),
    footer: proto.Message.InteractiveMessage.Footer.create({ text: 'IOlod' }),
    header: proto.Message.InteractiveMessage.Header.create({
      title: 'IOlod',
      hasMediaAttachment: false
    }),
    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
      messageVersion: 1,
      buttons: [
        proto.Message.InteractiveMessage.NativeFlowMessage.NativeFlowButton.create({
          name: 'cta_url',
          buttonParamsJson: JSON.stringify({
            display_text: 'View channel',
            url: channelUrl,
            merchant_url: channelUrl
          })
        })
      ]
    })
  })

  const message = generateWAMessageFromContent(
    jid,
    { viewOnceMessage: { message: { interactiveMessage } } },
    { userJid: sock.user?.id }
  )

  await sock.relayMessage(jid, message.message, { messageId: message.key.id })
}
