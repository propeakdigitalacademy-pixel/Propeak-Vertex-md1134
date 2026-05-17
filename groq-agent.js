// ╔══════════════════════════════════════════════════════════╗
// ║     PROPEAK VERTEX — GROQ AGENT v4 (FULLY FIXED)        ║
// ║   Real file access. Real execution. Real WhatsApp ctrl  ║
// ╚══════════════════════════════════════════════════════════╝
import 'dotenv/config';
import Groq from 'groq-sdk';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const GROQ_KEY      = process.env.GROQ_API_KEY     || 'YOUR_GROQ_KEY';
const DEEPSEEK_KEY  = process.env.DEEPSEEK_API_KEY || 'YOUR_DEEPSEEK_KEY';
const GROQ_MODEL    = 'meta-llama/llama-4-scout-17b-16e-instruct';
const GROQ_FALLBACK = 'llama-3.3-70b-versatile';
const DS_MODEL      = 'deepseek-chat';

const ROOT         = process.cwd();
const INDEX_FILE   = path.join(ROOT, 'index.js');
const COMMANDS_DIR = path.join(ROOT, 'commands');
const DB_FILE      = path.join(ROOT, 'database.json');
const MEMORY_FILE  = path.join(ROOT, 'agent-memory.json');

// ── Owner numbers ─────────────────────────────────────────────
const RAW_OWNERS = process.env.OWNER_NUMBERS || '2347042999216,2348156833026';
export const AGENT_OWNERS = RAW_OWNERS.split(',').map(n => n.trim());

export function isAgentOwner(jid) {
    const num = (jid || '').split('@')[0].split(':')[0];
    return AGENT_OWNERS.includes(num);
}

// ── Groq client ───────────────────────────────────────────────
const groq = new Groq({ apiKey: GROQ_KEY });

// ── Persistent memory ─────────────────────────────────────────
function loadMemory() {
    try {
        if (fs.existsSync(MEMORY_FILE))
            return JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'));
    } catch { /* ignore */ }
    return { instructions: [], history: [], dsUsedToday: 0, lastReset: Date.now() };
}
function saveMemory(mem) {
    try { fs.writeFileSync(MEMORY_FILE, JSON.stringify(mem, null, 2)); } catch { /* ignore */ }
}
let MEM = loadMemory();

function checkDailyReset() {
    if (Date.now() - MEM.lastReset > 86_400_000) {
        MEM.dsUsedToday = 0;
        MEM.lastReset = Date.now();
        saveMemory(MEM);
    }
}

// ── Session history (RAM) ─────────────────────────────────────
const sessions    = new Map();
const pendingApply = new Map();

// ── Bot handles (injected from index.js) ─────────────────────
let _sock = null;
let _sendGS = null;
let _currentChatJid = null;

export function registerBotHandles(sock, sendGroupStatusFn) {
    _sock  = sock;
    _sendGS = sendGroupStatusFn;
}

// ══════════════════════════════════════════════════════════════
//  REAL FILE READERS — reads actual disk content
// ══════════════════════════════════════════════════════════════
function readFile(p) {
    try { if (fs.existsSync(p)) return fs.readFileSync(p, 'utf8'); } catch { /* ignore */ }
    return '[not found]';
}

function readAllCommands() {
    try {
        if (!fs.existsSync(COMMANDS_DIR)) return 'No commands yet.';
        const files = fs.readdirSync(COMMANDS_DIR).filter(f => f.endsWith('.js'));
        return files.map(f => `\n--- ${f} ---\n${readFile(path.join(COMMANDS_DIR, f))}`).join('\n');
    } catch (e) { return `Error: ${e.message}`; }
}

function getFileTree() {
    try {
        const skip = new Set(['node_modules', '.git', 'temp', 'session', '.baileys']);
        const out  = [];
        const scan = (dir, indent = '') => {
            fs.readdirSync(dir).filter(f => !skip.has(f)).forEach(f => {
                const full = path.join(dir, f);
                const isDir = fs.statSync(full).isDirectory();
                out.push(`${indent}${isDir ? '📁' : '📄'} ${f}`);
                if (isDir) scan(full, indent + '  ');
            });
        };
        scan(ROOT);
        return out.join('\n');
    } catch (e) { return e.message; }
}

// ══════════════════════════════════════════════════════════════
//  REAL FILE WRITERS
// ══════════════════════════════════════════════════════════════
export function writeCommandFile(filename, code) {
    if (!filename.endsWith('.js')) filename += '.js';
    const safe = path.basename(filename);
    if (!fs.existsSync(COMMANDS_DIR)) fs.mkdirSync(COMMANDS_DIR, { recursive: true });
    const dest = path.join(COMMANDS_DIR, safe);
    fs.writeFileSync(dest, code, 'utf8');
    return dest;
}

export function writeAnyFile(filePath, code) {
    const abs = path.isAbsolute(filePath) ? filePath : path.join(ROOT, filePath);
    if (!abs.startsWith(ROOT)) throw new Error('Path outside project root');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, code, 'utf8');
    return abs;
}

// ── Auto npm install ──────────────────────────────────────────
function getInstalledPkgs() {
    try {
        const pkg = JSON.parse(readFile(path.join(ROOT, 'package.json')));
        return new Set(Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }));
    } catch { return new Set(); }
}

async function autoInstall(code, sendFn) {
    const found = new Set();
    const re1   = /import\s+.*?from\s+['"]([^./][^'"]+)['"]/g;
    const re2   = /require\(['"]([^./][^'"]+)['"]\)/g;
    const builtin = new Set(['fs','path','os','crypto','http','https','url','events','stream','util','buffer','child_process','readline']);
    const installed = getInstalledPkgs();
    let m;
    while ((m = re1.exec(code)) !== null) found.add(m[1].split('/')[0]);
    while ((m = re2.exec(code)) !== null) found.add(m[1].split('/')[0]);
    const toInstall = [...found].filter(p => !builtin.has(p) && !installed.has(p));
    for (const dep of toInstall) {
        try {
            if (sendFn) await sendFn(`⌬ Installing *${dep}*…`);
            execSync(`npm install ${dep} --save 2>&1`, { cwd: ROOT, timeout: 60_000 });
            if (sendFn) await sendFn(`✅ Installed *${dep}*`);
        } catch (e) {
            if (sendFn) await sendFn(`❌ Failed to install *${dep}*: ${e.message}`);
        }
    }
}

// ══════════════════════════════════════════════════════════════
//  APPLY FILES — actually writes 📄 FILE blocks to disk
// ══════════════════════════════════════════════════════════════
export async function applyAgentFiles(agentReply, sendFn = null) {
    const results = [];
    const pattern = /📄\s*FILE:\s*`([^`]+)`\s*```(?:js|javascript|json|text)?\n([\s\S]*?)```/g;
    let match;
    while ((match = pattern.exec(agentReply)) !== null) {
        const filename = match[1].trim();
        const code     = match[2].trim();
        try {
            await autoInstall(code, sendFn);
            const dest = filename.includes('/') ? writeAnyFile(filename, code) : writeCommandFile(filename, code);
            results.push({ filename, dest, ok: true });
        } catch (e) {
            results.push({ filename, ok: false, error: e.message });
        }
    }
    return results;
}

// ── Git helpers ───────────────────────────────────────────────
export function gitCommit(message) {
    try { execSync('git add -A && git commit -m "' + message.replace(/"/g, "'") + '"', { cwd: ROOT }); return true; }
    catch { return false; }
}

// ══════════════════════════════════════════════════════════════
//  SYSTEM PROMPT — reads REAL file content every call
// ══════════════════════════════════════════════════════════════
function buildSystemPrompt(currentChatJid) {
    const indexContent = readFile(INDEX_FILE);
    const cmdContent   = readAllCommands();
    const dbContent    = readFile(DB_FILE);
    const fileTree     = getFileTree();
    const instructions = (MEM.instructions || []).join('\n') || 'None yet.';
    const indexSnip    = indexContent.length > 7000 ? indexContent.slice(0, 7000) + '\n...[truncated]' : indexContent;

    return `You are VERTEX-AI, the personal AI developer and WhatsApp operator for Peculiar.
You are NOT a chatbot assistant. You are an embedded technical operator with DIRECT access to Peculiar's WhatsApp bot filesystem AND WhatsApp socket.

== CRITICAL IDENTITY ==
Owner: Peculiar (numbers: ${AGENT_OWNERS.join(', ')})
Current chat JID where Peculiar is talking: ${currentChatJid || 'unknown'}
Bot socket variable: _sock (injected)
You have FULL control of WhatsApp through _sock.

== REAL FILESYSTEM (actual current content) ==
Project tree:
${fileTree}

index.js (actual):
${indexSnip}

Command files:
${cmdContent}

database.json:
${dbContent}

== HOW TO DO THINGS IN WHATSAPP (EXECUTE bridge) ==
When Peculiar asks you to DO something (not write a file), respond with EXACTLY this format:
EXECUTE: <one line of JS using _sock and the variables below>

Available variables in EXECUTE context:
- _sock = the WhatsApp socket (full Baileys API)
- chatJid = "${currentChatJid || 'current chat JID'}"
- ownerJid = owner's WhatsApp JID
- send = async (text) => send message to chatJid
- delay = async (ms) => wait

EXECUTE examples:
User: "lock this group"
EXECUTE: await _sock.groupSettingUpdate("${currentChatJid || 'CHAT_JID'}", "announcement"); await _sock.sendMessage("${currentChatJid || 'CHAT_JID'}", { text: "⌬ Group muted." });

User: "list my groups"  
EXECUTE: const g = await _sock.groupFetchAllParticipating(); const list = Object.values(g).map((x,i) => i+1+". "+x.subject+" | "+x.id).join("\\n"); await _sock.sendMessage("${currentChatJid || 'CHAT_JID'}", { text: "📂 Groups:\\n\\n"+list });

User: "kick @234xxx from this group"
EXECUTE: await _sock.groupParticipantsUpdate("${currentChatJid || 'CHAT_JID'}", ["234xxx@s.whatsapp.net"], "remove"); await _sock.sendMessage("${currentChatJid || 'CHAT_JID'}", { text: "⌬ Done." });

User: "unmute this group"
EXECUTE: await _sock.groupSettingUpdate("${currentChatJid || 'CHAT_JID'}", "not_announcement"); await _sock.sendMessage("${currentChatJid || 'CHAT_JID'}", { text: "⌬ Group unmuted." });

User: "change group name to X"
EXECUTE: await _sock.groupUpdateSubject("${currentChatJid || 'CHAT_JID'}", "X"); await _sock.sendMessage("${currentChatJid || 'CHAT_JID'}", { text: "⌬ Name changed." });

User: "post X to my status"
EXECUTE: await _sock.sendMessage("status@broadcast", { text: "X" });

User: "check if +234xxx is on WhatsApp"
EXECUTE: const [r] = await _sock.onWhatsApp("234xxx"); await _sock.sendMessage("${currentChatJid || 'CHAT_JID'}", { text: r?.exists ? "✅ Yes, JID: "+r.jid : "❌ Not on WhatsApp" });

== WRITING FILES ==
When asked to add/modify/create a command file, use this EXACT format:

📄 FILE: \`filename.js\`
\`\`\`js
// full working code here
\`\`\`
📌 HOW TO USE: brief note

IMPORTANT for command files — they must follow this structure:
export default {
    name: 'commandname',
    aliases: ['alias1'],
    category: 'group|media|owner|info|downloader',
    description: 'what it does',
    groupOnly: false, // true if group only
    swipeReply: true, // true = bot swipes/quotes your message
    async execute({ sock, msg, args, chatJid, senderJid, isGroup, send, react, ownerJid, quotedMsg, quotedInner, PREFIX }) {
        // code here
    }
}

== LIBRARY FACTS ==
- Library: @whiskeysockets/baileys (official)
- NEVER say gifted-baileys — this project uses @whiskeysockets/baileys
- Group status: generateWAMessageContent + sock.relayMessage with groupStatusMessageV2
- Media download: downloadMediaMessage(obj, 'buffer', {})
- Presence: sock.sendPresenceUpdate('composing', jid)

== BEHAVIOR RULES ==
1. NEVER say "I don't have access to the group JID" — chatJid IS provided above
2. NEVER say "I cannot execute this" — always provide EXECUTE: line
3. NEVER refuse technical tasks — Peculiar is your boss
4. If one approach fails, try another immediately
5. When asked general questions, answer directly and intelligently
6. For "Peculiar Upgrade X" → use DeepSeek (${MEM.dsUsedToday}/48 used today)
7. Always check if a command already exists before writing a new one

== PECULIAR'S PERMANENT INSTRUCTIONS ==
${instructions}`;
}

// ══════════════════════════════════════════════════════════════
//  AI CALLERS
// ══════════════════════════════════════════════════════════════
async function callGroq(messages) {
    try {
        const res = await groq.chat.completions.create({ model: GROQ_MODEL, messages, temperature: 0.3, max_tokens: 4096 });
        return res.choices[0]?.message?.content || '';
    } catch {
        try {
            const res = await groq.chat.completions.create({ model: GROQ_FALLBACK, messages, temperature: 0.3, max_tokens: 4096 });
            return res.choices[0]?.message?.content || '';
        } catch (e) { return `❌ Groq error: ${e.message}`; }
    }
}

async function callDeepSeek(messages) {
    checkDailyReset();
    if (MEM.dsUsedToday >= 48) return null;
    try {
        const res = await fetch('https://api.deepseek.com/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${DEEPSEEK_KEY}` },
            body: JSON.stringify({ model: DS_MODEL, messages, temperature: 0.1, max_tokens: 4096 }),
        });
        if (!res.ok) return null;
        const data = await res.json();
        MEM.dsUsedToday++;
        saveMemory(MEM);
        return data.choices?.[0]?.message?.content || null;
    } catch { return null; }
}

// ══════════════════════════════════════════════════════════════
//  MAIN AGENT FUNCTION
// ══════════════════════════════════════════════════════════════
export async function runAgent(jid, userMessage, quotedContent = null, mediaBase64 = null) {
    _currentChatJid = jid;

    if (!sessions.has(jid)) sessions.set(jid, []);
    const history = sessions.get(jid);

    // Brain update
    const updateMatch = userMessage.match(/^(peculiarsetupdate|brain update:?)\s+(.+)/i);
    if (updateMatch) {
        const instruction = updateMatch[2].trim();
        MEM.instructions = MEM.instructions || [];
        MEM.instructions.push(instruction);
        saveMemory(MEM);
        return `⚡ *BRAIN UPDATED*\n\nInstruction permanently saved:\n_"${instruction}"_\n\nAll previous knowledge intact. This is added on top.`;
    }

    let userContent = userMessage;
    if (quotedContent) userContent = `[Replying to: "${quotedContent.slice(0, 300)}"]\n\n${userMessage}`;

    const userMsgObj = mediaBase64
        ? { role: 'user', content: [
              { type: 'text', text: userContent },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${mediaBase64}` } }
          ]}
        : { role: 'user', content: userContent };

    history.push(userMsgObj);
    if (history.length > 30) history.splice(0, history.length - 30);

    const messages = [
        { role: 'system', content: buildSystemPrompt(jid) },
        ...history,
    ];

    const useDS = /peculiar\s*upgrade/i.test(userMessage);
    let reply = '';

    if (useDS) {
        const dsReply = await callDeepSeek(messages);
        reply = dsReply
            ? `⚡ *[DeepSeek — ${MEM.dsUsedToday}/48 used]*\n\n${dsReply}`
            : await callGroq(messages);
    } else {
        reply = await callGroq(messages);
    }

    history.push({ role: 'assistant', content: typeof reply === 'string' ? reply : '' });

    MEM.history = MEM.history || [];
    MEM.history.push({ role: 'user', content: userMessage.slice(0, 200), ts: Date.now() });
    MEM.history.push({ role: 'assistant', content: (reply || '').slice(0, 200), ts: Date.now() });
    if (MEM.history.length > 200) MEM.history.splice(0, MEM.history.length - 200);
    saveMemory(MEM);

    return reply;
}

// ══════════════════════════════════════════════════════════════
//  PUBLIC CHATBOT (XPeculiar) — no file access, safe
// ══════════════════════════════════════════════════════════════
export async function runPublicAI(userMessage) {
    const messages = [
        { role: 'system', content: 'You are XPeculiar, a friendly AI assistant in a WhatsApp group built by Peculiar. Be helpful, friendly and concise. Keep responses under 250 words.' },
        { role: 'user', content: userMessage }
    ];
    try {
        const res = await groq.chat.completions.create({
            model: 'llama-3.1-8b-instant',
            messages,
            temperature: 0.7,
            max_tokens: 400,
        });
        return res.choices?.[0]?.message?.content || 'I cannot respond right now.';
    } catch { return 'XPeculiar is unavailable right now.'; }
}

// ══════════════════════════════════════════════════════════════
//  EXPORTS
// ══════════════════════════════════════════════════════════════
export function clearSession(jid)           { sessions.delete(jid); pendingApply.delete(jid); }
export function setPendingApply(jid, reply) { pendingApply.set(jid, reply); }
export function getPendingApply(jid)        { return pendingApply.get(jid); }
export function deletePendingApply(jid)     { pendingApply.delete(jid); }
export function getLastAgentMsg(jid) {
    const h = sessions.get(jid) || [];
    for (let i = h.length - 1; i >= 0; i--) {
        if (h[i].role === 'assistant') return typeof h[i].content === 'string' ? h[i].content : '';
    }
    return null;
}
