// commands/media.js — Method 2
import { downloadContentFromMessage } from '@whiskeysockets/baileys';

async function dlStream(msgContent, mediaType) {
    const stream = await downloadContentFromMessage(msgContent, mediaType);
    let buf = Buffer.from([]);
    for await (const chunk of stream) buf = Buffer.concat([buf, chunk]);
    return buf;
}

function mediaTypeOf(m) {
    if (!m) return null;
    if (m.imageMessage) return 'image';
    if (m.videoMessage) return 'video';
    if (m.audioMessage) return 'audio';
    if (m.stickerMessage) return 'sticker';
    if (m.documentMessage) return 'document';
    return null;
}

function unwrap(msg) {
    if (!msg) return null;
    let m = msg.message ?? msg;
    const layers = ['ephemeralMessage','viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension','associatedChildMessage','documentWithCaptionMessage'];
    let changed = true;
    while (changed) {
        changed = false;
        for (const l of layers) {
            if (m?.[l]?.message) { m = m[l].message; changed = true; break; }
        }
    }
    return m;
}

export async function handleMediaCmds(cmd, sock, m, args, downloadMediaMessage, ctx) {
    const { chatJid, send, react, quotedMsg, quotedInner, isGroup, ownerJid } = ctx;

    // ── .vv — reveal view-once ──────────────────────────────────
    if (cmd === 'vv' || cmd === 'viewonce' || cmd === 'vo') {
        try {
            const quoted = m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            if (!quoted) {
                await send({ text: '❌ Reply to a view-once image or video with .vv\n\n_Long-press the view-once → Reply → type .vv_' });
                return true;
            }
            const vOnce = quoted?.viewOnceMessageV2?.message || quoted?.viewOnceMessage?.message || quoted;
            const vImg  = vOnce?.imageMessage;
            const vVid  = vOnce?.videoMessage;
            if (vImg) {
                await react(m.key, '👁');
                const buf = await dlStream(vImg, 'image');
                await sock.sendMessage(chatJid, { image: buf, caption: vImg.caption || '👁 *View Once Unlocked*' }, { quoted: m });
                await react(m.key, '✅');
            } else if (vVid) {
                await react(m.key, '👁');
                const buf = await dlStream(vVid, 'video');
                await sock.sendMessage(chatJid, { video: buf, mimetype: 'video/mp4', caption: vVid.caption || '👁 *View Once Unlocked*' }, { quoted: m });
                await react(m.key, '✅');
            } else {
                await send({ text: '❌ Reply to a *view-once* image or video.' });
            }
        } catch (e) {
            await react(m.key, '❌');
            await send({ text: `❌ Failed: ${e.message}` });
        }
        return true;
    }

    // ── .save — save any media to DM ───────────────────────────
    if (cmd === 'save') {
        if (!quotedMsg) { await send({ text: '⌬ Reply to any message with .save' }); return true; }
        await react(m.key, '⏳');
        const mt = mediaTypeOf(quotedInner);
        if (!mt) {
            const qText = (quotedInner?.conversation || quotedInner?.extendedTextMessage?.text || '').trim();
            if (qText) {
                await sock.sendMessage(ownerJid, { text: `⌬ Saved text\n⌬ From: ${isGroup ? 'Group' : 'DM'}\n\n${qText}` });
                await react(m.key, '✅');
                await send({ text: '⌬ Text saved to your DM.' });
            } else {
                await react(m.key, '❌');
                await send({ text: '❌ Nothing to save.' });
            }
            return true;
        }
        try {
            const inner = unwrap(quotedMsg);
            const obj   = { key: quotedMsg.key, message: inner };
            const buf   = await downloadMediaMessage(obj, 'buffer', {});
            const cap   = `⌬ Saved ${mt} | From: ${isGroup ? 'Group' : 'DM'}`;
            if (mt === 'image')    await sock.sendMessage(ownerJid, { image: buf, caption: cap });
            else if (mt === 'video')    await sock.sendMessage(ownerJid, { video: buf, caption: cap, gifPlayback: false });
            else if (mt === 'audio')    await sock.sendMessage(ownerJid, { audio: buf, mimetype: 'audio/mp4', ptt: quotedInner.audioMessage?.ptt ?? false });
            else if (mt === 'sticker')  await sock.sendMessage(ownerJid, { sticker: buf });
            else if (mt === 'document') await sock.sendMessage(ownerJid, { document: buf, mimetype: quotedInner.documentMessage?.mimetype || 'application/octet-stream', fileName: quotedInner.documentMessage?.fileName || 'file' });
            await react(m.key, '✅');
            await send({ text: `⌬ ${mt} saved to your DM.` });
        } catch (e) {
            await react(m.key, '❌');
            await send({ text: `❌ Save failed: ${e.message}` });
        }
        return true;
    }

    // ── .sticker — convert image to WebP sticker ───────────────
    if (cmd === 'sticker' || cmd === 's' || cmd === 'stiker') {
        if (!quotedMsg) { await send({ text: '❌ Reply to an image with .sticker' }); return true; }
        const mt = mediaTypeOf(quotedInner);
        if (mt !== 'image' && mt !== 'video') { await send({ text: '❌ Only image can be converted to sticker.' }); return true; }
        await react(m.key, '⏳');
        try {
            const inner = unwrap(quotedMsg);
            const obj   = { key: quotedMsg.key, message: inner };
            const buf   = await downloadMediaMessage(obj, 'buffer', {});
            let webpBuf = buf;
            try {
                const { default: sharp } = await import('sharp');
                webpBuf = await sharp(buf)
                    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
                    .webp({ quality: 80 })
                    .toBuffer();
            } catch (sharpErr) {
                console.log('[STICKER] sharp failed, using raw buffer:', sharpErr.message);
            }
            await sock.sendMessage(chatJid, { sticker: webpBuf }, { quoted: m });
            await react(m.key, '✅');
        } catch (e) {
            await react(m.key, '❌');
            await send({ text: `❌ Sticker failed: ${e.message}` });
        }
        return true;
    }

    // ── .gen — AI image generation ─────────────────────────────
    if (cmd === 'gen' || cmd === 'imagine' || cmd === 'generate') {
        const prompt = args.join(' ');
        if (!prompt) { await send({ text: '❌ Usage: .gen <description of image>' }); return true; }
        await react(m.key, '🎨');
        await send({ text: `⌬ Generating: _${prompt}_\n⌬ Please wait…` });
        const caption = `⌬ ᴠᴇʀᴛᴇx ᴀɪ ɢᴇɴ\n⌬ ᴘʀᴏᴍᴘᴛ: ${prompt}`;
        const seed    = Math.floor(Math.random() * 999999);
        const endpoints = [
            async () => {
                const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?model=flux&width=1024&height=1024&seed=${seed}&nologo=true`;
                const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/120.0' }, signal: AbortSignal.timeout(30000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const ct = res.headers.get('content-type') || '';
                if (!ct.includes('image')) throw new Error('Not an image');
                const buf = Buffer.from(await res.arrayBuffer());
                if (buf.length < 2000) throw new Error('Buffer too small');
                return { buf, model: 'ꜰʟᴜx' };
            },
            async () => {
                const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?model=turbo&seed=${seed}&nologo=true`;
                const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/120.0' }, signal: AbortSignal.timeout(30000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const ct = res.headers.get('content-type') || '';
                if (!ct.includes('image')) throw new Error('Not an image');
                const buf = Buffer.from(await res.arrayBuffer());
                if (buf.length < 2000) throw new Error('Buffer too small');
                return { buf, model: 'ᴛᴜʀʙᴏ' };
            },
            async () => {
                const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?nologo=true&seed=${seed}`;
                const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(45000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const buf = Buffer.from(await res.arrayBuffer());
                if (buf.length < 2000) throw new Error('Buffer too small');
                return { buf, model: 'sᴅ' };
            },
        ];
        let sent = false;
        for (const ep of endpoints) {
            try {
                const { buf, model } = await ep();
                await sock.sendMessage(chatJid, { image: buf, caption: `${caption}\n⌬ ᴍᴏᴅᴇʟ: ${model}`, mimetype: 'image/jpeg' }, { quoted: m });
                await react(m.key, '✨');
                sent = true;
                break;
            } catch (e) { console.log('[GEN] endpoint failed:', e.message); }
        }
        if (!sent) {
            await react(m.key, '❌');
            await send({ text: '❌ All generators are down right now. Try again in a moment.' });
        }
        return true;
    }

    // ── .search — image search ─────────────────────────────────
    if (cmd === 'search' || cmd === 'img' || cmd === 'find') {
        let count = parseInt(args[0]);
        let query;
        if (!isNaN(count) && count > 0) { query = args.slice(1).join(' '); if (count > 5) count = 5; }
        else { count = 1; query = args.join(' '); }
        if (!query) { await send({ text: '❌ Usage: .search <query> or .search 3 <query>' }); return true; }
        await react(m.key, '🔎');
        try {
            const res  = await fetch(`https://api.fdci.se/sosmed/rep.php?gambar=${encodeURIComponent(query)}`);
            const data = await res.json();
            if (!data?.length) throw new Error('No results');
            let sentCount = 0;
            for (const url of data.slice(0, count)) {
                try {
                    const r   = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                    if (!r.ok) continue;
                    const buf = Buffer.from(await r.arrayBuffer());
                    if (buf.length < 500) continue;
                    await sock.sendMessage(chatJid, { image: buf, caption: `⌬ ᴠᴇʀᴛᴇx sᴇᴀʀᴄʜ: ${query}` }, { quoted: m });
                    sentCount++;
                    await new Promise(r => setTimeout(r, 500));
                } catch { /* skip */ }
            }
            if (!sentCount) throw new Error('All images failed to load');
            await react(m.key, '✅');
        } catch (e) {
            await react(m.key, '❌');
            await send({ text: `❌ Search failed: ${e.message}` });
        }
        return true;
    }

    return false;
}
