import cron from 'node-cron';
import { runIdeaAgent } from './agent/ideaAgent.js';
import { parseFreeText } from './agent/textParser.js';
import { sendTelegramMessage } from './services/telegram.js';
import { readConfig, writeConfig } from './storage/userConfig.js';

let currentTask: cron.ScheduledTask | null = null;

export function startScheduler(): void {
  const cfg = readConfig();
  scheduleWithCron(cfg.reminderCron);
}

export function updateScheduler(cronSpec: string): void {
  scheduleWithCron(cronSpec);
}

function scheduleWithCron(cronSpec: string): void {
  if (currentTask) {
    currentTask.stop();
    currentTask = null;
  }
  currentTask = cron.schedule(cronSpec, async () => {
    const cfg = readConfig();
    try {
      // Use the same agent logic as other commands
      // Pass chatId so it uses user profile location
      const chatId = cfg.telegramChatId ? Number(cfg.telegramChatId) || cfg.telegramChatId : undefined;
      const out = await runIdeaAgent({}, chatId);
      const lines = [out.summary, '', ...out.options.map((o, i) => `${i + 1}. ${o.title} — ${o.reason}`)];
      const message = lines.join('\n');
      
      if (cfg.telegramChatId) {
        await sendTelegramMessage(cfg.telegramChatId, message);
        
        // Save last suggestions so CHOOSE command works
        const parsed = parseFreeText('');
        writeConfig({
          lastSuggestions: {
            timestamp: new Date().toISOString(),
            parsedRequest: parsed,
            options: out.options
          }
        });
      }
    } catch (err: any) {
      const cfg = readConfig();
      if (cfg.telegramChatId) {
        await sendTelegramMessage(cfg.telegramChatId, `תקלה בהבאת רעיונות: ${err?.message ?? err}`);
      }
    }
  });
}

