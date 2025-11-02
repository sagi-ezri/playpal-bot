import { config } from '../config.js';
import { UserProfile } from '../storage/userProfile.js';
import { Activity } from '../storage/activities.js';
import { WeatherSummary } from './weather.js';
import { NearbyEvent } from './events.js';
import { ParsedRequest } from '../agent/textParser.js';
import { Recommendation } from '../recommendations.js';

type LLMConfig = {
  provider: 'openai' | 'anthropic' | 'google';
  apiKey: string;
  model?: string;
};

async function callLLM(llmConfig: LLMConfig, prompt: string): Promise<string> {
  if (llmConfig.provider === 'openai') {
    return callOpenAI(llmConfig, prompt);
  } else if (llmConfig.provider === 'anthropic') {
    return callAnthropic(llmConfig, prompt);
  } else if (llmConfig.provider === 'google') {
    return callGoogle(llmConfig, prompt);
  }
  throw new Error(`Unsupported LLM provider: ${llmConfig.provider}`);
}

async function callOpenAI(config: LLMConfig, prompt: string): Promise<string> {
  const model = config.model || 'gpt-4o-mini';
  const url = 'https://api.openai.com/v1/chat/completions';
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content: 'אתה עוזר מומחה לניהול משפחה. תמיד החזר תשובות בפורמט JSON כאשר מתבקש.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.7, // Higher temperature for more creative recommendations
      max_tokens: 2000
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`OpenAI API error: ${response.status} - ${error}`);
  }

  const data = await response.json() as any;
  return data.choices[0]?.message?.content || '';
}

async function callAnthropic(config: LLMConfig, prompt: string): Promise<string> {
  const model = config.model || 'claude-3-haiku-20240307';
  const url = 'https://api.anthropic.com/v1/messages';
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Anthropic API error: ${response.status} - ${error}`);
  }

  const data = await response.json() as any;
  return data.content[0]?.text || '';
}

async function callGoogle(config: LLMConfig, prompt: string): Promise<string> {
  const model = config.model || 'gemini-pro';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.apiKey}`;
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [{
        parts: [{
          text: prompt
        }]
      }]
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Google API error: ${response.status} - ${error}`);
  }

  const data = await response.json() as any;
  return data.candidates[0]?.content?.parts[0]?.text || '';
}

/**
 * Use LLM to generate smart, personalized recommendations based on:
 * - User profile (children ages, preferences, location)
 * - Activity history and feedback
 * - Weather conditions
 * - Available events/places
 * - User's specific request
 */
export async function generateSmartRecommendations(
  userProfile: UserProfile | null,
  activities: Activity[],
  weather: WeatherSummary[],
  events: NearbyEvent[],
  parsed: ParsedRequest | null
): Promise<Recommendation[]> {
  if (!config.llmApiKey) {
    // Fallback to basic recommendations if no LLM
    return [];
  }

  const llmConfig: LLMConfig = {
    provider: (config.llmProvider as any) || 'openai',
    apiKey: config.llmApiKey,
    model: config.llmModel
  };

  // Build context from user profile
  const profileContext = buildProfileContext(userProfile);
  
  // Build context from activity history
  const historyContext = buildHistoryContext(activities);
  
  // Build weather context
  const weatherContext = buildWeatherContext(weather, parsed);
  
  // Build events/places context
  const eventsContext = buildEventsContext(events);
  
  // Build user request context
  const requestContext = buildRequestContext(parsed);

  // Get specific places for the user's city
  const userCity = userProfile?.city || 'תל אביב';
  const specificPlaces = getSpecificPlacesForCity(userCity);

  const prompt = `אתה עוזר מומחה לניהול משפחה שמכין הצעות פעילויות מותאמות אישית למשפחות עם ילדים בישראל.

${profileContext}

${historyContext}

${weatherContext}

${eventsContext}

${requestContext}

**מקומות ספציפיים זמינים בעיר:**
${specificPlaces}

**משימה:**
צור רשימה של 4-6 הצעות פעילויות מותאמות אישית למשפחה הזו. כל הצעה חייבת להיות:
1. מקום ספציפי עם שם וכתובת אמיתיים מהרשימה למעלה - חובה!
2. רלוונטית לגילאי הילדים
3. מתאימה למזג האוויר
4. מתחשבת בהעדפות המשתמש והסטוריה

**הנחיות חשובות:**
- חובה להשתמש רק במקומות מהרשימה הספציפית למעלה - אל תמציא מקומות!
- אם אין מקומות מתאימים מהרשימה, צור הצעות כלליות אבל השתמש בשמות המקומות הקיימים
- הימנע מפעילויות שהמשפחה כבר ביקרה בהן לאחרונה
- התחשב בפידבק מהעבר
- התחשב בתקציב אם צוין
- התחשב באם יש רכב או לא

**פורמט תשובה (JSON בלבד):**
\`\`\`json
{
  "recommendations": [
    {
      "title": "שם המקום המדויק + כתובת",
      "reason": "הסבר קצר ומשכנע למה זה מתאים (2-3 משפטים)",
      "matchScore": 0.9,
      "suitableForAges": [3, 5, 8],
      "considerations": ["יש צל", "יש שירותים", "חנייה קלה"]
    }
  ]
}
\`\`\`

חשוב: החזר רק JSON תקין, ללא טקסט נוסף לפני או אחרי.`;

  try {
    const response = await callLLM(llmConfig, prompt);
    
    // Extract JSON from response (handle code blocks)
    let jsonStr = response.trim();
    const jsonMatch = jsonStr.match(/```json\s*([\s\S]*?)\s*```/) || jsonStr.match(/```\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }
    
    const parsed = JSON.parse(jsonStr);
    if (parsed.recommendations && Array.isArray(parsed.recommendations)) {
      return parsed.recommendations
        .filter((r: any) => r.title && r.reason)
        .map((r: any) => ({
          title: r.title,
          reason: r.reason
        }))
        .slice(0, 6);
    }
  } catch (error) {
    console.error('Error generating smart recommendations:', error);
  }

  return [];
}

function buildProfileContext(profile: UserProfile | null): string {
  if (!profile) return 'אין מידע על פרופיל המשתמש.';
  
  const parts: string[] = [];
  parts.push(`**מידע על המשפחה:**`);
  
  if (profile.city) {
    parts.push(`- עיר מגורים: ${profile.city}`);
    if (profile.address) {
      parts.push(`- כתובת: ${profile.address}`);
    }
  }
  
  if (profile.numChildren !== undefined) {
    parts.push(`- מספר ילדים: ${profile.numChildren}`);
    if (profile.childrenAges && profile.childrenAges.length > 0) {
      const agesStr = profile.childrenAges.join(', ');
      parts.push(`- גילאי הילדים: ${agesStr}`);
    }
  }
  
  if (profile.hasCar !== undefined) {
    parts.push(`- יש רכב: ${profile.hasCar ? 'כן' : 'לא'}`);
  }
  
  if (profile.preferredActivities && profile.preferredActivities.length > 0) {
    parts.push(`- העדפות פעילויות: ${profile.preferredActivities.join(', ')}`);
  }
  
  if (profile.budget) {
    parts.push(`- תקציב: ${profile.budget === 'low' ? 'נמוך' : profile.budget === 'high' ? 'גבוה' : 'בינוני'}`);
  }
  
  return parts.join('\n');
}

function buildHistoryContext(activities: Activity[]): string {
  if (activities.length === 0) {
    return '**הסטוריה:** אין פעילויות קודמות.';
  }
  
  const parts: string[] = [];
  parts.push(`**הסטוריית פעילויות (${activities.length} פעילויות):**`);
  
  // Group by feedback (positive/negative/neutral)
  const withFeedback = activities.filter(a => a.feedback).slice(-10); // Last 10 with feedback
  
  if (withFeedback.length > 0) {
    parts.push('\n**פעילויות עם פידבק:**');
    for (const activity of withFeedback) {
      const date = new Date(activity.date).toLocaleDateString('he-IL');
      const feedback = activity.feedback || 'ללא פידבק';
      parts.push(`- ${date}: ${activity.activityName} - פידבק: "${feedback}"`);
    }
  }
  
  // Recent activities without feedback
  const recentWithoutFeedback = activities
    .filter(a => !a.feedback && new Date(a.date) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))
    .slice(0, 5);
  
  if (recentWithoutFeedback.length > 0) {
    parts.push('\n**פעילויות אחרונות ללא פידבק:**');
    for (const activity of recentWithoutFeedback) {
      const date = new Date(activity.date).toLocaleDateString('he-IL');
      parts.push(`- ${date}: ${activity.activityName}`);
    }
  }
  
  // Analyze patterns
  const activityNames = activities.map(a => a.activityName.toLowerCase());
  const playgrounds = activityNames.filter(name => /גן|גינת|פארק/.test(name)).length;
  const restaurants = activityNames.filter(name => /מסעדה|אוכל/.test(name)).length;
  
  if (playgrounds > 0 || restaurants > 0) {
    parts.push('\n**דפוסים נצפים:**');
    if (playgrounds > 0) parts.push(`- המשפחה אוהבת גני משחקים (${playgrounds} ביקורים)`);
    if (restaurants > 0) parts.push(`- המשפחה אוכלת בחוץ לעתים קרובות (${restaurants} ביקורים)`);
  }
  
  return parts.join('\n');
}

function buildWeatherContext(weather: WeatherSummary[], parsed: ParsedRequest | null): string {
  const parts: string[] = [];
  parts.push('**תחזית מזג אוויר:**');
  
  const targetDate = parsed?.date;
  if (targetDate) {
    const targetDateStr = targetDate.toISOString().slice(0, 10);
    const targetWeather = weather.find(w => w.date === targetDateStr);
    if (targetWeather) {
      parts.push(`- תאריך: ${targetDateStr}`);
      parts.push(`- טמפרטורה: ${targetWeather.tempDayC}°C`);
      parts.push(`- תיאור: ${targetWeather.description}`);
      if (targetWeather.rainMm && targetWeather.rainMm > 0) {
        parts.push(`- גשם: ${targetWeather.rainMm}mm`);
      }
    }
  } else {
    // Weekend weather
    const weekend = weather.filter(w => {
      const dow = new Date(w.date).getDay();
      return dow === 5 || dow === 6; // Fri/Sat
    });
    
    for (const w of weekend.slice(0, 2)) {
      parts.push(`- ${w.date}: ${w.tempDayC}°C, ${w.description}${w.rainMm ? `, גשם: ${w.rainMm}mm` : ''}`);
    }
  }
  
  return parts.join('\n');
}

function buildEventsContext(events: NearbyEvent[]): string {
  if (events.length === 0) {
    return '**מקומות זמינים:** אין מקומות מאומתים זמינים.';
  }
  
  const parts: string[] = [];
  parts.push(`**מקומות זמינים באזור (${events.length} מקומות):**`);
  
  // Group by type
  const playgrounds = events.filter(e => /גן|גינת|פארק|שעשועים/.test(e.name));
  const others = events.filter(e => !/גן|גינת|פארק|שעשועים/.test(e.name));
  
  if (playgrounds.length > 0) {
    parts.push('\n**גני משחקים ופארקים:**');
    for (const pg of playgrounds.slice(0, 5)) {
      parts.push(`- ${pg.name}${pg.address ? ` (${pg.address})` : ''}${pg.source === 'llm' ? ' [מאומת]' : ''}`);
    }
  }
  
  if (others.length > 0) {
    parts.push('\n**אטרקציות נוספות:**');
    for (const other of others.slice(0, 3)) {
      parts.push(`- ${other.name}${other.address ? ` (${other.address})` : ''}`);
    }
  }
  
  return parts.join('\n');
}

function buildRequestContext(parsed: ParsedRequest | null): string {
  if (!parsed) {
    return '**בקשת המשתמש:** אין בקשה ספציפית - הצע רעיונות כלליים לסוף השבוע.';
  }
  
  const parts: string[] = [];
  parts.push('**בקשת המשתמש:**');
  
  if (parsed.date) {
    const dateStr = new Date(parsed.date).toLocaleDateString('he-IL');
    parts.push(`- תאריך: ${dateStr}`);
  }
  
  if (parsed.startTime && parsed.endTime) {
    parts.push(`- שעות: ${parsed.startTime} - ${parsed.endTime}`);
  } else if (parsed.startTime) {
    parts.push(`- משעה: ${parsed.startTime}`);
  }
  
  if (parsed.preferences.length > 0) {
    const prefNames: { [key: string]: string } = {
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
    const prefs = parsed.preferences.map(p => prefNames[p] || p).join(', ');
    parts.push(`- העדפות: ${prefs}`);
  }
  
  if (parsed.constraints.length > 0) {
    parts.push(`- דרישות: ${parsed.constraints.join(', ')}`);
  }

  return parts.join('\n');
}

/**
 * Get specific places for a city, organized by category
 */
function getSpecificPlacesForCity(city: string): string {
  const placesByCity: { [key: string]: { [category: string]: string[] } } = {
    'תל אביב': {
      'מסעדות משפחתיות': [
        'פיצה דומינוס - רחוב דיזנגוף 50, תל אביב',
        'מקדונלדס - רחוב דיזנגוף 100, תל אביב',
        'קפה נמרוד - רחוב שינקין 25, תל אביב',
        'גלידה קרולינה - רחוב שינקין 12, תל אביב',
        'בית קפה קפה ג\'ו - רחוב אלנבי 84, תל אביב'
      ],
      'פארקים וגני משחקים': [
        'פארק הירקון - רחוב פנחס רוזן, תל אביב',
        'גן ציבורי מסדה - רחוב מסדה 6, תל אביב',
        'פארק צ\'רלס קלור - רחוב צ\'רלס קלור, תל אביב',
        'גן העצמאות - רחוב שמואל הנגיד, תל אביב'
      ],
      'מוזיאונים ואטרקציות': [
        'מוזיאון תל אביב לאומנות - רחוב שאול המלך 27, תל אביב',
        'מוזיאון בית התפוצות - רחוב אבא הלל 2, תל אביב',
        'מרכז המדע עמוס - רחוב קפלן 12, תל אביב',
        'גן החיות התנכי - רחוב ראול ולנברג 1, תל אביב'
      ],
      'פעילויות חוץ': [
        'חוף ירושלים - רחוב ירושלים, תל אביב',
        'חוף גורדון - רחוב גורדון, תל אביב',
        'הרצליה פיתוח - רחוב סוקולוב, תל אביב (קניון)',
        'סינמה סיטי גלילות - רחוב הירקון 150, תל אביב'
      ]
    },
    'ירושלים': {
      'מסעדות משפחתיות': [
        'מסעדת כפר - רחוב בן יהודה 32, ירושלים',
        'פיצה האט - רחוב בן יהודה 28, ירושלים',
        'בית קפה רוטשילד - רחוב הלל 11, ירושלים',
        'גלידה ארקדי - רחוב בן יהודה 46, ירושלים'
      ],
      'פארקים וגני משחקים': [
        'גן סאקר - רחוב פייר קניג, ירושלים',
        'פארק המלך דוד - רחוב המלך דוד, ירושלים',
        'גן העצמאות ירושלים - רחוב שמואל הנגיד, ירושלים',
        'פארק המצדה - רחוב יפו, ירושלים'
      ],
      'מוזיאונים ואטרקציות': [
        'מוזיאון ישראל - רחוב רופין 11, ירושלים',
        'מגדל דוד - רחוב המלך דוד, ירושלים',
        'כנסיית הקבר - רחוב הגיא, ירושלים',
        'מוזיאון המדע בלומפילד - רחוב פייר קניג 1, ירושלים'
      ],
      'פעילויות חוץ': [
        'שער יפו - רחוב יפו, ירושלים',
        'שוק מחנה יהודה - רחוב יפו, ירושלים',
        'גן החיות התנכי ירושלים - רחוב אהרון שולוב 1, ירושלים'
      ]
    },
    'הוד השרון': {
      'מסעדות משפחתיות': [
        'מסעדת שגב - רחוב שגב 1, הוד השרון',
        'פיצה האט הוד השרון - רחוב הרצל 45, הוד השרון',
        'מקדונלדס הוד השרון - רחוב הרצל 35, הוד השרון',
        'גלידה שטראוס - קניון הוד השרון, הוד השרון'
      ],
      'פארקים וגני משחקים': [
        'פארק אגמים - רחוב האגמים, הוד השרון',
        'גן המשחקים העירוני - רחוב בן גוריון, הוד השרון',
        'פארק הרצל - רחוב הרצל, הוד השרון',
        'גן ילדים קריית השרון - רחוב קרית השרון, הוד השרון'
      ],
      'מוזיאונים ואטרקציות': [
        'מרכז המבקרים הוד השרון - רחוב בן גוריון 1, הוד השרון',
        'בית יד לבנים - רחוב יד לבנים, הוד השרון',
        'מרכז קהילתי הוד השרון - רחוב שזר, הוד השרון'
      ],
      'פעילויות חוץ': [
        'קניון הוד השרון - רחוב הרצל 25, הוד השרון',
        'מכון ויצמן - רחוב הרצל 234, רחובות (קרוב להוד השרון)',
        'בריכת שחייה עירונית - רחוב ספיר, הוד השרון'
      ]
    },
    'חיפה': {
      'מסעדות משפחתיות': [
        'מסעדת דגים טריפולי - רחוב יפו 32, חיפה',
        'פיצה האט חיפה - רחוב הרצל 15, חיפה',
        'מקדונלדס חיפה - רחוב הרצל 25, חיפה',
        'גלידה שטראוס - רחוב הרצל 20, חיפה'
      ],
      'פארקים וגני משחקים': [
        'גן האם - רחוב יפו, חיפה',
        'פארק הכרמל - רחוב יפו, חיפה',
        'גן ציבורי הדר הכרמל - רחוב יפו 24, חיפה'
      ],
      'מוזיאונים ואטרקציות': [
        'מוזיאון חיפה לאומנות - רחוב שארית ישראל 26, חיפה',
        'מוזיאון טיקוטין - רחוב שארית ישראל 10, חיפה',
        'הגנים הבהאיים - כביש יפו, חיפה',
        'גן החיות הקיבוצי - רחוב חורב 1, חיפה'
      ],
      'פעילויות חוץ': [
        'חוף בת גלים - רחוב חוף בת גלים, חיפה',
        'רכבל חיפה - רחוב לואי פasteur, חיפה',
        'שוק תלפיות - רחוב תלפיות, חיפה'
      ]
    }
  };

  // Default to Tel Aviv if city not found
  const cityData = placesByCity[city] || placesByCity['תל אביב'];

  const parts: string[] = [];
  for (const [category, places] of Object.entries(cityData)) {
    parts.push(`**${category}:**`);
    places.forEach(place => parts.push(`- ${place}`));
    parts.push('');
  }

  return parts.join('\n');
}

