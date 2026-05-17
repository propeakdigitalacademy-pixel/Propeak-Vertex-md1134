// commands/tiktok.js — Method 2
export async function handleTiktokCmds(cmd, sock, m, args, downloadMediaMessage, ctx) {
    const { chatJid, send, react } = ctx;

    if (cmd === 'tiktok' || cmd === 'tt' || cmd === 'tik') {
        const url = args[0];
        if (!url || !url.includes('tiktok.com')) {
            await send({ text: '❌ Usage: .tiktok <tiktok url>' });
            return true;
        }
        await react(m.key, '⏳');
        try {
            const res  = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`);
            const data = await res.json();
            if (!data?.data?.play) throw new Error('No video URL');
            const vidRes = await fetch(data.data.play);
            const buf    = Buffer.from(await vidRes.arrayBuffer());
            await sock.sendMessage(chatJid, {
                video: buf, mimetype: 'video/mp4',
                caption: `⌬ ᴛɪᴋᴛᴏᴋ\n⌬ ${data.data.title || ''}\n⌬ @${data.data.author?.nickname || ''}`,
            }, { quoted: m });
            await react(m.key, '✅');
        } catch (e) {
            await react(m.key, '❌');
            await send({ text: `❌ Download failed: ${e.message}` });
        }
        return true;
    }

    if (cmd === 'tiktokmp3' || cmd === 'ttmp3') {
        const url = args[0];
        if (!url || !url.includes('tiktok.com')) {
            await send({ text: '❌ Usage: .tiktokmp3 <tiktok url>' });
            return true;
        }
        await react(m.key, '⏳');
        try {
            const res  = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`);
            const data = await res.json();
            if (!data?.data?.music) throw new Error('No audio URL');
            const audRes = await fetch(data.data.music);
            const buf    = Buffer.from(await audRes.arrayBuffer());
            await sock.sendMessage(chatJid, { audio: buf, mimetype: 'audio/mp4', ptt: false }, { quoted: m });
            await send({ text: `⌬ ᴛɪᴋᴛᴏᴋ ᴀᴜᴅɪᴏ\n⌬ ${data.data.music_info?.title || ''}` });
            await react(m.key, '✅');
        } catch (e) {
            await react(m.key, '❌');
            await send({ text: `❌ Failed: ${e.message}` });
        }
        return true;
    }

    return false;
}
