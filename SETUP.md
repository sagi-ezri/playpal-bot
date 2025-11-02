# Quick Setup Guide

Follow these steps to get your Telegram bot running:

## ✅ Step 1: Install Node.js and npm
- Download and install Node.js 18+ from https://nodejs.org/
- Verify installation: `node --version` and `npm --version`

## ✅ Step 2: Install Dependencies
```bash
cd /Users/sagiezri/.cursor/worktrees/playpal-bot/TV9nI
npm install
```

## ✅ Step 3: Create Telegram Bot
1. Open Telegram app
2. Search for **@BotFather**
3. Send `/newbot`
4. Follow the prompts:
   - Choose a name for your bot (e.g., "PlayPal Bot")
   - Choose a username (e.g., "playpal_bot")
5. **Save the bot token** you receive (looks like: `1234567890:ABCdefGHIjklMNOpqrsTUVwxyz`)

## ✅ Step 4: Get OpenWeather API Key
1. Go to https://openweathermap.org/api
2. Sign up for a free account
3. Get your API key from the dashboard
4. Free tier includes 1,000 calls/day (plenty for this bot)

## ✅ Step 5: Create .env File
```bash
cd /Users/sagiezri/.cursor/worktrees/playpal-bot/TV9nI
cp env.example .env
```

Then edit `.env` and fill in:
- `TELEGRAM_BOT_TOKEN` - Paste the token from Step 3
- `OPENWEATHER_API_KEY` - Paste the key from Step 4
- Adjust `HOME_LAT`, `HOME_LON`, `HOME_CITY` if needed (default is Tel Aviv)

**Minimum required:**
```
TELEGRAM_BOT_TOKEN=your_token_here
OPENWEATHER_API_KEY=your_key_here
```

## ✅ Step 6: Run the Bot
```bash
npm run dev
```

You should see:
```
Server listening on :3000
```

## ✅ Step 7: Test Your Bot
1. Open Telegram
2. Search for your bot (by the username you chose)
3. Send `/start` or `HELP`
4. The bot will automatically store your chat ID

## ✅ Step 8: Try Commands
- `HELP` - Show all commands
- `NOW` - Get activity ideas right now
- `SHOW` - Show your current settings
- `PLAN outdoor` - Get outdoor activity ideas
- `PLAN indoor` - Get indoor activity ideas

## 🔧 Optional: Set Up Event Sources
For better activity suggestions, you can add:
- **Google Maps API Key** (for nearby places)
- **Eventbrite API Token** (for events)

Without these, the bot will use curated mock suggestions (still works great!).

## 📝 Notes
- The bot runs in **polling mode** by default (perfect for local development)
- Weekly reminders will be sent according to `REMINDER_CRON` (default: Wednesday 9:00 AM)
- Your chat ID is automatically saved when you send your first message
- To stop the bot, press `Ctrl+C` in the terminal

## 🚀 Production Deployment (Optional)
If you want to deploy to a server:
1. Set `TELEGRAM_WEBHOOK_URL` in `.env` to your public HTTPS URL
2. Deploy your code to a server with HTTPS
3. The bot will automatically switch to webhook mode

---

**That's it!** Your bot should now be working. Send `HELP` to your bot to see all available commands.

