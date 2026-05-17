// commands/chatbot.js — Method 2
import fs from 'fs';

const DB_PATH = './database.json';
function dbGet(key) { try { return JSON.parse(fs.readFileSync(DB_PATH,'utf8'))[key]; } catch { return null; } }
function dbSet(key,val) { try { const d=JSON.parse(fs.readFileSync(DB_PATH,'utf8')||'{}'); d[key]=val; fs.writeFileSync(DB_PATH,JSON.stringify(d,null,2)); } catch { /* ignore */ } }

export async function runChatbot(userMessage, GROQ_KEY) {
    const endpoints = [
        async () => {
            const res = await fetch(`https://api.safone.dev/chatgpt?query=${encodeURIComponent(userMessage)}`, { signal: AbortSignal.timeout(10000) });
            if (!res.ok) throw new Error('Safone failed');
            const data = await res.json();
            return data?.message || data?.reply || data?.result || null;
        },
        async () => {
            const res = await fetch('https://nexra.aryahcr.cc/api/chat/gpt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: [{ role: 'user', content: userMessage }], model: 'gpt-4', markdown: false }),
                signal: AbortSignal.timeout(10000),
            });
            const text = await res.text();
            const data = JSON.parse(text.replace(/^[^{]*/, ''));
            return data?.gpt || null;
        },
        async () => {
            if (!GROQ_KEY) throw new Error('No Groq key');
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_KEY}` },
                body: JSON.stringify({
                    model: 'llama-3.1-8b-instant',
                    messages: [
                        { role: 'system', content: 'You are XPeculiar, a friendly AI assistant in a WhatsApp group built by Peculiar. Be helpful, friendly and concise. Keep responses under 200 words.' },
                        { role: 'user', content: userMessage },
                    ],
                    max_tokens: 300,
                }),
                signal: AbortSignal.timeout(15000),
            });
            const data = await res.json();
            return data?.choices?.[0]?.message?.content || null;
        },
    ];
    for (const ep of endpoints) {
        try { const reply = await ep(); if (reply?.trim()) return reply.trim(); } catch { /* try next */ }
    }
    return 'XPeculiar is unavailable right now. Try again later.';
}

export function shouldXPeculiarRespond(text, chatJid, senderJid, botJid) {
    if (dbGet(`xpeculiar_${chatJid}`) !== true) return false;
    const botNum  = (botJid || '').split('@')[0].split(':')[0];
    const lower   = text.toLowerCase();
    const mentions = lower.includes('xpeculiar') || (botNum && lower.includes('@' + botNum));
    if (!mentions) return false;
    const targetJid = dbGet(`xpeculiar_target_${chatJid}`);
    if (targetJid && targetJid !== 'all') {
        return senderJid === targetJid || senderJid.split('@')[0] === targetJid;
    }
    return true;
}

export async function handleChatbotCmds(cmd, sock, m, args, downloadMediaMessage, ctx) {
    const { chatJid, send, react, PREFIX } = ctx;

    if (cmd === 'xpeculiar' || cmd === 'xp' || cmd === 'chatbot') {
        const sub = args[0]?.toLowerCase();

        if (sub === 'on') {
            dbSet(`xpeculiar_${chatJid}`, true);
            dbSet(`xpeculiar_target_${chatJid}`, 'all');
            await react(m.key, '✅');
            await send({ text: `⟬⚙︎⟭ ╌╌╌╌ Xᴘᴇᴄᴜʟɪᴀʀ ᴀᴄᴛɪᴠᴇ ╌╌╌╌ ⟬⚙︎⟭\n⌬ sᴛᴀᴛᴜs ⪼  ᴏɴ ✓\n⌬ ᴛʀɪɢɢᴇʀ ⪼  Anyone who mentions *XPeculiar*\n⌬ ᴛᴏ sᴛᴏᴘ ⪼  ${PREFIX}xpeculiar off\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽` });
            return true;
        }
        if (sub === 'off') {
            dbSet(`xpeculiar_${chatJid}`, false);
            dbSet(`xpeculiar_target_${chatJid}`, null);
            await react(m.key, '✅');
            await send({ text: `⟬⚙︎⟭ ╌╌╌╌ Xᴘᴇᴄᴜʟɪᴀʀ ᴏꜰꜰ ╌╌╌╌ ⟬⚙︎⟭\n⌬ sᴛᴀᴛᴜs ⪼  ᴏꜰꜰ ✗\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽` });
            return true;
        }
        if (sub === 'target') {
            const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
            if (!mentioned) { await send({ text: `❌ Tag the user: ${PREFIX}xpeculiar target @user` }); return true; }
            dbSet(`xpeculiar_${chatJid}`, true);
            dbSet(`xpeculiar_target_${chatJid}`, mentioned);
            await react(m.key, '✅');
            await sock.sendMessage(chatJid, {
                text: `⟬⚙︎⟭ ╌╌╌╌ Xᴘᴇᴄᴜʟɪᴀʀ ʟᴏᴄᴋᴇᴅ ╌╌╌╌ ⟬⚙︎⟭\n⌬ sᴛᴀᴛᴜs ⪼  ᴏɴ ✓\n⌬ ᴛᴀʀɢᴇᴛ ⪼  @${mentioned.split('@')[0]} ᴏɴʟʏ\n⌬ ᴛʀɪɢɢᴇʀ ⪼  When they mention *XPeculiar*\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`,
                mentions: [mentioned],
            });
            return true;
        }
        const isOn   = dbGet(`xpeculiar_${chatJid}`) === true;
        const target = dbGet(`xpeculiar_target_${chatJid}`);
        await send({ text: `⟬⚙︎⟭ ╌╌╌╌ Xᴘᴇᴄᴜʟɪᴀʀ sᴛᴀᴛᴜs ╌╌╌╌ ⟬⚙︎⟭\n⌬ sᴛᴀᴛᴜs ⪼  ${isOn ? 'ᴏɴ ✓' : 'ᴏꜰꜰ ✗'}\n⌬ ᴛᴀʀɢᴇᴛ ⪼  ${target === 'all' ? 'Everyone' : target ? '@' + target.split('@')[0] : 'None'}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽` });
        return true;
    }

    return false;
}
