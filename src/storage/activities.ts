import fs from 'fs';
import path from 'path';

export type Activity = {
  id: string;
  date: string; // YYYY-MM-DD
  activityName: string;
  location?: string;
  participants?: string[]; // עם מי עשו
  selectedDate: string; // מתי נבחר (ISO timestamp)
  completedDate?: string; // מתי הושלם (ISO timestamp)
  feedback?: string; // מה עשו בסוף היום
};

export type ActivityLog = {
  activities: Activity[];
  cooldownDays: number; // זמן התרעננות בין אטרקציות דומות (default: 30)
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'activities.json');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function defaultLog(): ActivityLog {
  return {
    activities: [],
    cooldownDays: 30 // חודש
  };
}

function readLog(): ActivityLog {
  try {
    if (!fs.existsSync(FILE_PATH)) return defaultLog();
    const raw = fs.readFileSync(FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...defaultLog(), ...parsed } as ActivityLog;
  } catch {
    return defaultLog();
  }
}

function writeLog(log: ActivityLog): void {
  ensureDir();
  fs.writeFileSync(FILE_PATH, JSON.stringify(log, null, 2), 'utf8');
}

/**
 * Save a selected activity
 */
export function saveActivity(activity: Omit<Activity, 'id' | 'selectedDate'>): Activity {
  const log = readLog();
  const newActivity: Activity = {
    ...activity,
    id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    selectedDate: new Date().toISOString()
  };
  log.activities.push(newActivity);
  writeLog(log);
  return newActivity;
}

/**
 * Get all activities
 */
export function getAllActivities(): Activity[] {
  return readLog().activities;
}

/**
 * Get activities for a specific date
 */
export function getActivitiesForDate(date: string): Activity[] {
  return getAllActivities().filter(a => a.date === date);
}

/**
 * Get activities for a specific user (by chatId if we add that field later)
 * For now, returns all activities
 */
export function getUserActivities(chatId?: string | number): Activity[] {
  // TODO: Add chatId to Activity type for multi-user support
  return getAllActivities();
}

/**
 * Update activity with completion feedback
 */
export function updateActivityFeedback(activityId: string, feedback: string, participants?: string[]): void {
  const log = readLog();
  const activity = log.activities.find(a => a.id === activityId);
  if (activity) {
    activity.feedback = feedback;
    activity.completedDate = new Date().toISOString();
    if (participants) {
      activity.participants = participants;
    }
    writeLog(log);
  }
}

/**
 * Check if similar activity was done recently (within cooldown period)
 */
export function isActivityOnCooldown(activityName: string, location?: string): boolean {
  const log = readLog();
  const cooldownMs = log.cooldownDays * 24 * 60 * 60 * 1000;
  const now = Date.now();
  
  // Find similar activities (same name or location)
  const similarActivities = log.activities.filter(a => {
    const nameMatch = a.activityName.toLowerCase().includes(activityName.toLowerCase()) ||
                      activityName.toLowerCase().includes(a.activityName.toLowerCase());
    const locationMatch = location && a.location && 
                         (a.location.toLowerCase().includes(location.toLowerCase()) ||
                          location.toLowerCase().includes(a.location.toLowerCase()));
    return nameMatch || locationMatch;
  });
  
  // Check if any similar activity was done within cooldown period
  for (const activity of similarActivities) {
    const completedDate = activity.completedDate || activity.selectedDate;
    const completedTime = new Date(completedDate).getTime();
    const daysSince = (now - completedTime) / (24 * 60 * 60 * 1000);
    
    if (daysSince < log.cooldownDays) {
      return true; // Still on cooldown
    }
  }
  
  return false;
}

/**
 * Get activities that need follow-up (date has passed but no feedback)
 */
export function getActivitiesNeedingFollowup(): Activity[] {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  
  return getAllActivities().filter(a => {
    // Date has passed and no feedback yet
    return a.date < today && !a.feedback;
  });
}

/**
 * Set cooldown days
 */
export function setCooldownDays(days: number): void {
  const log = readLog();
  log.cooldownDays = days;
  writeLog(log);
}

/**
 * Get cooldown days
 */
export function getCooldownDays(): number {
  return readLog().cooldownDays;
}

