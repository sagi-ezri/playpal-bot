import express from 'express';
import { ensureSingleInstance } from './utils/singleton.js';
import { config, validateConfig } from './config.js';
import { startScheduler, updateScheduler } from './scheduler.js';
import { startFollowupScheduler } from './scheduler/followup.js';
import { getBot, sendTelegramMessage } from './services/telegram.js';
import { readConfig, writeConfig } from './storage/userConfig.js';
import { runIdeaAgent } from './agent/ideaAgent.js';
import { parseFreeText } from './agent/textParser.js';
import { saveActivity, getAllActivities, updateActivityFeedback, getCooldownDays, setCooldownDays, getActivitiesNeedingFollowup } from './storage/activities.js';
import { generateWhatsAppSummary } from './services/whatsappSummary.js';
import { startOnboarding, handleOnboardingStep, isInOnboarding } from './services/onboarding.js';
import { getUserProfile, createOrUpdateUserProfile } from './storage/userProfile.js';

// Helper function to format date
function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const dayNames = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const dayName = dayNames[date.getDay()];
  return `${day}/${month} (${dayName})`;
}

// Helper function to detect if text is a free-form request (not a command)
export function isFreeTextRequest(text: string): boolean {
  const lower = text.toLowerCase().trim();
  
  // Skip if it's a known command
  if (/^(help|now|show|set|plan|whatsapp|summary|choose|activities|feedback|cooldown)$/i.test(lower)) {
    return false;
  }
  
  // Check for Hebrew text indicators
  const hebrewIndicators = [
    /מחר|היום|מחרתיים|יום (ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)/,
    /שעה|משעה|עד שעה|בין/,
    /\d{1,2}[:.]\d{2}/, // Time format
    /אוכל|מקום|פעילות|עם הילדים|משפחה/,
    /פארק|מוזיאון|ים|בריכה|מסעדה/
  ];
  
  // Check if text contains Hebrew characters
  const hasHebrew = /[\u0590-\u05FF]/.test(text);
  
  // If it has Hebrew and matches indicators, treat as free text
  if (hasHebrew && hebrewIndicators.some(pattern => pattern.test(lower))) {
    return true;
  }
  
  // If it's longer than 10 characters and has Hebrew, likely free text
  if (hasHebrew && text.length > 10) {
    return true;
  }
  
  return false;
}

// Shared message handler function
export async function handleMessage(chatId: string | number, text: string): Promise<void> {
  // Store chat ID on first message if not set
  const cfg = readConfig();
  if (!cfg.telegramChatId) {
    writeConfig({ telegramChatId: chatId });
  }
  
  // Command parser - check /start first
  if (/^(\/start|התחל|start)$/i.test(text)) {
    await startOnboarding(chatId);
    return;
  }
  
  // Check if user is in onboarding (after /start check) - MUST BE BEFORE any other commands
  if (isInOnboarding(chatId)) {
    // Only skip if it's explicitly help command
    if (!/^help$/i.test(text)) {
      const result = await handleOnboardingStep(chatId, text);
      if (result.message) {
        await sendTelegramMessage(chatId, result.message);
      }
      if (result.complete) {
        await sendTelegramMessage(chatId, '✅ מצוין! עכשיו אתה יכול לשאול אותי על פעילויות. כתבו HELP לרשימת פקודות או פשוט תארו מה אתם מחפשים.');
      }
      return;
    }
  }
  
    if (/^help$/i.test(text)) {
    await sendTelegramMessage(chatId, `📚 **פקודות זמינות:**

🆕 **התחל** - התחלת הגדרת פרופיל אישי
❓ **HELP** - הצגת פקודות זו
⚡ **NOW** - רעיונות מיידיים
⚙️ **SHOW** - הצגת הגדרות
⚙️ **SET** - הצגת פקודות הגדרה מפורטות
📅 **PLAN** <העדפה> - תכנון עם העדפה (למשל: PLAN outdoor)
📱 **WHATSAPP** - סיכום להעתקה לוואטסאפ
✅ **CHOOSE** <מספר> - בחירת פעילות מהרשימה
📋 **ACTIVITIES** - הצגת פעילויות שמורות
💬 **FEEDBACK** <id> <טקסט> - פידבק על פעילות
⏱️ **SET COOLDOWN** <ימים> - זמן התרעננות (ברירת מחדל: 30)
⏱️ **COOLDOWN** - הצגת זמן התרעננות

💡 **או פשוט כתבו בטקסט חופשי:**
"מחר משעה 16:00 עד 18:30 כולל מקום לאכול ערב עם הילדים"

🎯 אני אבין את הבקשה ואיצור הצעות מותאמות אישית!`);
      } else if (/^now$/i.test(text)) {
    const out = await runIdeaAgent({}, chatId);
    const lines = [out.summary, '', ...out.options.map((o, i) => `${i + 1}. ${o.title} — ${o.reason}`)];
    await sendTelegramMessage(chatId, lines.join('\n'));
    // Save last suggestions
    const parsed = parseFreeText('');
    writeConfig({
      lastSuggestions: {
        timestamp: new Date().toISOString(),
        parsedRequest: parsed,
        options: out.options
      }
    });
      } else if (/^show$/i.test(text)) {
    const cfg = readConfig();
    const profile = getUserProfile(chatId);
    const city = profile?.city || 'לא הוגדר';
    const lat = profile?.homeLat;
    const lon = profile?.homeLon;
    const numChildren = profile?.numChildren !== undefined ? profile.numChildren : 'לא הוגדר';
    const hasCar = profile?.hasCar !== undefined ? (profile.hasCar ? 'כן' : 'לא') : 'לא הוגדר';
    const preferences = profile?.preferredActivities?.length ? profile.preferredActivities.join(', ') : 'לא הוגדרו';
    await sendTelegramMessage(chatId, `הגדרות משתמש:\nעיר: ${city}\nמיקום: ${lat},${lon}\nמספר ילדים: ${numChildren}\nרכב: ${hasCar}\nהעדפות: ${preferences}\n\nהגדרות מערכת:\nשפה: ${cfg.locale}\nקרון: ${cfg.reminderCron}\nChat ID: ${cfg.telegramChatId}`);
  } else if (/^set$/i.test(text)) {
    await sendTelegramMessage(chatId, `⚙️ **פקודות הגדרות זמינות:**

**עדכון פרופיל משתמש:**
• **SET CITY** <עיר> - עדכון עיר מגורים
• **SET ADDRESS** <כתובת> - עדכון כתובת מדויקת
• **SET CHILDREN** <מספר> - עדכון מספר ילדים
• **SET AGES** <גיל1,גיל2,...> - עדכון גילאי ילדים
• **SET CAR** <כן/לא> - עדכון האם יש רכב
• **SET PREFERENCES** <העדפה1,העדפה2,...> - עדכון העדפות פעילות
• **SET LOC** <lat> <lon> - עדכון מיקום מדויק (קואורדינטות)

**הגדרות מערכת:**
• **SET CRON** <cron> - עדכון לוח זמנים לתזכורות
• **SET COOLDOWN** <ימים> - זמן התרעננות בין הצעות

**דוגמאות:**
• \`SET CITY תל אביב\`
• \`SET CHILDREN 3\`
• \`SET AGES 5,8,12\`
• \`SET CAR כן\`
• \`SET PREFERENCES פארקים,מוזיאונים\`
• \`SET LOC 32.0853 34.7818\`
• \`SET CRON 0 18 * * 1-5\` (יום חול 18:00)
• \`SET COOLDOWN 14\``);
  } else if (/^set cron /i.test(text)) {
    const cronSpec = text.replace(/^set cron\s+/i, '').trim();
    const cfg = writeConfig({ reminderCron: cronSpec });
    updateScheduler(cfg.reminderCron);
    await sendTelegramMessage(chatId, `עודכן קרון: ${cfg.reminderCron}`);
      } else if (/^set city /i.test(text)) {
    const city = text.replace(/^set city\s+/i, '').trim();
    createOrUpdateUserProfile(chatId, { city });
    await sendTelegramMessage(chatId, `עודכנה עיר: ${city}`);
      } else if (/^set loc /i.test(text)) {
    const rest = text.replace(/^set loc\s+/i, '').trim();
    const [latStr, lonStr] = rest.split(/\s+/);
    const lat = Number(latStr);
    const lon = Number(lonStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      await sendTelegramMessage(chatId, 'פורמט: SET LOC <lat> <lon>');
    } else {
      createOrUpdateUserProfile(chatId, { homeLat: lat, homeLon: lon });
      await sendTelegramMessage(chatId, `עודכן מיקום: ${lat},${lon}`);
    }
      } else if (/^set address /i.test(text)) {
    const address = text.replace(/^set address\s+/i, '').trim();
    createOrUpdateUserProfile(chatId, { address });
    await sendTelegramMessage(chatId, `עודכנה כתובת: ${address}`);
      } else if (/^set children /i.test(text)) {
    const numStr = text.replace(/^set children\s+/i, '').trim();
    const numChildren = parseInt(numStr);
    if (isNaN(numChildren) || numChildren < 0 || numChildren > 20) {
      await sendTelegramMessage(chatId, 'אנא הזן מספר תקין בין 0 ל-20');
    } else {
      createOrUpdateUserProfile(chatId, { numChildren });
      await sendTelegramMessage(chatId, `עודכן מספר ילדים: ${numChildren}`);
    }
      } else if (/^set ages /i.test(text)) {
    const agesStr = text.replace(/^set ages\s+/i, '').trim();
    const ages = agesStr.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n) && n > 0 && n < 20);
    if (ages.length === 0) {
      await sendTelegramMessage(chatId, 'אנא הזן גילאים תקינים (למשל: 3,5,8)');
    } else {
      createOrUpdateUserProfile(chatId, { childrenAges: ages });
      await sendTelegramMessage(chatId, `עודכנו גילאי ילדים: ${ages.join(', ')}`);
    }
      } else if (/^set car /i.test(text)) {
    const carStr = text.replace(/^set car\s+/i, '').trim().toLowerCase();
    const hasCar = /כן|yes|true|1/.test(carStr);
    createOrUpdateUserProfile(chatId, { hasCar });
    await sendTelegramMessage(chatId, `עודכן רכב: ${hasCar ? 'כן' : 'לא'}`);
      } else if (/^set preferences /i.test(text)) {
    const prefsStr = text.replace(/^set preferences\s+/i, '').trim();
    const preferredActivities = prefsStr.split(',').map(s => s.trim()).filter(s => s.length > 0);
    createOrUpdateUserProfile(chatId, { preferredActivities });
    await sendTelegramMessage(chatId, `עודכנו העדפות: ${preferredActivities.join(', ')}`);
      } else if (/^plan(\s|$)/i.test(text)) {
    const pref = text.replace(/^plan\s*/i, '').trim();
    const out = await runIdeaAgent({ preference: pref || undefined }, chatId);
    const parsed = parseFreeText(pref || '');
    const lines = [out.summary, '', ...out.options.map((o, i) => `${i + 1}. ${o.title} — ${o.reason}`)];
    await sendTelegramMessage(chatId, lines.join('\n'));
    // Save last suggestions for WhatsApp summary
    writeConfig({
      lastSuggestions: {
        timestamp: new Date().toISOString(),
        parsedRequest: parsed,
        options: out.options
      }
    });
  } else if (/^(whatsapp|summary)$/i.test(text)) {
    // Generate WhatsApp summary from last suggestions
    const cfg = readConfig();
    if (!cfg.lastSuggestions) {
      await sendTelegramMessage(chatId, 'אין הצעות אחרונות. כתבו PLAN או טקסט חופשי קודם.');
    } else {
      const parsed = cfg.lastSuggestions.parsedRequest || parseFreeText('');
      const summary = generateWhatsAppSummary(parsed, cfg.lastSuggestions.options);
      await sendTelegramMessage(chatId, `📱 סיכום לוואטסאפ:\n\n${summary}\n\nהעתיקו והדביקו בוואטסאפ!`);
    }
  } else if (/^choose\s+(\d+)/i.test(text)) {
    // Choose an activity option
    const match = text.match(/^choose\s+(\d+)/i);
    const optionNum = parseInt(match![1]);
    const cfg = readConfig();
    if (!cfg.lastSuggestions) {
      await sendTelegramMessage(chatId, 'אין הצעות אחרונות. כתבו PLAN או טקסט חופשי קודם.');
    } else {
      const option = cfg.lastSuggestions.options[optionNum - 1];
      if (!option) {
        await sendTelegramMessage(chatId, `אין אפשרות מספר ${optionNum}.`);
      } else {
        const parsed = cfg.lastSuggestions.parsedRequest || parseFreeText('');
        const date = parsed.date ? parsed.date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
        const locationMatch = option.reason.match(/\(([^)]+)\)/);
        const activity = saveActivity({
          date,
          activityName: option.title,
          location: locationMatch ? locationMatch[1] : undefined
        });
        await sendTelegramMessage(chatId, `✅ נשמרה הפעילות:\n${option.title}\nתאריך: ${date}\n\nID: ${activity.id.substring(0, 8)}...\n\nכתבו WHATSAPP לקבלת סיכום להעתקה.`);
      }
    }
  } else if (/^activities$/i.test(text)) {
    // Show all activities
    const activities = getAllActivities();
    if (activities.length === 0) {
      await sendTelegramMessage(chatId, 'אין פעילויות שמורות עדיין.');
    } else {
      const sorted = activities.sort((a, b) => b.date.localeCompare(a.date));
      const recent = sorted.slice(0, 10);
      const lines = recent.map(a => {
        const dateStr = formatDate(a.date);
        const status = a.feedback ? '✅' : '⏳';
        return `${status} ${dateStr}: ${a.activityName}${a.location ? ` (${a.location})` : ''}${a.participants ? ` עם ${a.participants.join(', ')}` : ''}`;
      });
      await sendTelegramMessage(chatId, `📋 פעילויות אחרונות:\n\n${lines.join('\n')}`);
    }
  } else if (/^feedback\s+(\w+)\s+(.+)/i.test(text)) {
    // Provide feedback on activity
    const match = text.match(/^feedback\s+(\w+)\s+(.+)/i);
    const activityIdPrefix = match![1];
    const feedback = match![2];
    const activities = getAllActivities();
    const activity = activities.find(a => a.id.startsWith(activityIdPrefix));
    if (!activity) {
      await sendTelegramMessage(chatId, 'לא נמצאה פעילות עם ID זה.');
    } else {
      updateActivityFeedback(activity.id, feedback);
      await sendTelegramMessage(chatId, `✅ נשמר פידבק על ${activity.activityName}: ${feedback}`);
    }
  } else if (/^set cooldown\s+(\d+)/i.test(text)) {
    // Set cooldown days
    const match = text.match(/^set cooldown\s+(\d+)/i);
    const days = parseInt(match![1]);
    setCooldownDays(days);
    await sendTelegramMessage(chatId, `✅ זמן התרעננות עודכן ל-${days} ימים`);
  } else if (/^cooldown$/i.test(text)) {
    // Show current cooldown
    const days = getCooldownDays();
    await sendTelegramMessage(chatId, `⏱️ זמן התרעננות נוכחי: ${days} ימים`);
      } else if (isFreeTextRequest(text)) {
    // Handle free-form text request
    const out = await runIdeaAgent({ preference: text }, chatId);
    const parsed = parseFreeText(text);
    let response = out.summary;
    if (out.parsedInfo) {
      const infoParts: string[] = [];
      if (out.parsedInfo.date) infoParts.push(`תאריך: ${out.parsedInfo.date}`);
      if (out.parsedInfo.timeRange) infoParts.push(`שעות: ${out.parsedInfo.timeRange}`);
      if (out.parsedInfo.detectedNeeds && out.parsedInfo.detectedNeeds.length > 0) {
        const needNames: { [key: string]: string } = {
          'food': 'אוכל',
          'restaurant': 'מסעדה',
          'outdoor': 'בחוץ',
          'indoor': 'מקורה',
          'water': 'מים',
          'activity': 'פעילות',
          'culture': 'תרבות',
          'free': 'חינם',
          'budget': 'חסכוני',
          'family': 'משפחה',
          'kids': 'ילדים'
        };
        const needs = out.parsedInfo.detectedNeeds.map(n => needNames[n] || n).join(', ');
        infoParts.push(`זיהיתי: ${needs}`);
      }
      if (infoParts.length > 0) {
        response += '\n\n' + infoParts.join('\n');
      }
    }
    response += '\n\n' + out.options.map((o, i) => `${i + 1}. ${o.title} — ${o.reason}`).join('\n');
    await sendTelegramMessage(chatId, response);
    // Save last suggestions for WhatsApp summary
    writeConfig({
      lastSuggestions: {
        timestamp: new Date().toISOString(),
        parsedRequest: parsed,
        options: out.options
      }
    });
  } else if (text) {
    await sendTelegramMessage(chatId, 'היי! כתבו HELP לקבלת פקודות, או פשוט תארו מה אתם מחפשים (למשל: "מחר משעה 16:00 עד 18:30 כולל מקום לאכול ערב עם הילדים").');
  }
}

// Prevent multiple processes of the bot from running concurrently
ensureSingleInstance();

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true }));

// Telegram webhook endpoint (if using webhook mode)
app.post('/telegram', async (req, res) => {
  const update = req.body;
  
  if (update.message) {
    const chatId = update.message.chat.id;
    const text = (update.message.text || '').trim();
    
    try {
      await handleMessage(chatId, text);
    } catch (e: any) {
      await sendTelegramMessage(chatId, `שגיאה: ${e?.message ?? e}`);
    }
  }
  
  res.status(200).send('OK');
});

// Set up Telegram bot message handlers (for polling mode)
function setupTelegramHandlers(): void {
  const bot = getBot();
  
  bot.on('message', async (msg: any) => {
    const chatId = msg.chat.id;
    const text = (msg.text || '').trim();
    
    try {
      await handleMessage(chatId, text);
    } catch (e: any) {
      await sendTelegramMessage(chatId, `שגיאה: ${e?.message ?? e}`);
    }
  });
  
  bot.on('error', (err: any) => {
    console.error('Telegram bot error:', err);
  });
}

const missing = validateConfig();
if (missing.length) {
  console.warn('Missing config:', missing.join(', '));
}

// Set up webhook if URL is provided, otherwise use polling (skip in test mode)
if (process.env.TEST_MODE !== '1') {
  if (config.telegramWebhookUrl) {
    const bot = getBot();
    bot.setWebHook(`${config.telegramWebhookUrl}/telegram`).then(() => {
      console.log('Telegram webhook set:', `${config.telegramWebhookUrl}/telegram`);
    }).catch((err: any) => {
      console.error('Failed to set webhook:', err);
    });
  } else {
    setupTelegramHandlers();
  }
}

if (process.env.TEST_MODE !== '1') {
  app.listen(config.port, () => {
    console.log(`Server listening on :${config.port}`);
    startScheduler();
    startFollowupScheduler(); // Start follow-up reminders
  });
}
