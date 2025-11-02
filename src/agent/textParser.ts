/**
 * Parser for free-form Hebrew text to extract:
 * - Dates (מחר, היום, ביום שני, etc.)
 * - Times (16:00, 16.00, 4 בערב, etc.)
 * - Preferences (אוכל, מקום לאכול, פארק, etc.)
 * - Constraints (עם הילדים, במחיר סביר, etc.)
 */

export type ParsedRequest = {
  date?: Date;
  startTime?: string; // HH:mm format
  endTime?: string; // HH:mm format
  preferences: string[];
  constraints: string[];
  originalText: string;
};

export function parseFreeText(text: string): ParsedRequest {
  const lower = text.toLowerCase();
  const result: ParsedRequest = {
    preferences: [],
    constraints: [],
    originalText: text
  };

  // Parse date
  const dateMatch = parseDate(lower);
  if (dateMatch) {
    result.date = dateMatch;
  }

  // Parse times
  const times = parseTimes(text);
  if (times.start) result.startTime = times.start;
  if (times.end) result.endTime = times.end;

  // Parse preferences
  result.preferences = parsePreferences(lower);

  // Parse constraints
  result.constraints = parseConstraints(lower);

  return result;
}

function parseDate(text: string): Date | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // מחר / מחרתיים
  if (text.includes('מחר') && !text.includes('מחרתיים')) {
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow;
  }
  if (text.includes('מחרתיים')) {
    const dayAfter = new Date(today);
    dayAfter.setDate(dayAfter.getDate() + 2);
    return dayAfter;
  }

  // היום
  if (text.includes('היום')) {
    return today;
  }

  // יום בשבוע (יום ראשון, ביום שני, וכו')
  const dayNames: { [key: string]: number } = {
    'ראשון': 0, 'שני': 1, 'שלישי': 2, 'רביעי': 3,
    'חמישי': 4, 'שישי': 5, 'שבת': 6
  };

  for (const [dayName, dayNum] of Object.entries(dayNames)) {
    if (text.includes(dayName)) {
      const targetDay = new Date(today);
      const currentDay = today.getDay();
      let daysToAdd = dayNum - currentDay;
      if (daysToAdd <= 0) daysToAdd += 7; // Next week
      targetDay.setDate(targetDay.getDate() + daysToAdd);
      return targetDay;
    }
  }

  // תאריך מספרי (לדוגמה: "15 לחודש", "ב-20")
  const numericDateMatch = text.match(/(\d{1,2})\s*(?:ל|ב-|ב|בתאריך)/);
  if (numericDateMatch) {
    const day = parseInt(numericDateMatch[1]);
    if (day >= 1 && day <= 31) {
      const targetDate = new Date(today);
      targetDate.setDate(day);
      // אם התאריך כבר עבר החודש, נקח את החודש הבא
      if (targetDate < today) {
        targetDate.setMonth(targetDate.getMonth() + 1);
      }
      return targetDate;
    }
  }

  return null;
}

function parseTimes(text: string): { start?: string; end?: string } {
  const result: { start?: string; end?: string } = {};

  // Try "משעה X עד Y" pattern first - handles both "16:00" and "16.00" formats
  const rangeMatch = text.match(/משעה\s*(\d{1,2})[:.](\d{2})\s*עד\s*(?:שעה\s*)?(\d{1,2})[:.](\d{2})/i);
  if (rangeMatch) {
    const startHour = parseInt(rangeMatch[1]);
    const startMin = parseInt(rangeMatch[2]);
    const endHour = parseInt(rangeMatch[3]);
    const endMin = parseInt(rangeMatch[4]);
    
    result.start = `${startHour.toString().padStart(2, '0')}:${startMin.toString().padStart(2, '0')}`;
    result.end = `${endHour.toString().padStart(2, '0')}:${endMin.toString().padStart(2, '0')}`;
    return result;
  }
  
  // Try "משעה X עד Y" without minutes
  const rangeMatchSimple = text.match(/משעה\s*(\d{1,2})\s*עד\s*(?:שעה\s*)?(\d{1,2})/i);
  if (rangeMatchSimple) {
    const startHour = parseInt(rangeMatchSimple[1]);
    const endHour = parseInt(rangeMatchSimple[2]);
    result.start = `${startHour.toString().padStart(2, '0')}:00`;
    result.end = `${endHour.toString().padStart(2, '0')}:00`;
    return result;
  }

  // Try "X-Y" or "X עד Y" pattern
  const simpleRangeMatch = text.match(/(\d{1,2})[:.](\d{2})\s*(?:-|עד)\s*(\d{1,2})[:.](\d{2})/);
  if (simpleRangeMatch) {
    result.start = `${simpleRangeMatch[1].padStart(2, '0')}:${simpleRangeMatch[2]}`;
    result.end = `${simpleRangeMatch[3].padStart(2, '0')}:${simpleRangeMatch[4]}`;
    return result;
  }

  // Single time patterns
  const singleTimeMatch = text.match(/(\d{1,2})[:.](\d{2})/);
  if (singleTimeMatch) {
    const hour = parseInt(singleTimeMatch[1]);
    const min = parseInt(singleTimeMatch[2]);
    result.start = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
  }

  // Handle "4 בערב" format
  const eveningMatch = text.match(/(\d{1,2})\s*בערב/);
  if (eveningMatch) {
    const hour = parseInt(eveningMatch[1]);
    if (hour < 12) {
      result.start = `${(hour + 12).toString().padStart(2, '0')}:00`;
    } else {
      result.start = `${hour.toString().padStart(2, '0')}:00`;
    }
  }

  return result;
}

function parsePreferences(text: string): string[] {
  const preferences: string[] = [];

  // Food-related - also handle "א.ערב" abbreviation
  if (text.match(/אוכל|א\.ערב|ארוחת ערב|לאכול|מסעדה|מקום.*אכול|ארוחה|נאכל|לאכול/)) {
    preferences.push('food');
    preferences.push('restaurant');
  }

  // Activity types
  if (text.match(/פארק|טבע|חוץ|outdoor/)) {
    preferences.push('outdoor');
  }
  if (text.match(/מוזיאון|מקורה|בית|indoor|ממוזג/)) {
    preferences.push('indoor');
  }
  // Match water-related terms (but not "ערב" which contains "ים")
  if (text.match(/\bים\b|חוף|בריכה|שחייה|לחוף|הים|בים/)) {
    preferences.push('water');
  }
  if (text.match(/פעילות|ספורט|אופניים|טיול/)) {
    preferences.push('activity');
  }
  if (text.match(/תרבות|תיאטרון|קולנוע|קונצרט/)) {
    preferences.push('culture');
  }

  // Budget
  if (text.match(/חינם|חינמי|בחינם|free/)) {
    preferences.push('free');
  }
  if (text.match(/מחיר|חסכוני|זול|budget/)) {
    preferences.push('budget');
  }

  return preferences;
}

function parseConstraints(text: string): string[] {
  const constraints: string[] = [];

  // Family-related
  if (text.match(/עם הילדים|עם הילד|עם הילדה|משפחה|ילדים/)) {
    constraints.push('family');
    constraints.push('kids');
  }

  // Duration
  if (text.match(/קצר|שעה|שעתיים/)) {
    constraints.push('short');
  }
  if (text.match(/ארוך|יום|כל היום/)) {
    constraints.push('long');
  }

  // Weather
  if (text.match(/גשום|גשם|מקורה|בפנים/)) {
    constraints.push('indoor');
  }
  if (text.match(/שמש|חם|בחוץ/)) {
    constraints.push('outdoor');
  }

  return constraints;
}

