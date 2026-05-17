// commands/group.js — Method 2
import { generateWAMessageContent, generateMessageIDV2 } from '@whiskeysockets/baileys';

const STATUS_COLORS = {
    orange:'#FF5733',green:'#33FF57',blue:'#3357FF',pink:'#FF33F1',
    yellow:'#F1C40F',red:'#E74C3C',purple:'#9B59B6',teal:'#1ABC9C',
    coral:'#FF6B6B',lavender:'#B088F9',mint:'#2ECC71',sky:'#3498DB',
    peach:'#FD79A8',gold:'#F39C12',white:'#FFFFFF',black:'#1A1A1A',
    cyan:'#00BCD4',lime:'#8BC34A',rose:'#E91E8C',navy:'#1565C0',amber:'#FFA000',
};

async function sendGroupStatus(sock, groupJid, storyData) {
    let content;
    if (storyData.message) {
        content = storyData;
    } else {
        content = await generateWAMessageContent(storyData, {
            upload: sock.waUploadToServer,
            logger: undefined,
            mediaCache: undefined,
        });
    }
    const messageId = generateMessageIDV2(sock.user?.id);
    return sock.relayMessage(groupJid, { groupStatusMessageV2: { message: content.message ?? content } }, { messageId });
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

export async function handleGroupCmds(cmd, sock, m, args, downloadMediaMessage, ctx) {
    const { chatJid, send, react, isGroup, quotedMsg, quotedInner, inner, PREFIX } = ctx;

    // ── .tagall ─────────────────────────────────────────────────
    if (cmd === 'tagall' || cmd === 'everyone' || cmd === 'all') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        try {
            const meta     = await sock.groupMetadata(chatJid);
            const mentions = meta.participants.map(p => p.id);
            const extra    = args.join(' ') || 'Attention everyone!';
            const tags     = mentions.map(id => `@${id.split('@')[0]}`).join(' ');
            await sock.sendMessage(chatJid, { text: `*${extra}*\n\n${tags}`, mentions }, { quoted: m });
        } catch (e) { await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .groupinfo ───────────────────────────────────────────────
    if (cmd === 'groupinfo' || cmd === 'ginfo') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        try {
            const meta   = await sock.groupMetadata(chatJid);
            const admins = meta.participants.filter(p => p.admin).map(p => `@${p.id.split('@')[0]}`).join(', ') || 'None';
            await sock.sendMessage(chatJid, {
                text: `⟬⚙︎⟭ ╌╌╌╌ ɢʀᴏᴜᴘ ɪɴꜰᴏ ╌╌╌╌ ⟬⚙︎⟭\n⌬ ɴᴀᴍᴇ    ⪼  ${meta.subject}\n⌬ ᴍᴇᴍʙᴇʀs ⪼  ${meta.participants.length}\n⌬ ᴀᴅᴍɪɴs  ⪼  ${admins}\n⌬ ᴅᴇsᴄ    ⪼  ${meta.desc || 'None'}\n⌬ ᴄʀᴇᴀᴛᴇᴅ ⪼  ${new Date(meta.creation * 1000).toLocaleDateString('en-GB')}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`,
                mentions: meta.participants.filter(p => p.admin).map(p => p.id),
            }, { quoted: m });
        } catch (e) { await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .admins ──────────────────────────────────────────────────
    if (cmd === 'admins' || cmd === 'admin') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        try {
            const meta   = await sock.groupMetadata(chatJid);
            const admins = meta.participants.filter(p => p.admin);
            if (!admins.length) { await send({ text: '❌ No admins found.' }); return true; }
            const list = admins.map((p, i) => `  ╽ ◈ @${p.id.split('@')[0]} ⪼ ${p.admin === 'superadmin' ? 'sᴜᴘᴇʀ' : 'ᴀᴅᴍɪɴ'}`).join('\n');
            await sock.sendMessage(chatJid, {
                text: `⟬⚙︎⟭ ╌╌╌╌ ᴀᴅᴍɪɴs ╌╌╌╌ ⟬⚙︎⟭\n╭────❒\n${list}\n┕──────────────────❒`,
                mentions: admins.map(p => p.id),
            }, { quoted: m });
        } catch (e) { await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .link ────────────────────────────────────────────────────
    if (cmd === 'link' || cmd === 'invite') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        try {
            const code = await sock.groupInviteCode(chatJid);
            await send({ text: `⟬⚙︎⟭ ╌╌╌╌ ɪɴᴠɪᴛᴇ ʟɪɴᴋ ╌╌╌╌ ⟬⚙︎⟭\n⌬ https://chat.whatsapp.com/${code}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽` });
        } catch (e) { await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .revoke ──────────────────────────────────────────────────
    if (cmd === 'revoke') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        await react(m.key, '⏳');
        try {
            const newCode = await sock.groupRevokeInvite(chatJid);
            await react(m.key, '✅');
            await send({ text: `⟬⚙︎⟭ ╌╌╌╌ ʟɪɴᴋ ʀᴇᴠᴏᴋᴇᴅ ╌╌╌╌ ⟬⚙︎⟭\n⌬ ᴏʟᴅ ʟɪɴᴋ ⪼ ɪɴᴠᴀʟɪᴅ\n⌬ ɴᴇᴡ ⪼ https://chat.whatsapp.com/${newCode}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽` });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .kick ────────────────────────────────────────────────────
    if (cmd === 'kick' || cmd === 'remove') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        const mentioned = inner?.extendedTextMessage?.contextInfo?.mentionedJid;
        const target    = mentioned?.[0] || m.message?.extendedTextMessage?.contextInfo?.participant;
        if (!target) { await send({ text: `❌ Tag the person: ${PREFIX}kick @person` }); return true; }
        await react(m.key, '⏳');
        try {
            await sock.groupParticipantsUpdate(chatJid, [target], 'remove');
            await react(m.key, '✅');
            await sock.sendMessage(chatJid, { text: `⌬ @${target.split('@')[0]} removed.`, mentions: [target] });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .promote ─────────────────────────────────────────────────
    if (cmd === 'promote') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        const mentioned = inner?.extendedTextMessage?.contextInfo?.mentionedJid;
        const target    = mentioned?.[0];
        if (!target) { await send({ text: '❌ Tag the person to promote.' }); return true; }
        await react(m.key, '⏳');
        try {
            await sock.groupParticipantsUpdate(chatJid, [target], 'promote');
            await react(m.key, '✅');
            await sock.sendMessage(chatJid, { text: `⌬ @${target.split('@')[0]} is now admin.`, mentions: [target] });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .demote ──────────────────────────────────────────────────
    if (cmd === 'demote') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        const mentioned = inner?.extendedTextMessage?.contextInfo?.mentionedJid;
        const target    = mentioned?.[0];
        if (!target) { await send({ text: '❌ Tag the person to demote.' }); return true; }
        await react(m.key, '⏳');
        try {
            await sock.groupParticipantsUpdate(chatJid, [target], 'demote');
            await react(m.key, '✅');
            await sock.sendMessage(chatJid, { text: `⌬ @${target.split('@')[0]} demoted.`, mentions: [target] });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .mute / .unmute ──────────────────────────────────────────
    if (cmd === 'mute') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        await react(m.key, '⏳');
        try { await sock.groupSettingUpdate(chatJid, 'announcement'); await react(m.key, '✅'); await send({ text: '⌬ Group muted. Only admins can send.' }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }
    if (cmd === 'unmute' || cmd === 'open') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        await react(m.key, '⏳');
        try { await sock.groupSettingUpdate(chatJid, 'not_announcement'); await react(m.key, '✅'); await send({ text: '⌬ Group unmuted. Everyone can send.' }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .lock / .unlock ──────────────────────────────────────────
    if (cmd === 'lock') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        await react(m.key, '⏳');
        try { await sock.groupSettingUpdate(chatJid, 'locked'); await react(m.key, '✅'); await send({ text: '⌬ Group locked. Only admins can edit info.' }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }
    if (cmd === 'unlock') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        await react(m.key, '⏳');
        try { await sock.groupSettingUpdate(chatJid, 'unlocked'); await react(m.key, '✅'); await send({ text: '⌬ Group unlocked. Everyone can edit info.' }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .setname / .setdesc ──────────────────────────────────────
    if (cmd === 'setname' || cmd === 'subject') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        const name = args.join(' ');
        if (!name) { await send({ text: '❌ Usage: .setname New Name' }); return true; }
        await react(m.key, '⏳');
        try { await sock.groupUpdateSubject(chatJid, name); await react(m.key, '✅'); await send({ text: `⌬ Group name: *${name}*` }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }
    if (cmd === 'setdesc' || cmd === 'desc') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        const desc = args.join(' ');
        if (!desc) { await send({ text: '❌ Usage: .setdesc New description' }); return true; }
        await react(m.key, '⏳');
        try { await sock.groupUpdateDescription(chatJid, desc); await react(m.key, '✅'); await send({ text: '⌬ Group description updated.' }); }
        catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .listgroups ──────────────────────────────────────────────
    if (cmd === 'listgroups' || cmd === 'groups' || cmd === 'listgc') {
        await react(m.key, '⏳');
        try {
            const groups = await sock.groupFetchAllParticipating();
            const list   = Object.values(groups).map((g, i) => `${i+1}. *${g.subject}*\n   ⌬ JID: ${g.id}\n   ⌬ Members: ${g.participants.length}`).join('\n\n');
            await react(m.key, '✅');
            const chunks = [];
            for (let i = 0; i < list.length; i += 3500) chunks.push(list.slice(i, i+3500));
            for (const chunk of chunks) await send({ text: chunk });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .gcstory / .togcstatus — group status text ───────────────
    if (cmd === 'gcstory' || cmd === 'togcstatus' || cmd === 'gcstatus') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        if (!args.length) { await send({ text: `❌ Usage: ${PREFIX}gcstory <color> <text>` }); return true; }
        const maybeColor  = args[0].toLowerCase();
        const isColorName = STATUS_COLORS[maybeColor] !== undefined;
        const isHex       = maybeColor.startsWith('#');
        let bgColor, statusText;
        if (isColorName)  { bgColor = STATUS_COLORS[maybeColor]; statusText = args.slice(1).join(' '); }
        else if (isHex)   { bgColor = maybeColor;                statusText = args.slice(1).join(' '); }
        else               { bgColor = STATUS_COLORS.blue;        statusText = args.join(' '); }
        if (!statusText) { await send({ text: '❌ Include some text.' }); return true; }
        await react(m.key, '⏳');
        try {
            await sendGroupStatus(sock, chatJid, { text: statusText, backgroundColor: bgColor, font: 2 });
            await react(m.key, '✅');
            await send({ text: '⌬ Group status posted. Tap the group icon to see the ring.' });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .gcstoryimg ──────────────────────────────────────────────
    if (cmd === 'gcstoryimg' || cmd === 'gcstatusimg') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        if (!quotedMsg || !quotedInner?.imageMessage) { await send({ text: '❌ Reply to an image.' }); return true; }
        await react(m.key, '⏳');
        try {
            const inner = unwrap(quotedMsg);
            const buf   = await downloadMediaMessage({ key: quotedMsg.key, message: inner }, 'buffer', {});
            await sendGroupStatus(sock, chatJid, { image: buf, caption: args.join(' ') || '' });
            await react(m.key, '✅'); await send({ text: '⌬ Image posted to group status.' });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .gcstoryvid ──────────────────────────────────────────────
    if (cmd === 'gcstoryvid' || cmd === 'gcstatusvid') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        if (!quotedMsg || !quotedInner?.videoMessage) { await send({ text: '❌ Reply to a video.' }); return true; }
        await react(m.key, '⏳');
        try {
            const inner = unwrap(quotedMsg);
            const buf   = await downloadMediaMessage({ key: quotedMsg.key, message: inner }, 'buffer', {});
            await sendGroupStatus(sock, chatJid, { video: buf, caption: args.join(' ') || '' });
            await react(m.key, '✅'); await send({ text: '⌬ Video posted to group status.' });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    // ── .gcstoryaud ──────────────────────────────────────────────
    if (cmd === 'gcstoryaud' || cmd === 'gcstatusaud') {
        if (!isGroup) { await send({ text: '❌ Use inside a group!' }); return true; }
        if (!quotedMsg || !quotedInner?.audioMessage) { await send({ text: '❌ Reply to audio.' }); return true; }
        await react(m.key, '⏳');
        try {
            const inner = unwrap(quotedMsg);
            const buf   = await downloadMediaMessage({ key: quotedMsg.key, message: inner }, 'buffer', {});
            await sendGroupStatus(sock, chatJid, { audio: buf, mimetype: 'audio/mp4', ptt: quotedInner.audioMessage?.ptt ?? false });
            await react(m.key, '✅'); await send({ text: '⌬ Audio posted to group status.' });
        } catch (e) { await react(m.key, '❌'); await send({ text: `❌ ${e.message}` }); }
        return true;
    }

    return false;
}
