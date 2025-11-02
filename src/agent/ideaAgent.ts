import { getWeekendWeather } from '../services/weather.js';
import { getNearbyFamilyEvents } from '../services/events.js';
import { buildRecommendations, buildCustomRecommendations } from '../recommendations.js';
import { parseFreeText, ParsedRequest } from './textParser.js';
import { getUserProfile } from '../storage/userProfile.js';
import { getAllActivities } from '../storage/activities.js';
import { generateSmartRecommendations } from '../services/smartRecommendations.js';

export type AgentInput = {
  preference?: string; // e.g., "indoor", "outdoor", "budget", free text
  parsedRequest?: ParsedRequest; // Optional pre-parsed request
};

export type AgentOutput = {
  summary: string;
  options: { title: string; reason: string }[];
  parsedInfo?: {
    date?: string;
    timeRange?: string;
    detectedNeeds?: string[];
  };
};

export async function runIdeaAgent(input: AgentInput = {}, chatId?: string | number): Promise<AgentOutput> {
  // Parse free text if provided
  let parsed: ParsedRequest | null = null;
  if (input.preference && !input.parsedRequest) {
    parsed = parseFreeText(input.preference);
  } else if (input.parsedRequest) {
    parsed = input.parsedRequest;
  }

  // Get user profile if available
  const userProfile = chatId ? getUserProfile(chatId) : null;

  const [weather, events] = await Promise.all([
    getWeekendWeather(chatId),
    getNearbyFamilyEvents(chatId)
  ]);

  let options: { title: string; reason: string }[];

  // Try to use LLM-powered smart recommendations if:
  // 1. LLM is configured
  // 2. User has completed onboarding (has profile)
  // 3. User has at least some activity history OR specific request
  const allActivities = getAllActivities();
  // For now, use all activities (TODO: filter by chatId when we add that field)
  const activities = allActivities;
  const shouldUseSmartRecommendations = 
    userProfile && 
    userProfile.onboardingComplete && 
    (activities.length > 0 || (parsed && (parsed.date || parsed.startTime || parsed.preferences.length > 0)));

  if (shouldUseSmartRecommendations) {
    try {
      const smartRecs = await generateSmartRecommendations(
        userProfile,
        activities,
        weather,
        events,
        parsed
      );
      
      // If we got good recommendations from LLM, use them
      if (smartRecs.length >= 3) {
        options = smartRecs;
      } else {
        // Fallback to regular recommendations
        if (parsed && (parsed.date || parsed.startTime || parsed.preferences.length > 0)) {
          options = buildCustomRecommendations(weather, events, parsed, userProfile?.city);
        } else {
          options = buildRecommendations(weather, events);
        }
      }
    } catch (error) {
      console.error('Error generating smart recommendations, using fallback:', error);
      // Fallback to regular recommendations
      if (parsed && (parsed.date || parsed.startTime || parsed.preferences.length > 0)) {
        options = buildCustomRecommendations(weather, events, parsed, userProfile?.city);
      } else {
        options = buildRecommendations(weather, events);
      }
    }
  } else {
    // Use regular recommendations if no profile or no LLM
    if (parsed && (parsed.date || parsed.startTime || parsed.preferences.length > 0)) {
      options = buildCustomRecommendations(weather, events, parsed, userProfile?.city);
    } else {
      options = buildRecommendations(weather, events);
    }
  }

  // Apply preference filters
  if (parsed) {
    // Filter by preferences
    if (parsed.preferences.includes('indoor')) {
      options = options.filter(o => 
        /מוזיאון|מקורה|בית|קולנוע|ספריה|מרכז|ג'ימבורי/.test(o.title) || 
        /בית|ממוזג|פנים/.test(o.reason)
      );
    }
    if (parsed.preferences.includes('outdoor')) {
      options = options.filter(o => 
        /פארק|ים|טיול|אופניים|חוץ/.test(o.title) || 
        /בחוץ|צל|נעים/.test(o.reason)
      );
    }
    if (parsed.preferences.includes('food') || parsed.preferences.includes('restaurant')) {
      // Add food options if not already present
      const hasFood = options.some(o => /מסעדה|אוכל|ארוחה/.test(o.title));
      if (!hasFood) {
        options.unshift({
          title: 'מסעדה משפחתית באזור',
          reason: 'ארוחת ערב משותפת עם הילדים'
        });
      }
    }
    if (parsed.preferences.includes('water')) {
      const waterOptions = options.filter(o => /ים|בריכה|שחייה/.test(o.title) || /מים/.test(o.reason));
      // Only filter if we have water options, otherwise keep all options
      if (waterOptions.length > 0) {
        options = waterOptions;
      }
    }
    if (parsed.preferences.includes('free')) {
      options = options.filter(o => /חינם|פיקניק|פארק|טיול/.test(o.title));
    }
  } else {
    // Fallback to simple preference filter
    const pref = input.preference?.toLowerCase();
    if (pref?.includes('indoor')) {
      options = options.filter(o => /מוזיאון|מקורה|בית|קולנוע|ספריה/.test(o.title) || /בית|ממוזג|פנים/.test(o.reason)) || options;
    } else if (pref?.includes('outdoor')) {
      options = options.filter(o => /פארק|ים|טיול|אופניים|חוץ/.test(o.title) || /בחוץ|צל|נעים/.test(o.reason)) || options;
    }
  }

  // Build summary
  let summary = 'רעיונות מותאמים';
  const summaryParts: string[] = [];
  
  if (parsed) {
    if (parsed.date) {
      const dateStr = formatDateHebrew(parsed.date);
      summaryParts.push(dateStr);
    }
    if (parsed.startTime && parsed.endTime) {
      summaryParts.push(`${parsed.startTime}-${parsed.endTime}`);
    } else if (parsed.startTime) {
      summaryParts.push(`מ-${parsed.startTime}`);
    }
    if (parsed.preferences.length > 0) {
      const prefNames = parsed.preferences.map(p => {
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
      });
      summaryParts.push(prefNames.join(', '));
    }
  } else if (input.preference) {
    summaryParts.push(input.preference);
  }

  if (summaryParts.length > 0) {
    summary += ` (${summaryParts.join(', ')})`;
  }

  // Build parsed info for response
  const parsedInfo: AgentOutput['parsedInfo'] = parsed ? {
    date: parsed.date ? formatDateHebrew(parsed.date) : undefined,
    timeRange: parsed.startTime && parsed.endTime ? `${parsed.startTime}-${parsed.endTime}` : 
               parsed.startTime ? `מ-${parsed.startTime}` : undefined,
    detectedNeeds: [...parsed.preferences, ...parsed.constraints]
  } : undefined;

  return { summary, options: options.slice(0, 6), parsedInfo };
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

