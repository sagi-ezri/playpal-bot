import dotenv from 'dotenv';

dotenv.config();

export type BotConfig = {
  port: number;
  telegramBotToken: string;
  telegramWebhookUrl?: string;
  homeLat: number;
  homeLon: number;
  homeCity: string;
  locale: string;
  reminderCron: string;
  openWeatherApiKey?: string;
  // LLM API for verifying places (only paid service)
  llmApiKey?: string;
  llmProvider?: string; // 'openai', 'anthropic', 'google'
  llmModel?: string; // e.g., 'gpt-4o-mini', 'claude-3-haiku-20240307', 'gemini-pro'
};

function readNumber(envName: string, def: number): number {
  const raw = process.env[envName];
  if (!raw) return def;
  const num = Number(raw);
  return Number.isFinite(num) ? num : def;
}

export const config: BotConfig = {
  port: readNumber('PORT', 3000),
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? '',
  telegramWebhookUrl: process.env.TELEGRAM_WEBHOOK_URL,
  homeLat: readNumber('HOME_LAT', 32.0853),
  homeLon: readNumber('HOME_LON', 34.7818),
  homeCity: process.env.HOME_CITY ?? 'Tel Aviv',
  locale: process.env.LOCALE ?? 'he-IL',
  reminderCron: process.env.REMINDER_CRON ?? '0 9 * * 3',
  openWeatherApiKey: process.env.OPENWEATHER_API_KEY,
  llmApiKey: process.env.LLM_API_KEY,
  llmProvider: process.env.LLM_PROVIDER || 'openai',
  llmModel: process.env.LLM_MODEL
};

export function validateConfig(): string[] {
  const missing: string[] = [];
  if (!config.telegramBotToken) missing.push('TELEGRAM_BOT_TOKEN');
  if (!config.openWeatherApiKey) missing.push('OPENWEATHER_API_KEY');
  return missing;
}

