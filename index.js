// ╔══════════════════════════════════════════════════════════╗
// ║     PROPEAK VERTEX — METHOD 2 MONOLITHIC                 ║
// ║     @whiskeysockets/baileys | Built by Peculiar          ║
// ╚══════════════════════════════════════════════════════════╝
import 'dotenv/config';
import pkg from '@whiskeysockets/baileys';
import pino from 'pino';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

// ── Agent ─────────────────────────────────────────────────────
import {
    runAgent, isAgentOwner, AGENT_OWNERS,
    applyAgentFiles, clearSession,
    setPendingApply, getPendingApply, deletePendingApply,
    registerBotHandles, gitCommit,
} from './groq-agent.js';

// ══════════════════════════════════════════════════════════════
//  METHOD 2 IMPORTS — one line per command file
//  To add a new file: import { handleXCmds } from './commands/x.js';
// ══════════════════════════════════════════════════════════════
import { handleInfoCmds }    from './commands/info.js';
import { handleMediaCmds }   from './commands/media.js';
import { handleGroupCmds }   from './commands/group.js';
import { handleOwnerCmds }   from './commands/owner.js';
import { handleChatbotCmds, runChatbot, shouldXPeculiarRespond } from './commands/chatbot.js';
import { handleTiktokCmds }  from './commands/tiktok.js';
// ADD NEW IMPORTS HERE ↑ (one line per new command file)

const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    downloadMediaMessage,
    downloadContentFromMessage,
    generateWAMessageContent,
    generateMessageIDV2,
    delay,
    Browsers,
} = pkg;

// ══════════════════════════════════════════════════════════════
//  CONFIG (from .env)
// ══════════════════════════════════════════════════════════════
const BOT_NAME      = process.env.BOT_NAME      || 'Propeak Vertex';
const BOT_AUTHOR    = process.env.BOT_AUTHOR    || 'Peculiar';
const BOT_IMAGE_URL = process.env.BOT_IMAGE_URL || 'https://i.ibb.co/1JdkB9PC/4b1cca933e9b.jpg';
const SESSION_DIR   = process.env.SESSION_DIR   || './session';
const GROQ_KEY      = process.env.GROQ_API_KEY  || '';

// ══════════════════════════════════════════════════════════════
//  DATABASE
// ══════════════════════════════════════════════════════════════
const DB_PATH = './database.json';
function getDB() { try { return JSON.parse(fs.readFileSync(DB_PATH,'utf8')); } catch { return {}; } }
function setDB(data) { fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2)); }
function dbGet(key) { return getDB()[key]; }
function dbSet(key, val) { const d = getDB(); d[key] = val; setDB(d); }

let PREFIX = '.';
try { const db = getDB(); if (db.prefix) PREFIX = db.prefix; } catch { /* default */ }
function setPrefix(p) { PREFIX = p; }

for (const d of [SESSION_DIR, './temp']) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}
if (!fs.existsSync(DB_PATH)) fs.writeFileSync(DB_PATH, JSON.stringify({ prefix: '.' }, null, 2));

// ══════════════════════════════════════════════════════════════
//  RUNTIME STATE
// ══════════════════════════════════════════════════════════════
const msgStore    = new Map();
const agentMsgIds = new Map();
const pendingOp   = new Map();
let OWNER_NUMBER  = null;
let sock          = null;
let botStartTime  = Date.now();

// ══════════════════════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════════════════════
function getOwnerFromCreds() {
    try {
        const p = `${SESSION_DIR}/creds.json`;
        if (fs.existsSync(p)) {
            const c = JSON.parse(fs.readFileSync(p, 'utf8'));
            return c.me?.id?.split(':')[0].split('@')[0] || null;
        }
    } catch { /* ignore */ }
    return null;
}

function isOwner(senderJid, fromMe) {
    if (fromMe) return true;
    const num = senderJid.split('@')[0].split(':')[0];
    if (OWNER_NUMBER && num === OWNER_NUMBER) return true;
    if (AGENT_OWNERS.includes(num)) return true;
    return false;
}

function unwrap(msg) {
    if (!msg) return null;
    let m = msg.message ?? msg;
    const layers = [
        'ephemeralMessage','viewOnceMessage','viewOnceMessageV2',
        'viewOnceMessageV2Extension','associatedChildMessage',
        'documentWithCaptionMessage','interactiveResponseMessage','futureProofMessage',
    ];
    let changed = true;
    while (changed) {
        changed = false;
        for (const l of layers) {
            if (m?.[l]?.message) { m = m[l].message; changed = true; break; }
        }
    }
    return m;
}

function mediaTypeOf(m) {
    if (!m) return null;
    if (m.imageMessage) return 'image'; if (m.videoMessage) return 'video';
    if (m.audioMessage) return 'audio'; if (m.stickerMessage) return 'sticker';
    if (m.documentMessage) return 'document'; return null;
}

function formatUptime() {
    const u = Date.now() - botStartTime;
    const h = Math.floor(u / 3_600_000);
    const m = Math.floor((u % 3_600_000) / 60_000);
    const s = Math.floor((u % 60_000) / 1_000);
    return h > 0 ? `${h}h ${m}m ${s}s` : m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function nowDT() {
    const n   = new Date();
    const day = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][n.getDay()];
    return { day, date: n.toLocaleDateString('en-GB'), time: n.toLocaleTimeString('en-GB',{hour12:false}) };
}

async function send(jid, content, opts = {}) {
    try { return await sock.sendMessage(jid, content, opts); }
    catch (e) { console.error('[SEND]', e.message); return null; }
}

async function react(key, emoji) {
    try { await sock.sendMessage(key.remoteJid, { react: { text: emoji, key } }); }
    catch { /* ignore */ }
}

async function showTyping(jid, ms = 2000) {
    try {
        await sock.sendPresenceUpdate('composing', jid);
        await delay(ms);
        await sock.sendPresenceUpdate('paused', jid);
    } catch { /* ignore */ }
}

// ══════════════════════════════════════════════════════════════
//  GROUP STATUS
// ══════════════════════════════════════════════════════════════
async function sendGroupStatus(groupJid, storyData) {
    let content;
    if (storyData.message) {
        content = storyData;
    } else {
        content = await generateWAMessageContent(storyData, {
            upload: sock.waUploadToServer, logger: undefined, mediaCache: undefined,
        });
    }
    const messageId = generateMessageIDV2(sock.user?.id);
    return sock.relayMessage(groupJid, { groupStatusMessageV2: { message: content.message ?? content } }, { messageId });
}

// ══════════════════════════════════════════════════════════════
//  PAIRING CODE — temp socket only, never touches main session
// ══════════════════════════════════════════════════════════════
async function getPairingCode(phoneNumber) {
    const clean  = phoneNumber.replace(/\D/g, '');
    const tmpDir = `./temp/pair_${clean}_${Date.now()}`;
    fs.mkdirSync(tmpDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(tmpDir);
    const { version } = await fetchLatestBaileysVersion();
    const tmp = makeWASocket({
        version, auth: state,
        logger: pino({ level: 'fatal' }),
        browser: Browsers.ubuntu('Chrome'),
        printQRInTerminal: false, markOnlineOnConnect: false,
    });
    tmp.ev.on('creds.update', saveCreds);
    await new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('Timeout')), 20_000);
        tmp.ev.on('connection.update', ({ qr, connection }) => {
            if (qr || connection === 'open') { clearTimeout(t); res(); }
            if (connection === 'close') { clearTimeout(t); rej(new Error('Closed')); }
        });
    });
    await delay(1500);
    const code = await tmp.requestPairingCode(clean);
    setTimeout(() => {
        try { tmp.end(); } catch { /* ignore */ }
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }, 8_000);
    return code;
}

// ══════════════════════════════════════════════════════════════
//  CONFIRMED COMMANDS
// ══════════════════════════════════════════════════════════════
async function runConfirmed(cmd, chatJid) {
    if (cmd === 'getsession') {
        try {
            const raw = fs.readFileSync(`${SESSION_DIR}/creds.json`, 'utf8');
            const id  = `PROPEAK_VERTEX_${Buffer.from(raw).toString('base64')}`;
            await send(chatJid, { text: `╭──────────────────────────────╮\n⌬     SESSION ID — DANGER     ⌬\n╰──────────────────────────────╯\n⌬ Save OFFLINE immediately\n⌬ DELETE this message NOW\n⌬ NEVER share with anyone\n\n\`\`\`${id}\`\`\`\n\n_Copy → Save → Delete immediately_` });
        } catch (e) { await send(chatJid, { text: `❌ ${e.message}` }); }
    }
    if (cmd === 'repair') {
        await send(chatJid, { text: '🔧 Deleting session…\nRestart with: node index.js' });
        await delay(2000);
        fs.rmSync(SESSION_DIR, { recursive: true, force: true });
        process.exit(0);
    }
}

// ══════════════════════════════════════════════════════════════
//  MENU — built from all command names
// ══════════════════════════════════════════════════════════════
function buildMenu() {
    const { day, date, time } = nowDT();
    return `⟬⚙︎⟭ ╌╌╌╌╌╌╌╌⌬╌╌╌╌╌╌╌╌ ⟬⚙︎⟭
⌬ ʙᴏᴛ    ⪼  ${BOT_NAME}
⌬ ᴀᴜᴛʜᴏʀ ⪼  ${BOT_AUTHOR}
⌬ ᴏᴡɴᴇʀ  ⪼  ${OWNER_NUMBER}
⌬ ᴜᴘᴛɪᴍᴇ ⪼  ${formatUptime()}
⌬ ᴛɪᴍᴇ   ⪼  ${time}
⌬ ᴅᴀᴛᴇ   ⪼  ${day}, ${date}
⌬ ᴘʀᴇꜰɪx  ⪼  ${PREFIX}
⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽
╭────❒ ɪɴꜰᴏ ❒
╽ ◈ ping  ◈ alive  ◈ uptime
╽ ◈ info  ◈ owner  ◈ time  ◈ colors
┕──────────────────❒
╭────❒ ᴍᴇᴅɪᴀ ❒
╽ ◈ vv     — reveal view-once
╽ ◈ save   — save media to DM
╽ ◈ sticker — image to sticker
╽ ◈ gen    — AI image generation
╽ ◈ search — image search
┕──────────────────❒
╭────❒ ɢʀᴏᴜᴘ ❒
╽ ◈ tagall  ◈ groupinfo  ◈ admins
╽ ◈ link    ◈ revoke     ◈ kick
╽ ◈ promote ◈ demote     ◈ mute
╽ ◈ unmute  ◈ lock       ◈ unlock
╽ ◈ setname ◈ setdesc    ◈ listgroups
╽ ◈ gcstory ◈ gcstoryimg ◈ gcstoryvid ◈ gcstoryaud
┕──────────────────❒
╭────❒ ᴏᴡɴᴇʀ ❒
╽ ◈ pair <number>
╽ ◈ whois <number>
╽ ◈ broadcast  ◈ poststatus
╽ ◈ setbio     ◈ setprefix
╽ ◈ delete     ◈ forward
╽ ◈ getsession ◈ repair
┕──────────────────❒
╭────❒ ᴅᴏᴡɴʟᴏᴀᴅᴇʀ ❒
╽ ◈ tiktok <url>
╽ ◈ tiktokmp3 <url>
┕──────────────────❒
╭────❒ ᴄʜᴀᴛʙᴏᴛ ❒
╽ ◈ xpeculiar on/off
╽ ◈ xpeculiar target @user
┕──────────────────❒
╭────❒ ᴀɪ ᴀɢᴇɴᴛ ❒
╽ ◈ Peculiar <anything>
╽ ◈ Peculiar apply
╽ ◈ Peculiar clear
╽ ◈ Peculiar Upgrade <task>
╽ ◈ Peculiarsetupdate <instruction>
┕──────────────────❒
⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽
> ᴄᴏɴsᴛʀᴜᴄᴛᴇᴅ ʙʏ ᴘᴇᴄᴜʟɪᴀʀ`;
}

// ══════════════════════════════════════════════════════════════
//  MAIN BOT
// ══════════════════════════════════════════════════════════════
async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);
    const { version }          = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        version, auth: state,
        logger: pino({ level: 'fatal' }),
        browser: Browsers.ubuntu('Chrome'),
        printQRInTerminal: false,
        syncFullHistory: false,
        markOnlineOnConnect: false,
        getMessage: async (key) => msgStore.get(key.id)?.message ?? undefined,
    });

    registerBotHandles(sock, sendGroupStatus);
    sock.ev.on('messages.upsert', ({ messages }) => {
        for (const m of messages) if (m?.key?.id) msgStore.set(m.key.id, m);
    });
    sock.ev.on('creds.update', saveCreds);

    let pairReqSent = false;
    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (qr && !pairReqSent && !sock.authState.creds.registered) {
            pairReqSent = true;
            console.log('\n╔══════════════════════════════════════╗');
            console.log('║          PAIRING REQUIRED            ║');
            console.log('╚══════════════════════════════════════╝');
            console.log('Enter your number (e.g. 234XXXXXXXXXX):\n');
            process.stdin.removeAllListeners('data');
            process.stdin.once('data', async (d) => {
                const num = d.toString().trim().replace(/\D/g, '');
                if (!num || num.length < 10) { console.log('Invalid. Restart.'); process.exit(1); }
                try {
                    await delay(2000);
                    const code = await sock.requestPairingCode(num);
                    console.log(`\n  PAIRING CODE: ${code}\n`);
                    console.log('WhatsApp → Linked Devices → Link a Device\n');
                } catch (e) { console.log('Failed:', e.message); process.exit(1); }
            });
        }
        if (connection === 'close') {
            const code      = lastDisconnect?.error?.output?.statusCode;
            const reconnect = code !== DisconnectReason.loggedOut && code !== 401;
            console.log(`[-] Closed (${code}). ${reconnect ? 'Reconnecting…' : 'Session ended.'}`);
            if (reconnect) { await delay(5000); return startBot(); }
            fs.rmSync(SESSION_DIR, { recursive: true, force: true });
            process.exit(1);
        }
        if (connection === 'open') {
            OWNER_NUMBER = getOwnerFromCreds() || sock.user?.id?.split(':')[0];
            botStartTime = Date.now();
            registerBotHandles(sock, sendGroupStatus);
            console.log(`\n✅ ${BOT_NAME} ONLINE — Owner: ${OWNER_NUMBER}\n`);
        }
    });

    // ══════════════════════════════════════════════════════════
    //  MESSAGE HANDLER
    // ══════════════════════════════════════════════════════════
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify') return;
        const msg = messages[0];
        if (!msg?.message) return;

        const chatJid   = msg.key.remoteJid;
        const senderJid = msg.key.participant || msg.key.remoteJid;
        const fromMe    = msg.key.fromMe;
        const isGroup   = chatJid?.endsWith('@g.us');
        const ownerJid  = `${OWNER_NUMBER}@s.whatsapp.net`;

        const inner = unwrap(msg);
        const text  = (
            inner?.conversation                  ||
            inner?.extendedTextMessage?.text     ||
            inner?.imageMessage?.caption         ||
            inner?.videoMessage?.caption         ||
            inner?.audioMessage?.caption         ||
            inner?.documentMessage?.caption      || ''
        ).trim();

        const ctx2 = inner?.extendedTextMessage?.contextInfo
                  ?? inner?.imageMessage?.contextInfo
                  ?? inner?.videoMessage?.contextInfo
                  ?? inner?.audioMessage?.contextInfo
                  ?? inner?.stickerMessage?.contextInfo
                  ?? inner?.documentMessage?.contextInfo;

        const quotedId    = ctx2?.stanzaId;
        const quotedMsg   = quotedId ? msgStore.get(quotedId) : null;
        const quotedInner = quotedMsg ? unwrap(quotedMsg) : null;
        const isReplyToAgent = quotedMsg && agentMsgIds.has(quotedMsg.key.id);
        const isAgentUser    = isAgentOwner(senderJid) || fromMe;

        // ── send helper bound to this chat, always swipes ──────
        const sendMsg = (content, opts = {}) =>
            sock.sendMessage(chatJid, content, { quoted: msg, ...opts });

        // ══════════════════════════════════════════════════════
        //  XPECULIAR CHATBOT
        //  Only responds when user mentions "xpeculiar"
        // ══════════════════════════════════════════════════════
        if (!fromMe && text && !text.startsWith(PREFIX) && !/^peculiar/i.test(text) && !isOwner(senderJid, fromMe)) {
            const botJid = sock.user?.id || '';
            if (shouldXPeculiarRespond(text, chatJid, senderJid, botJid)) {
                try {
                    await sock.readMessages([msg.key]);
                    await sock.sendPresenceUpdate('composing', chatJid);
                    const reply = await runChatbot(text, GROQ_KEY);
                    await delay(Math.min(3000, reply.length * 25));
                    await sock.sendPresenceUpdate('paused', chatJid);
                    await sock.sendMessage(chatJid, { text: reply }, { quoted: msg });
                } catch { /* silent */ }
                return;
            }
        }

        // ══════════════════════════════════════════════════════
        //  VERTEX-AI OVERLORD AGENT
        //  Trigger: "Peculiar..." OR reply to agent message
        //  ONLY your two numbers
        // ══════════════════════════════════════════════════════
        const startsWithPeculiar = /^peculiar/i.test(text);
        const shouldTriggerAgent = isAgentUser && (startsWithPeculiar || isReplyToAgent);

        if (shouldTriggerAgent) {
            const rawInput = startsWithPeculiar ? text.replace(/^peculiar\s*/i, '').trim() : text;
            if (!rawInput && !isReplyToAgent) return;

            try { await sock.readMessages([msg.key]); } catch { /* ignore */ }
            await showTyping(chatJid, Math.max(2000, Math.min(rawInput.length * 40, 8000)));

            if (/^apply$/i.test(rawInput)) {
                const lastReply = getPendingApply(chatJid);
                if (!lastReply) return sendMsg({ text: '⌬ Nothing to apply yet.' });
                await react(msg.key, '⏳');
                const results = await applyAgentFiles(lastReply, async (t) => send(chatJid, { text: t }));
                if (!results.length) { await react(msg.key, '❌'); return sendMsg({ text: '❌ No 📄 FILE blocks found.' }); }
                const summary = results.map(r => r.ok ? `✅ ${r.filename}` : `❌ ${r.filename}: ${r.error}`).join('\n');
                deletePendingApply(chatJid);
                gitCommit(`Applied: ${results.map(r => r.filename).join(', ')}`);
                await react(msg.key, '✅');
                return sendMsg({ text: `⟬⚙︎⟭ ╌╌╌╌ FILES APPLIED ╌╌╌╌ ⟬⚙︎⟭\n${summary}\n⌬ Committed to git.` });
            }

            if (/^clear$/i.test(rawInput)) {
                clearSession(chatJid);
                return sendMsg({ text: '⟬⚙︎⟭ Session cleared. Memory intact.' });
            }

            if (/^reload$/i.test(rawInput)) {
                return sendMsg({ text: '⌬ Method 2 does not need reload — all imports are static. Restart the bot.' });
            }

            if (/^git log$/i.test(rawInput)) {
                try {
                    const log = execSync('git log --oneline -10', { cwd: process.cwd() }).toString();
                    return sendMsg({ text: `⌬ *Git Log:*\n\`\`\`\n${log}\n\`\`\`` });
                } catch { return sendMsg({ text: '❌ Git not initialised.' }); }
            }

            if (isReplyToAgent && /^(do it|execute|run it|yes run|go|confirm)$/i.test(rawInput)) {
                const lastReply = getPendingApply(chatJid) || '';
                const execMatch = lastReply.match(/EXECUTE:\s*(.+)/);
                if (execMatch) {
                    const code = execMatch[1].trim();
                    try { await eval(`(async () => { ${code} })()`); await react(msg.key, '💀'); }
                    catch (e) { await sendMsg({ text: `❌ Exec Error: ${e.message}` }); }
                    return;
                }
            }

            // Image/media handling for agent
            let mediaBase64 = null;
            if (mediaTypeOf(inner) === 'image') {
                try {
                    const stream = await downloadContentFromMessage(inner.imageMessage, 'image');
                    let buf = Buffer.from([]);
                    for await (const chunk of stream) buf = Buffer.concat([buf, chunk]);
                    mediaBase64 = buf.toString('base64');
                } catch { /* ignore */ }
            }

            const quotedAgentContent = (isReplyToAgent && quotedMsg)
                ? ((unwrap(quotedMsg)?.conversation || unwrap(quotedMsg)?.extendedTextMessage?.text || '').slice(0, 400))
                : null;

            const fullInput = (isReplyToAgent && !rawInput) ? '[Peculiar replied — continue thread]' : rawInput;
            const reply     = await runAgent(chatJid, fullInput, quotedAgentContent, mediaBase64);
            setPendingApply(chatJid, reply);

            const execLine = reply.match(/^EXECUTE:\s*(.+)/m);
            if (execLine) {
                const code = execLine[1].trim();
                try {
                    await eval(`(async () => { ${code} })()`);
                    await react(msg.key, '💀');
                    const explanation = reply.replace(/^EXECUTE:.+/m, '').trim();
                    if (explanation) {
                        const s = await sendMsg({ text: explanation });
                        if (s?.key?.id) agentMsgIds.set(s.key.id, true);
                    }
                } catch (e) {
                    const s = await sendMsg({ text: reply });
                    if (s?.key?.id) agentMsgIds.set(s.key.id, true);
                    await sendMsg({ text: `❌ Exec Error: ${e.message}` });
                }
                return;
            }

            const chunks = [];
            for (let i = 0; i < reply.length; i += 3800) chunks.push(reply.slice(i, i + 3800));
            for (const chunk of chunks) {
                const s = await sendMsg({ text: chunk });
                if (s?.key?.id) {
                    agentMsgIds.set(s.key.id, true);
                    if (agentMsgIds.size > 300) agentMsgIds.delete(agentMsgIds.keys().next().value);
                }
                if (chunks.length > 1) await delay(400);
            }
            await react(msg.key, '✅');
            return;
        }

        // ══════════════════════════════════════════════════════
        //  BOT COMMANDS — owner only, absolute silence otherwise
        // ══════════════════════════════════════════════════════
        if (!text.startsWith(PREFIX)) return;
        if (!isOwner(senderJid, fromMe)) return;

        const args = text.slice(PREFIX.length).trim().split(/\s+/);
        const cmd  = args.shift().toLowerCase();
        console.log(`[CMD] ${PREFIX}${cmd} | ${isGroup ? 'group' : 'dm'}`);

        // ── Context object passed to all command handlers ──────
        const ctx = {
            chatJid, senderJid, isGroup, fromMe, ownerJid,
            inner, ctx2, quotedMsg, quotedInner,
            msg,
            // send always swipes (quoted) the user's message
            send: (content, opts = {}) => sock.sendMessage(chatJid, content, { quoted: msg, ...opts }),
            react,
            formatUptime,
            nowDT,
            PREFIX,
            OWNER_NUMBER,
            BOT_NAME,
            BOT_AUTHOR,
            dbGet,
            dbSet,
            setPrefix,
            getPairingCode,
            pendingOp,
        };

        // ── Built-in commands ──────────────────────────────────

        if (cmd === 'menu' || cmd === 'help') {
            try { await sock.sendMessage(chatJid, { image: { url: BOT_IMAGE_URL }, caption: buildMenu() }, { quoted: msg }); }
            catch { await sendMsg({ text: buildMenu() }); }
            return;
        }

        if (cmd === 'confirm') {
            const p = pendingOp.get(senderJid);
            if (!p || Date.now() > p.expires) { pendingOp.delete(senderJid); await sendMsg({ text: '❌ Nothing pending or expired.' }); return; }
            pendingOp.delete(senderJid);
            await runConfirmed(p.cmd, chatJid);
            return;
        }

        if (cmd === 'getsession') {
            if (isGroup) { await sendMsg({ text: '⚠️ .getsession is BLOCKED in groups. Use private DM.' }); return; }
            pendingOp.set(senderJid, { cmd: 'getsession', expires: Date.now() + 60_000 });
            await sendMsg({ text: `╭──────────────────────────────╮\n⌬     SESSION ID REQUEST      ⌬\n╰──────────────────────────────╯\n⌬ This = full WA control\n⌬ Never share it\n⌬ Delete after copying\nType *${PREFIX}confirm* to proceed.\n_Expires in 60s._` });
            return;
        }

        if (cmd === 'repair') {
            pendingOp.set(senderJid, { cmd: 'repair', expires: Date.now() + 30_000 });
            await sendMsg({ text: `⌬ REPAIR MODE — deletes session.\nType *${PREFIX}confirm* to proceed. _30s._` });
            return;
        }

        // ══════════════════════════════════════════════════════
        //  METHOD 2 COMMAND CALLS
        //  Each handler returns true if it handled the command.
        //  To add new file: call handleXCmds(...) here.
        // ══════════════════════════════════════════════════════
        if (await handleInfoCmds(cmd, sock, msg, args, downloadMediaMessage, ctx))    return;
        if (await handleMediaCmds(cmd, sock, msg, args, downloadMediaMessage, ctx))   return;
        if (await handleGroupCmds(cmd, sock, msg, args, downloadMediaMessage, ctx))   return;
        if (await handleOwnerCmds(cmd, sock, msg, args, downloadMediaMessage, ctx))   return;
        if (await handleChatbotCmds(cmd, sock, msg, args, downloadMediaMessage, ctx)) return;
        if (await handleTiktokCmds(cmd, sock, msg, args, downloadMediaMessage, ctx))  return;
        // ADD NEW HANDLER CALLS HERE ↑ (one line per new command file)

        // Unknown command — stay silent
    });
}

// ══════════════════════════════════════════════════════════════
//  BOOT
// ══════════════════════════════════════════════════════════════
console.clear();
console.log(`\n  ⟬⚙︎⟭  ${BOT_NAME} starting…\n`);
startBot().catch(err => { console.error('[FATAL]', err); process.exit(1); });
process.on('SIGINT', () => { console.log('\n  Shutting down…'); process.exit(0); });
process.on('unhandledRejection', (r) => console.error('[UNHANDLED]', r));
