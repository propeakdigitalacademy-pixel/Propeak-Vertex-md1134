# IOlod WhatsApp Bot

IOlod is a WhatsApp bot built with Baileys 7.0.2. It uses the supplied Llama endpoint and supports owner management, a configurable prefix, private/public mode, and phone-number pairing.

## Requirements

- Node.js 20 or newer
- A WhatsApp account for the bot
- Network access to WhatsApp and the Llama endpoint

## Start on a VPS

```sh
git clone <repository-url>
cd <repository-folder>
npm install
npm start
```

On first startup, enter the bot account's phone number in international format without spaces or punctuation. Enter the pairing code in WhatsApp's linked-device settings. The saved session is kept in `auth_info_baileys/`; protect it and do not share it.

The primary owner is configured in `owner.json`. Additional owners added by `.addowner` are saved there. Prefix and mode changes are stored in `settings.json`.

## Commands

| Command | Access | Description |
| --- | --- | --- |
| `.llama <message>` | Everyone in public mode; owners in private mode | Ask the Llama service |
| `.setprefix <character>` | Owner | Change the one-character command prefix |
| `.addowner <number>` | Owner | Grant owner access; mentions and replies are also supported |
| `.remowner <number>` | Owner | Remove secondary owner access; mentions and replies are also supported |
| `.mode public` | Owner | Respond to everyone |
| `.mode private` | Owner | Respond only to owners |

Owner commands from non-owners are ignored without a reply. The primary owner cannot be removed. Owner phone numbers should include the country code when entered directly.

The `.llama` and `.mode` responses include a “View channel” URL button. The channel URL is derived from the channel ID in `config.js`.

The bot does not run arbitrary JavaScript from chat. This avoids granting remote code execution to WhatsApp messages.

## Verify

```sh
npm test
```
