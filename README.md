# ACF Intelli Bot

A small Telegram chatbot that uses a large language model (Google Gemini via @google/genai SDK) with per-chat conversation history persisted to disk.

Setup

1. Copy `.env.example` to `.env` (create it if missing) and set:
   - TELEGRAM_TOKEN: your Telegram bot token
   - API_KEY: your Google GenAI API key

2. Install dependencies:

```
npm install
```

3. Start the bot:

```
npm start
```

Usage

- /help - show available commands
- /reset - clear conversation history for the chat
- /history - show recent messages stored locally

Notes

- Histories are stored in `histories.json` in the project root.
- Conversations are appended to `conversations.log` for auditing.
- The code uses a simple character-based trimming strategy; for production, prefer token-counting with the model's tokenizer.

Security

Keep your `.env` file out of source control. Do not commit API keys.
