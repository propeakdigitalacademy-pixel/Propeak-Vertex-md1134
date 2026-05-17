// commands/owner.js — Method 2
function unwrap(msg) {
    if (!msg) return null;
    let m = msg.message ?? msg;
    const layers = ['ephemeralMessage','viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension','associatedChildMessage','documentWithCaptionMessage'];
    let changed = true;
    while (changed) { changed = false; for (const l of layers) { if (m?.[l]?.message) { m = m[l].message; changed = true; break; } } }
    return m;
}
function mediaTypeOf(m) {
    if (!m) return null;
    if (m.imageMessage) return 'image'; if (m.videoMessage) return 'video';
    if (m.audioMessage) return 'audio'; if (m.stickerMessage) return 'sticker';
    if (m.documentMessage) return 'document'; return null;
}

export async function handleOwnerCmds(cmd, sock, m, args, downloadMediaMessage, ctx) {
    const { chatJid, send, react, isGroup, quotedMsg, quotedInner, ownerJid, PREFIX, getPairingCode, dbSet, setPrefix } = ctx;

    // ── .pair ───────────────────────────────────────────────────
    if (cmd === 'pair') {
        const target = args.join('').replace(/\D/g, '');
        if (!target || target.length < 10) {
            await send({ text: `┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓\n┃    ⌬ ᴜsᴀɢᴇ ᴘʀᴏᴛᴏᴄᴏʟ ⌬    ┃\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛\n⌬ ᴄᴏᴍᴍᴀɴᴅ: ${PREFIX}pair <number>\n⌬ ᴇxᴀᴍᴘʟᴇ: ${PREFIX}pair 2348156833026` });
            return true;
        }
        await react(m.key, '⏳');
        try {
            const code = await getPairingCode(target);
            await react(m.key, '✅');
            await send({ text: `┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓\n┃    ⌬ ᴠᴇʀᴛᴇx ᴘᴀɪʀɪɴɢ ⌬    ┃\n┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛\n\n⌬ 🔑 *ɴᴜᴍʙᴇʀ:* +${target}\n⌬ 🗝️ *ᴄᴏᴅᴇ:* *${code}*\n⌬ ⏰ *ᴇxᴘɪʀᴇs:* 1 Minute\n⌬ ⚙️ *sᴛᴀᴛᴜs:* Active\n\n⌬ ᴄᴏᴘʏ ᴛʜᴇ ᴄᴏᴅᴇ ʙᴇʟᴏᴡ ↓` });
            await new Promise(r => setTimeout(r, 700));
            await send({ text: code });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ Failed: ${e.message}` }); }
        return true;
    }

    // ── .whois ──────────────────────────────────────────────────
    if (cmd === 'whois' || cmd === 'checkuser') {
        const target = args[0]?.replace(/\D/g, '');
        if (!target) { await send({ text: '❌ Usage: .whois <number>' }); return true; }
        await react(m.key, '⏳');
        try {
            const jidTarget = `${target}@s.whatsapp.net`;
            const [exists]  = await sock.onWhatsApp(target);
            if (!exists?.exists) { await send({ text: `❌ +${target} is not on WhatsApp.` }); return true; }
            let bio = 'Hidden';
            try { const s = await sock.fetchStatus(jidTarget); bio = s?.status || 'No bio'; } catch { /* ignore */ }
            let account = 'Personal';
            try { const bp = await sock.getBusinessProfile(jidTarget); if (bp?.name) account = `Business: ${bp.name}`; } catch { /* ignore */ }
            await react(m.key, '✅');
            await send({ text: `⟬⚙︎⟭ ╌╌╌╌ ᴡʜᴏɪs ╌╌╌╌ ⟬⚙︎⟭\n⌬ ɴᴜᴍʙᴇʀ  ⪼  +${target}\n⌬ ᴊɪᴅ     ⪼  ${jidTarget}\n⌬ ʙɪᴏ     ⪼  ${bio}\n⌬ ᴀᴄᴄᴏᴜɴᴛ ⪼  ${account}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽` });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .broadcast ──────────────────────────────────────────────
    if (cmd === 'broadcast' || cmd === 'bc') {
        const bMsg = args.join(' ');
        if (!bMsg) { await send({ text: '❌ Usage: .broadcast <message>' }); return true; }
        await react(m.key, '⏳');
        try {
            const groups = await sock.groupFetchAllParticipating();
            const gids   = Object.keys(groups);
            let sent = 0;
            for (const gid of gids) {
                try { await sock.sendMessage(gid, { text: bMsg }); sent++; await new Promise(r => setTimeout(r, 500)); } catch { /* skip */ }
            }
            await react(m.key, '✅');
            await send({ text: `⌬ Broadcast sent to ${sent}/${gids.length} groups.` });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .poststatus ─────────────────────────────────────────────
    if (cmd === 'poststatus' || cmd === 'pstatus') {
        const statusText = args.join(' ');
        if (!statusText && !quotedMsg) { await send({ text: '❌ Usage: .poststatus <text> or reply to media' }); return true; }
        await react(m.key, '⏳');
        try {
            if (quotedMsg && quotedInner) {
                const mt  = mediaTypeOf(quotedInner);
                const buf = await downloadMediaMessage({ key: quotedMsg.key, message: unwrap(quotedMsg) }, 'buffer', {});
                if (mt === 'image')      await sock.sendMessage('status@broadcast', { image: buf, caption: statusText || '' });
                else if (mt === 'video') await sock.sendMessage('status@broadcast', { video: buf, caption: statusText || '' });
                else                     await sock.sendMessage('status@broadcast', { text: statusText });
            } else {
                await sock.sendMessage('status@broadcast', { text: statusText });
            }
            await react(m.key, '✅'); await send({ text: '⌬ Posted to your status.' });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .setbio ─────────────────────────────────────────────────
    if (cmd === 'setbio') {
        const bio = args.join(' ');
        if (!bio) { await send({ text: '❌ Usage: .setbio <text>' }); return true; }
        try { await sock.updateProfileStatus(bio); await react(m.key, '✅'); await send({ text: '⌬ Bio updated.' }); }
        catch (e) { await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .delete / .del ──────────────────────────────────────────
    if (cmd === 'delete' || cmd === 'del') {
        if (!quotedMsg) { await send({ text: '❌ Reply to the message to delete.' }); return true; }
        await react(m.key, '⏳');
        try { await sock.sendMessage(chatJid, { delete: quotedMsg.key }); await react(m.key, '✅'); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .forward ────────────────────────────────────────────────
    if (cmd === 'forward') {
        if (!quotedMsg) { await send({ text: '❌ Reply to the message to forward.' }); return true; }
        await react(m.key, '⏳');
        try { await sock.sendMessage(ownerJid, { forward: quotedMsg, force: true }); await react(m.key, '✅'); await send({ text: '⌬ Forwarded to your DM.' }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .setprefix ──────────────────────────────────────────────
    if (cmd === 'setprefix') {
        const np = args[0];
        if (!np || np.length > 3) { await send({ text: '❌ Usage: .setprefix <symbol>' }); return true; }
        setPrefix(np);
        dbSet('prefix', np);
        await react(m.key, '✅');
        await send({ text: `✅ Prefix changed to: *${np}*` });
        return true;
    }

    return false;
}
