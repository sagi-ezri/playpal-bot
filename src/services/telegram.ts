import TelegramBot from 'node-telegram-bot-api';
import { config } from '../config.js';

let bot: TelegramBot | null = null;

export function getBot(): TelegramBot {
  if (process.env.TEST_MODE === '1') {
    // Minimal stub in test mode
    // @ts-expect-error - we only use sendMessage in our code paths
    return { sendMessage: async () => {} } as TelegramBot;
  }
  if (!bot) {
    if (!config.telegramBotToken) {
      throw new Error('TELEGRAM_BOT_TOKEN is required');
    }
    // Use polling if webhook URL is not set, otherwise webhook mode (no polling)
    bot = new TelegramBot(config.telegramBotToken, {
      polling: !config.telegramWebhookUrl
    });
  }
  return bot;
}

export async function sendTelegramMessage(chatId: string | number, text: string): Promise<void> {
  if (process.env.TEST_MODE === '1') {
    // eslint-disable-next-line no-console
    console.log(`[TEST_MODE] sendTelegramMessage -> ${chatId}: ${text.split('\n')[0]}...`);
    return;
  }
  const telegramBot = getBot();
  await telegramBot.sendMessage(chatId, text);
}

export type QuickReply = {
  label: string;
  payload: string;
};

export function formatOptionsMessage(title: string, options: QuickReply[]): string {
  const lines = [title, '', ...options.map((o, i) => `${i + 1}. ${o.label}`), '', 'השב/י עם המספר לבחירה.'];
  return lines.join('\n');
}

