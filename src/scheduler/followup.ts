import cron from 'node-cron';
import { getActivitiesNeedingFollowup } from '../storage/activities.js';
import { sendTelegramMessage } from '../services/telegram.js';
import { readConfig } from '../storage/userConfig.js';

let followupTask: cron.ScheduledTask | null = null;

/**
 * Start the follow-up scheduler that checks daily for activities needing feedback
 */
export function startFollowupScheduler(): void {
  // Run daily at 20:00 (8 PM) to ask about activities from today or earlier
  if (followupTask) {
    followupTask.stop();
  }
  
  followupTask = cron.schedule('0 20 * * *', async () => {
    const cfg = readConfig();
    if (!cfg.telegramChatId) return;
    
    try {
      const activitiesNeedingFollowup = getActivitiesNeedingFollowup();
      
      if (activitiesNeedingFollowup.length > 0) {
        for (const activity of activitiesNeedingFollowup) {
          const dateStr = formatDateHebrew(activity.date);
          const activityIdShort = activity.id.substring(0, 8);
          const message = `מה עשיתם ב-${dateStr}?\n\n` +
                         `פעילות שתוכננה: ${activity.activityName}${activity.location ? ` (${activity.location})` : ''}\n\n` +
                         `השיבו: FEEDBACK ${activityIdShort} <פירוט>\n` +
                         `או: FEEDBACK ${activityIdShort} דילגנו\n\n` +
                         `דוגמה: FEEDBACK ${activityIdShort} הלכנו לגינת ארבע עונות, אכלנו פיקניק והילדים שיחקו`;
          
          await sendTelegramMessage(cfg.telegramChatId, message);
          
          // Wait a bit between messages
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }
    } catch (err: any) {
      console.error('Follow-up scheduler error:', err);
    }
  });
}

function formatDateHebrew(dateStr: string): string {
  const date = new Date(dateStr);
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const dayNames = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const dayName = dayNames[date.getDay()];
  return `${day}/${month} (${dayName})`;
}

