import fs from 'fs';
import path from 'path';
import { config as envConfig } from '../config.js';

export type StoredConfig = {
  telegramChatId: string | number;
  homeLat: number;
  homeLon: number;
  homeCity: string;
  locale: string;
  reminderCron: string;
  lastSuggestions?: {
    timestamp: string;
    parsedRequest?: any;
    options: Array<{ title: string; reason: string }>;
  };
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'users.json');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function defaultConfig(): StoredConfig {
  return {
    telegramChatId: '',
    homeLat: envConfig.homeLat,
    homeLon: envConfig.homeLon,
    homeCity: envConfig.homeCity,
    locale: envConfig.locale,
    reminderCron: envConfig.reminderCron
  };
}

export function readConfig(): StoredConfig {
  try {
    if (!fs.existsSync(FILE_PATH)) return defaultConfig();
    const raw = fs.readFileSync(FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...defaultConfig(), ...parsed } as StoredConfig;
  } catch {
    return defaultConfig();
  }
}

export function writeConfig(newCfg: Partial<StoredConfig>): StoredConfig {
  ensureDir();
  const merged = { ...readConfig(), ...newCfg } as StoredConfig;
  fs.writeFileSync(FILE_PATH, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

