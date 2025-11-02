## PlayPal Telegram Bot

Weekly Telegram reminder with ideas for weekend/afternoon activities with kids, based on weather and nearby events.

### Features
- Configurable weekly reminder (default: Wednesday 09:00).
- Weather-aware suggestions (OpenWeather).
- Nearby ideas via Google Places/Eventbrite (optional) with graceful fallback to mock ideas.
- Persistent settings and Telegram commands:
  - `HELP` — show commands
  - `SHOW` — show current settings
  - `SET CRON <spec>` — update reminder schedule at runtime
  - `SET CITY <name>` — update city label
  - `SET LOC <lat> <lon>` — update coordinates
  - `NOW` — get ideas now
  - `PLAN <preference>` — run the agent with a preference (e.g., "indoor", "outdoor")

### Tech
- Node.js + TypeScript, Express webhook, Telegram Bot API, node-cron.

### Setup
1. Node 18+ recommended.
2. Install deps:
   ```bash
   npm i
   ```
3. Create a Telegram bot:
   - Open Telegram and search for [@BotFather](https://t.me/botfather)
   - Send `/newbot` and follow the instructions
   - Save the bot token you receive
4. Create `.env` in project root:
   ```
   PORT=3000
   TELEGRAM_BOT_TOKEN=1234567890:ABCdefGHIjklMNOpqrsTUVwxyz
   # Optional: Set webhook URL if deploying (e.g., https://yourdomain.com)
   # If not set, the bot will use polling mode (better for local development)
   TELEGRAM_WEBHOOK_URL=https://yourdomain.com

   HOME_LAT=32.0853
   HOME_LON=34.7818
   HOME_CITY=Tel Aviv
   LOCALE=he-IL

   # Wednesday 09:00
   REMINDER_CRON=0 9 * * 3

   OPENWEATHER_API_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   # Optional sources for events/places (either is fine)
   GOOGLE_MAPS_API_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   EVENTBRITE_API_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```
5. Telegram bot setup:
   - **For local development (polling mode)**: Just start the bot and send a message to your bot on Telegram. The bot will automatically store your chat ID.
   - **For production (webhook mode)**:
     - Set `TELEGRAM_WEBHOOK_URL` to your public domain (e.g., `https://yourdomain.com`)
     - Make sure your server is accessible via HTTPS
     - The bot will automatically set the webhook on startup
     - Your webhook endpoint will be: `https://yourdomain.com/telegram`

### Run
```bash
npm run dev
```

Server will start and the scheduler will send weekly reminders according to `REMINDER_CRON`.

**First time setup**: Send any message to your Telegram bot (e.g., `/start` or `HELP`). The bot will automatically store your chat ID for sending reminders.

### Agentic planning
- The agent (`src/agent/ideaAgent.ts`) orchestrates weather + nearby events and applies a simple preference filter.
- You can extend it to use an LLM (e.g., OpenAI) to re-rank and reason over options by calling the LLM with the weather/events context and returning structured options.

## Zero-cost alternative: Calendar + Static Page

If you prefer not to use messaging APIs, use a static web page and a Google Calendar reminder.

### Static page (no backend)
Files under `web/`:
- `index.html`, `styles.css`, `app.js` — UI and logic
- `config.template.js` — copy to `config.js` and fill in:
  - `homeLat`, `homeLon`, `homeCity`, `locale`
  - `openWeatherApiKey` (required)
  - `googleMapsApiKey` (optional, improves nearby ideas)

You can host this with GitHub Pages:
1. Copy `web/config.template.js` to `web/config.js` and add your keys.
2. Commit and push to GitHub.
3. In GitHub repo → Settings → Pages → Build from `/(root)` or `/docs` (move `web/` to `/docs` if you prefer), or use a Pages action to serve the `web/` folder.
4. Your static URL (e.g., `https://<user>.github.io/<repo>/web/`) will serve the page.

### Google Calendar reminder and invitations
1. Create a weekly recurring event (e.g., Wednesday 09:00).
2. In the Description field, paste the static page URL and optionally a prefilled link with a preference, e.g. `?pref=outdoor`.
3. Add guests you want to invite — they will receive the reminder and can open the shared link.
4. Guests can forward the event or the link to others.

This approach has no server/runtime cost and works on desktop and mobile browsers.

### Customization
- Change `REMINDER_CRON` (standard cron format) to control day/time of reminder.
- Adjust logic in `src/recommendations.ts` to tune suggestions.
- Add persistence and richer commands in `src/index.ts` as needed.

### Notes
- Free event sources vary by region. If Google Places/Eventbrite are not configured, the bot returns a curated list of mock ideas.
- The `NOW` command is a placeholder. For on-demand ideas, you can call the same flow used by the scheduler.
- The bot automatically stores your Telegram chat ID when you send your first message. No manual configuration needed!
