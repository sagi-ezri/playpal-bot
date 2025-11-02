import fs from 'fs';
import path from 'path';

export type UserProfile = {
  chatId: string | number;
  onboardingComplete: boolean;
  // Location
  city?: string;
  address?: string;
  homeLat?: number;
  homeLon?: number;
  // Family
  numChildren?: number;
  childrenAges?: number[];
  hasCar?: boolean;
  // Preferences
  preferredActivities?: string[];
  budget?: 'low' | 'medium' | 'high';
  // Onboarding state
  onboardingStep?: string;
  onboardingData?: Record<string, any>;
  // Timestamps
  createdAt: string;
  updatedAt: string;
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'userProfiles.json');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readProfiles(): Map<string | number, UserProfile> {
  try {
    if (!fs.existsSync(FILE_PATH)) return new Map();
    const raw = fs.readFileSync(FILE_PATH, 'utf8');
    const data = JSON.parse(raw);
    const map = new Map<string | number, UserProfile>();
    for (const [key, value] of Object.entries(data)) {
      map.set(key, value as UserProfile);
    }
    return map;
  } catch {
    return new Map();
  }
}

function writeProfiles(profiles: Map<string | number, UserProfile>): void {
  ensureDir();
  const obj: Record<string, UserProfile> = {};
  for (const [key, value] of profiles.entries()) {
    obj[String(key)] = value;
  }
  fs.writeFileSync(FILE_PATH, JSON.stringify(obj, null, 2), 'utf8');
}

export function getUserProfile(chatId: string | number): UserProfile | null {
  const profiles = readProfiles();
  console.log(`[getUserProfile] Looking for chatId: ${chatId} (type: ${typeof chatId})`);
  console.log(`[getUserProfile] Available profiles:`, Array.from(profiles.keys()));
  
  // Try both string and number versions
  let profile = profiles.get(chatId);
  if (!profile && typeof chatId === 'number') {
    profile = profiles.get(String(chatId));
  } else if (!profile && typeof chatId === 'string') {
    profile = profiles.get(Number(chatId));
  }
  
  console.log(`[getUserProfile] Found profile:`, profile ? 'YES' : 'NO');
  return profile || null;
}

export function createOrUpdateUserProfile(
  chatId: string | number,
  updates: Partial<UserProfile>
): UserProfile {
  const profiles = readProfiles();
  const existing = profiles.get(chatId);
  
  const now = new Date().toISOString();
  const profile: UserProfile = existing
    ? { ...existing, ...updates, updatedAt: now }
    : {
        chatId,
        onboardingComplete: false,
        createdAt: now,
        updatedAt: now,
        ...updates
      };
  
  profiles.set(chatId, profile);
  writeProfiles(profiles);
  return profile;
}

export function getAllProfiles(): UserProfile[] {
  return Array.from(readProfiles().values());
}

