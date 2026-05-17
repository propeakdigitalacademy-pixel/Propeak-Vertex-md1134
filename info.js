// commands/info.js — Method 2
const STATUS_COLORS = {
    orange:'#FF5733',green:'#33FF57',blue:'#3357FF',pink:'#FF33F1',
    yellow:'#F1C40F',red:'#E74C3C',purple:'#9B59B6',teal:'#1ABC9C',
    coral:'#FF6B6B',lavender:'#B088F9',mint:'#2ECC71',sky:'#3498DB',
    peach:'#FD79A8',gold:'#F39C12',white:'#FFFFFF',black:'#1A1A1A',
    cyan:'#00BCD4',lime:'#8BC34A',rose:'#E91E8C',navy:'#1565C0',amber:'#FFA000',
};
function nowDT(){
    const n=new Date();
    const day=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][n.getDay()];
    return{day,date:n.toLocaleDateString('en-GB'),time:n.toLocaleTimeString('en-GB',{hour12:false})};
}
export async function handleInfoCmds(cmd,sock,m,args,downloadMediaMessage,ctx){
    const{chatJid,send,formatUptime,OWNER_NUMBER,BOT_NAME,BOT_AUTHOR,PREFIX}=ctx;

    if(cmd==='ping'||cmd==='speed'){
        const t=Date.now();
        const sent=await send({text:'⌬ Pinging…'});
        const ms=Date.now()-t;
        if(sent)await sock.sendMessage(chatJid,{text:`⟬⚙︎⟭ ╌╌╌╌╌╌╌╌ ᴘᴏɴɢ ╌╌╌╌╌╌╌╌ ⟬⚙︎⟭\n⌬ sᴛᴀᴛᴜs ⪼  ᴏɴʟɪɴᴇ ✓\n⌬ sᴘᴇᴇᴅ  ⪼  ${ms}ms\n⌬ ᴜᴘᴛɪᴍᴇ ⪼  ${formatUptime()}\n⌬ ᴘʀᴇꜰɪx  ⪼  ${PREFIX}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`,edit:sent.key});
        return true;
    }
    if(cmd==='alive'){
        await send({text:`⟬⚙︎⟭ ╌╌╌╌ sʏsᴛᴇᴍ ᴄʜᴇᴄᴋ ╌╌╌╌ ⟬⚙︎⟭\n⌬ sᴛᴀᴛᴜs  ⪼  ᴀʟɪᴠᴇ ✓\n⌬ ᴜᴘᴛɪᴍᴇ  ⪼  ${formatUptime()}\n⌬ sᴇʀᴠɪɴɢ ⪼  ${OWNER_NUMBER}\n⌬ ᴀɪ      ⪼  ᴠᴇʀᴛᴇx ᴏᴠᴇʀʟᴏʀᴅ\n⌬ ᴘʀᴇꜰɪx  ⪼  ${PREFIX}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`});
        return true;
    }
    if(cmd==='uptime'){
        const{day,date,time}=nowDT();
        await send({text:`⟬⚙︎⟭ ╌╌╌╌╌ ᴜᴘᴛɪᴍᴇ ╌╌╌╌╌ ⟬⚙︎⟭\n⌬ ᴏɴʟɪɴᴇ ⪼  ${formatUptime()}\n⌬ ᴛɪᴍᴇ   ⪼  ${time}\n⌬ ᴅᴀᴛᴇ   ⪼  ${day}, ${date}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`});
        return true;
    }
    if(cmd==='info'){
        const{day,date,time}=nowDT();
        await send({text:`⟬⚙︎⟭ ╌╌╌╌ ʙᴏᴛ ɪɴꜰᴏ ╌╌╌╌ ⟬⚙︎⟭\n⌬ ɴᴀᴍᴇ    ⪼  ${BOT_NAME}\n⌬ ᴀᴜᴛʜᴏʀ  ⪼  ${BOT_AUTHOR}\n⌬ ᴏᴡɴᴇʀ   ⪼  ${OWNER_NUMBER}\n⌬ ᴜᴘᴛɪᴍᴇ  ⪼  ${formatUptime()}\n⌬ ᴛɪᴍᴇ    ⪼  ${time}\n⌬ ᴅᴀᴛᴇ    ⪼  ${day}, ${date}\n⌬ ʟɪʙ     ⪼  @ᴡʜɪsᴋᴇʏsᴏᴄᴋᴇᴛs/ʙᴀɪʟᴇʏs\n⌬ ᴘʀᴇꜰɪx  ⪼  ${PREFIX}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`});
        return true;
    }
    if(cmd==='owner'){
        await send({text:`⟬⚙︎⟭ ╌╌╌╌ ᴏᴡɴᴇʀ ╌╌╌╌ ⟬⚙︎⟭\n⌬ ɴᴀᴍᴇ   ⪼  ${BOT_AUTHOR}\n⌬ ɴᴜᴍʙᴇʀ ⪼  ${OWNER_NUMBER}\n⌬ ʙᴏᴛ    ⪼  ${BOT_NAME}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`});
        return true;
    }
    if(cmd==='time'){
        const{day,date,time}=nowDT();
        await send({text:`⟬⚙︎⟭ ╌╌╌╌ ᴛɪᴍᴇ ╌╌╌╌ ⟬⚙︎⟭\n⌬ ᴛɪᴍᴇ ⪼  ${time}\n⌬ ᴅᴀᴛᴇ ⪼  ${date}\n⌬ ᴅᴀʏ  ⪼  ${day}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽`});
        return true;
    }
    if(cmd==='colors'){
        const list=Object.entries(STATUS_COLORS).map(([n,h])=>`  ╽ ◈ *${n}* ⪼ \`${h}\``).join('\n');
        await send({text:`⟬⚙︎⟭ ╌╌╌╌ sᴛᴀᴛᴜs ᴄᴏʟᴏʀs ╌╌╌╌ ⟬⚙︎⟭\n${list}\n⚙︎⎯⎯⎯⎯⎯⎯⎯⎯⎯⧼⎔⧽\n_Use: ${PREFIX}gcstory <color> <text>_`});
        return true;
    }
    return false;
}
