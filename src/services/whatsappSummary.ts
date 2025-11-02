import { AgentOutput } from '../agent/ideaAgent.js';
import { ParsedRequest } from '../agent/textParser.js';

/**
 * Generate WhatsApp summary text for activity selection
 */
export function generateWhatsAppSummary(
  parsed: ParsedRequest,
  options: AgentOutput['options']
): string {
  const dateStr = parsed.date 
    ? formatDateHebrew(parsed.date)
    : 'לא צוין';
  
  const timeStr = parsed.startTime && parsed.endTime
    ? `${parsed.startTime}-${parsed.endTime}`
    : parsed.startTime
    ? `מ-${parsed.startTime}`
    : 'לא צוין';
  
  const preferences = parsed.preferences.length > 0
    ? parsed.preferences.map(p => {
        const map: { [key: string]: string } = {
          'food': 'אוכל',
          'restaurant': 'מסעדה',
          'outdoor': 'בחוץ',
          'indoor': 'מקורה',
          'water': 'מים',
          'activity': 'פעילות',
          'culture': 'תרבות',
          'free': 'חינם',
          'budget': 'חסכוני'
        };
        return map[p] || p;
      }).join(', ')
    : 'ללא העדפות מיוחדות';
  
  let summary = `🎯 הצעות לפעילות\n\n`;
  summary += `📅 תאריך: ${dateStr}\n`;
  summary += `⏰ שעות: ${timeStr}\n`;
  summary += `✨ העדפות: ${preferences}\n\n`;
  summary += `בחרו אחת מהאפשרויות:\n\n`;
  
  options.forEach((option, index) => {
    summary += `${index + 1}. ${option.title}\n`;
    summary += `   ${option.reason}\n\n`;
  });
  
  summary += `השיבו עם המספר של האפשרות שבחרתם 👆`;
  
  return summary;
}

function formatDateHebrew(date: Date): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  
  if (date.getTime() === today.getTime()) {
    return 'היום';
  }
  if (date.getTime() === tomorrow.getTime()) {
    return 'מחר';
  }
  
  const dayNames = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const dayName = dayNames[date.getDay()];
  const day = date.getDate();
  const month = date.getMonth() + 1;
  
  return `${day}/${month} (${dayName})`;
}

