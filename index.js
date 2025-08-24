import 'dotenv/config';
import TelegramBot from 'node-telegram-bot-api';
import fs from 'fs';
import { GoogleGenAI } from "@google/genai";

const bot = new TelegramBot(process.env.TELEGRAM_TOKEN, { polling: true });
const ai = new GoogleGenAI({ apiKey: `${process.env.API_KEY}` });

const SYSTEM_PROMPT =
    "You are a concise customer support bot. " +
    "Ask at most one clarifying question when needed. " +
    "Keep replies under 120 words. Be polite, specific, and actionable.";

const HISTORY_FILE = 'histories.json';
const MAX_HISTORY_CHARS = 3000; // rough cap for context window

// In-memory map chatId -> [{role:'user'|'assistant', content: '...'}]
const histories = new Map();

function loadHistories() {
    try {
        if (fs.existsSync(HISTORY_FILE)) {
            const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
            const obj = JSON.parse(raw || '{}');
            for (const [k, v] of Object.entries(obj)) {
                histories.set(k, v);
            }
            console.log('Loaded histories for', Object.keys(obj).length, 'chats');
        }
    } catch (e) {
        console.error('Failed loading histories:', e.message || e);
    }
}

function saveHistories() {
    try {
        const obj = {};
        for (const [k, v] of histories.entries()) obj[k] = v;
        fs.writeFileSync(HISTORY_FILE, JSON.stringify(obj, null, 2));
    } catch (e) {
        console.error('Failed saving histories:', e.message || e);
    }
}

function trimHistory(arr) {
    // Keep the tail of the conversation while staying under MAX_HISTORY_CHARS
    let total = 0;
    const out = [];
    for (let i = arr.length - 1; i >= 0; i--) {
        const item = arr[i];
        const len = (item.content || '').length;
        if (total + len > MAX_HISTORY_CHARS && out.length > 0) break;
        out.push(item);
        total += len;
    }
    return out.reverse();
}

async function callLLMWithHistory(chatId) {
    const h = histories.get(String(chatId)) || [];
    const trimmed = trimHistory(h);
    // Build a simple textual context that Gemini (or other LLM) can consume.
    let contents = SYSTEM_PROMPT + '\n\n';
    for (const m of trimmed) {
        const prefix = m.role === 'user' ? 'User: ' : 'Assistant: ';
        contents += prefix + m.content + '\n';
    }

    // Ask the model to continue the Assistant role.
    contents += '\nAssistant:';

    const r = await ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents,
    });

    // Different SDK versions expose outputs differently; try common fields.
    const reply = r.text || (r?.candidates && r.candidates[0]?.content) || (r?.output?.[0]?.content) || '';
    return reply.trim() || "Sorry, I couldn't reply right now.";
}

function logSample(chatId, user, botReply) {
    const line = JSON.stringify({ t: new Date().toISOString(), chatId, user, bot: botReply }) + '\n';
    fs.appendFile('conversations.log', line, () => { });
}

loadHistories();

bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();
    console.log('message received:', text);
    if (!text) return;

    // Simple commands
    if (text === '/reset') {
        histories.delete(String(chatId));
        saveHistories();
        await bot.sendMessage(chatId, 'Conversation history cleared.');
        return;
    }

    if (text === '/history') {
        const h = histories.get(String(chatId)) || [];
        const preview = h.slice(-10).map((m) => `${m.role}: ${m.content}`).join('\n--\n') || 'No history.';
        await bot.sendMessage(chatId, `Last messages:\n\n${preview}`);
        return;
    }

    if (text === '/help') {
        await bot.sendMessage(chatId, 'Commands:\n/reset - clear chat memory\n/history - show recent messages\n/help - this message');
        return;
    }

    try {
        // update history with user message
        const key = String(chatId);
        const h = histories.get(key) || [];
        h.push({ role: 'user', content: text });
        histories.set(key, h);
        saveHistories();

        await bot.sendChatAction(chatId, 'typing');
        const reply = await callLLMWithHistory(chatId);

        // update history with assistant reply
        h.push({ role: 'assistant', content: reply });
        histories.set(key, h);
        saveHistories();

        await bot.sendMessage(chatId, reply, { disable_web_page_preview: true });
        logSample(chatId, text, reply);
    } catch (e) {
        await bot.sendMessage(chatId, 'Temporary error. A human will check this.');
        console.error(e);
    }
});
