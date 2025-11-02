import { WeatherSummary } from './services/weather.js';
import { NearbyEvent } from './services/events.js';
import { ParsedRequest } from './agent/textParser.js';
import { isActivityOnCooldown } from './storage/activities.js';

export type Recommendation = {
  title: string;
  reason: string;
};

// Helper function to clean place names from JSON artifacts
function cleanName(name: string): string {
  if (!name) return 'מקום לא מזוהה';
  let cleaned = name.toString();
  // Remove JSON artifacts like "name": or "type":
  cleaned = cleaned.replace(/^\s*"name"\s*:\s*["']?/i, '')
                   .replace(/^\s*"type"\s*:\s*["']?/i, '')
                   .replace(/^["']|["']$/g, '')
                   .replace(/["']?\s*$/, '')
                   .trim();
  // If still contains JSON structure, extract value
  const jsonMatch = cleaned.match(/^\s*"name"\s*:\s*"([^"]+)"|^\s*"type"\s*:\s*"([^"]+)"/i);
  if (jsonMatch) {
    cleaned = jsonMatch[1] || jsonMatch[2] || cleaned;
  }
  return cleaned || 'מקום לא מזוהה';
}

export function buildRecommendations(weather: WeatherSummary[], events: NearbyEvent[]): Recommendation[] {
  const recs: Recommendation[] = [];

  const weekend = weather.filter(w => {
    const dow = new Date(w.date).getDay();
    return dow === 5 || dow === 6; // Fri/Sat
  });

  const goodDays = weekend.filter(w => (Number.isFinite(w.tempDayC) ? w.tempDayC < 33 : true) && (w.rainMm ?? 0) < 2);
  const hotDays = weekend.filter(w => Number.isFinite(w.tempDayC) && w.tempDayC >= 33);
  const rainyDays = weekend.filter(w => (w.rainMm ?? 0) >= 2);

  // Prioritize verified playgrounds and parks
  const playgrounds = events.filter(e => {
    const isPlayground = /גן|גינת|פארק|שעשועים|park|playground/i.test(e.name);
    // Prefer LLM-verified sources
    return isPlayground && (e.source === 'llm' || 
           (e.source === 'mock' && !events.some(ev => ev.source === 'llm')));
  });

  if (goodDays.length) {
    // Good weather - perfect for playgrounds (skip if on cooldown)
    for (const pg of playgrounds.slice(0, 3)) {
      if (isActivityOnCooldown(pg.name, pg.address)) {
        continue; // Skip activities on cooldown
      }
      const verifiedNote = pg.source === 'llm' ? ' (מאומת)' : '';
      recs.push({ title: cleanName(pg.name), reason: `מזג אוויר נעים — מושלם לגינת משחקים${verifiedNote}` });
    }
    // Add other events if we have space
    const otherEvents = events.filter(e => !playgrounds.includes(e));
    for (const ev of otherEvents.slice(0, 3 - recs.length)) {
      recs.push({ title: cleanName(ev.name), reason: 'מזג אוויר נעים — בחוץ עדיף' });
    }
  }
  if (hotDays.length) {
    // Hot weather - suggest shaded playgrounds
    if (playgrounds.length > 0) {
      recs.push({ title: `${cleanName(playgrounds[0].name)} (בצל)`, reason: 'גינת משחקים עם צל מתאימה לשעות החמות' });
    }
    recs.push({ title: 'בריכה/ים בשעות מוקדמות', reason: 'חם — כדאי מים או צל' });
  }
  if (rainyDays.length) {
    recs.push({ title: 'פעילות בבית: משחקי קופסה/אפייה', reason: 'גשום — בבית נוח יותר' });
    recs.push({ title: 'מרכז קפיצה מקורה/ג׳ימבורי', reason: 'הוצאת אנרגיה בפנים' });
  }

  if (!recs.length) {
    // Default - prioritize playgrounds
    for (const pg of playgrounds.slice(0, 3)) {
      recs.push({ title: cleanName(pg.name), reason: 'גינת משחקים/פארק קרוב' });
    }
    // Add other events if needed
    const otherEvents = events.filter(e => !playgrounds.includes(e));
    for (const ev of otherEvents.slice(0, 3 - recs.length)) {
      recs.push({ title: cleanName(ev.name), reason: 'אפשרות טובה לכל מזג אוויר' });
    }
  }

  return recs.slice(0, 6);
}

/**
 * Get specific places based on request preferences
 */
function getSpecificPlacesForRequest(parsed: ParsedRequest, city: string = 'תל אביב'): string[] {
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
    }
  };

  const cityData = placesByCity[city] || placesByCity['תל אביב'];
  const result: string[] = [];

  // Add places based on preferences
  if (parsed.preferences.includes('food') || parsed.preferences.includes('restaurant')) {
    result.push(...cityData['מסעדות משפחתיות']);
  }

  if (parsed.preferences.includes('outdoor') || parsed.preferences.includes('activity')) {
    result.push(...cityData['פארקים וגני משחקים']);
  }

  if (parsed.preferences.includes('culture') || parsed.preferences.includes('indoor')) {
    result.push(...cityData['מוזיאונים ואטרקציות']);
  }

  // If no specific preferences, return a mix
  if (result.length === 0) {
    result.push(...cityData['מסעדות משפחתיות'].slice(0, 2));
    result.push(...cityData['פארקים וגני משחקים'].slice(0, 2));
    result.push(...cityData['מוזיאונים ואטרקציות'].slice(0, 1));
  }

  return result.slice(0, 6); // Limit to 6 places
}

export function buildCustomRecommendations(
  weather: WeatherSummary[],
  events: NearbyEvent[],
  parsed: ParsedRequest,
  userCity?: string
): Recommendation[] {
  const recs: Recommendation[] = [];

  // Find weather for the requested date
  let targetWeather: WeatherSummary | null = null;
  if (parsed.date) {
    const targetDateStr = parsed.date.toISOString().slice(0, 10);
    targetWeather = weather.find(w => w.date === targetDateStr) || null;
  }

  // Prioritize verified playgrounds and parks from events
  // 'llm' source means verified by LLM, 'mock' means unverified
  const playgrounds = events.filter(e => {
    const isPlayground = /גן|גינת|פארק|שעשועים|park|playground/i.test(e.name);
    // Prefer LLM-verified sources
    return isPlayground && (e.source === 'llm' || 
           (e.source === 'mock' && !events.some(ev => ev.source === 'llm')));
  });

  // Add verified playgrounds first (skip if on cooldown)
  for (const pg of playgrounds.slice(0, 3)) {
    // Check if this activity is on cooldown
    if (isActivityOnCooldown(pg.name, pg.address)) {
      continue; // Skip activities that were done recently
    }
    
    const cleanTitle = cleanName(pg.name);
    
    let reason = 'גינת משחקים/פארק קרוב';
    if (pg.source === 'llm') {
      reason += ' (מאומת)';
    }
    if (parsed.preferences.includes('food') || parsed.preferences.includes('restaurant')) {
      reason = 'גינת משחקים עם אפשרות לפיקניק' + (pg.source === 'llm' ? ' (מאומת)' : '');
    }
    if (parsed.startTime && parsed.endTime) {
      reason += ` - מתאים לשעות ${parsed.startTime}-${parsed.endTime}`;
    }
    recs.push({
      title: cleanTitle,
      reason: pg.address ? `${reason} (${pg.address})` : reason
    });
  }

  // Time-based recommendations
  if (parsed.startTime && parsed.endTime) {
    const startHour = parseInt(parsed.startTime.split(':')[0]);
    const endHour = parseInt(parsed.endTime.split(':')[0]);
    const duration = endHour - startHour;

    // Evening time (after 16:00) - good for dinner and activities
    if (startHour >= 16) {
      if (parsed.preferences.includes('food') || parsed.preferences.includes('restaurant')) {
        // Add playground with food option
        if (playgrounds.length > 0) {
    recs.push({
      title: `${cleanName(playgrounds[0].name)} עם פיקניק`,
      reason: `ארוחת ערב בין ${parsed.startTime} ל-${parsed.endTime} בגינת משחקים`
    });
        }
        recs.push({
          title: 'מסעדה משפחתית באזור',
          reason: `ארוחת ערב בין ${parsed.startTime} ל-${parsed.endTime}`
        });
      } else {
        // No food preference - suggest playgrounds
        if (playgrounds.length > 0) {
        recs.push({
          title: cleanName(playgrounds[0].name),
          reason: `פעילות בגינת משחקים בין ${parsed.startTime} ל-${parsed.endTime}`
        });
        }
      }
    }

    // Afternoon time (14:00-17:00)
    if (startHour >= 14 && startHour < 16) {
      if (targetWeather) {
        if (targetWeather.tempDayC >= 30) {
          // Hot weather - suggest shaded playgrounds or water
          if (playgrounds.length > 0) {
            recs.push({
              title: `${cleanName(playgrounds[0].name)} (בצל)`,
              reason: 'גינת משחקים עם צל מתאים לשעות החמות'
            });
          }
        } else if (targetWeather.rainMm && targetWeather.rainMm > 0) {
          // Rainy - but if they want outdoor, suggest covered areas
          recs.push({
            title: 'גן שעשועים מקורה (אם קיים)',
            reason: 'מתאים למזג אוויר גשום'
          });
        } else {
          // Nice weather - perfect for playgrounds
          if (playgrounds.length > 0) {
            recs.push({
              title: cleanName(playgrounds[0].name),
              reason: 'מזג אוויר נעים - מושלם לגינת משחקים'
            });
          }
        }
      }
    }
  }

  // Food preferences - use specific places
  if (parsed.preferences.includes('food') || parsed.preferences.includes('restaurant')) {
    const specificFoodPlaces = getSpecificPlacesForRequest(parsed, userCity);
    for (const place of specificFoodPlaces.slice(0, 2)) {
      recs.push({
        title: place,
        reason: 'מסעדה משפחתית עם מרחב לילדים'
      });
    }

    // Also add playgrounds with picnic option
    if (playgrounds.length > 0) {
      recs.push({
        title: `${cleanName(playgrounds[0].name)} עם פיקניק`,
        reason: 'גינת משחקים עם אפשרות לאוכל'
      });
    }
  }

  // Family/kids constraint - prioritize playgrounds
  if (parsed.constraints.includes('family') || parsed.constraints.includes('kids')) {
    // Playgrounds are already added, but emphasize them
    if (playgrounds.length > 0 && !recs.some(r => r.title === cleanName(playgrounds[0].name))) {
      recs.push({
        title: cleanName(playgrounds[0].name),
        reason: 'גינת משחקים מושלמת למשפחה עם ילדים'
      });
    }
  }

  // Add remaining real playgrounds/parks
  for (const ev of playgrounds.slice(recs.length)) {
    if (recs.length < 6) {
      recs.push({
        title: cleanName(ev.name),
        reason: ev.address ? `גינת משחקים/פארק (${ev.address})` : 'גינת משחקים/פארק קרוב'
      });
    }
  }

  // Add other events if we have space
  const otherEvents = events.filter(e => !playgrounds.includes(e));
  for (const ev of otherEvents.slice(0, 2)) {
    if (recs.length < 6) {
      recs.push({
        title: cleanName(ev.name),
        reason: ev.address ? `באזור: ${ev.address}` : 'אפשרות טובה'
      });
    }
  }

  // Ensure we have enough recommendations - always provide at least 3
  if (recs.length < 3) {
    // Try to add more playgrounds/events
    const allPlaygrounds = events.filter(e => 
      /גן|גינת|פארק|שעשועים|park|playground/i.test(e.name)
    );
    
    for (const pg of allPlaygrounds) {
      if (recs.length >= 6) break;
      const cleanTitle = cleanName(pg.name);
      // Skip if already added
      if (recs.some(r => r.title === cleanTitle)) continue;
      // Skip if on cooldown
      if (isActivityOnCooldown(pg.name, pg.address)) continue;
      
      recs.push({
        title: cleanTitle,
        reason: pg.address ? `גינת משחקים/פארק קרוב (${pg.address})` : 'גינת משחקים/פארק קרוב'
      });
    }
    
    // Add other events if we still don't have enough
    const otherEvents = events.filter(e => 
      !/גן|גינת|פארק|שעשועים|park|playground/i.test(e.name) &&
      !recs.some(r => r.title === cleanName(e.name))
    );
    for (const ev of otherEvents.slice(0, 6 - recs.length)) {
      recs.push({
        title: cleanName(ev.name),
        reason: ev.address ? `באזור (${ev.address})` : 'אפשרות טובה'
      });
    }
    
    // Last resort: add default suggestions if still not enough
    if (recs.length < 3) {
      const specificPlaces = getSpecificPlacesForRequest(parsed, userCity);
      for (const place of specificPlaces.slice(0, 3 - recs.length)) {
        // Determine category based on place name
        let reason = 'פעילות מתאימה למשפחה';
        if (place.includes('פיצה') || place.includes('מקדונלדס') || place.includes('מסעדה')) {
          reason = 'מסעדה משפחתית עם מרחב לילדים';
        } else if (place.includes('פארק') || place.includes('גן')) {
          reason = 'פעילות חופשית עם הילדים';
        } else if (place.includes('מוזיאון') || place.includes('מרכז')) {
          reason = 'חוויה לימודית ומעניינת';
        }

        recs.push({
          title: place,
          reason: reason
        });
      }
    }
  }

  return recs.slice(0, 6);
}

