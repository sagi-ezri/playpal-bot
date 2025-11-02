import { UserProfile, createOrUpdateUserProfile, getUserProfile } from '../storage/userProfile.js';
import { sendTelegramMessage } from './telegram.js';
import { readConfig, writeConfig } from '../storage/userConfig.js';
import { config } from '../config.js';
import fetch from 'node-fetch';

export type OnboardingStep = 
  | 'welcome'
  | 'city'
  | 'address'
  | 'numChildren'
  | 'childrenAges'
  | 'hasCar'
  | 'preferences'
  | 'complete';

const PREFERENCES_QUESTION = '✨ איזה סוגי פעילויות אתה מעדיף? (למשל: פארקים, מוזיאונים, ים, מסעדות - אפשר "דלג")';
const COMPLETION_MESSAGE = '✅ מעולה! כל ההגדרות נשמרו! 🎊\n\nעכשיו אתה יכול לשאול אותי על פעילויות:\n• כתבו בטקסט חופשי: "מחר משעה 16:00 עד 18:30 כולל מקום לאכול ערב"\n• או השתמשו בפקודות: NOW, PLAN, HELP\n\nאני אתאים את ההצעות בדיוק למה שאתה צריך! 💪';

const ONBOARDING_QUESTIONS: Record<OnboardingStep, string> = {
  welcome: '👋 שלום! אני PlayPal - הבוט שלך למציאת פעילויות משפחתיות מושלמות! 🎉\n\nאני אעזור לך למצוא פעילויות מותאמות אישית עם הילדים לפי מזג האוויר, העדפות שלך והסטוריה שלך.\n\nבואו נתחיל! 🚀\n\n📍 איפה אתה גר? (כתוב את שם העיר)',
  city: '📍 איזה כתובת בעיר? (אופציונלי - אפשר לדלג עם "דלג" או "skip")',
  address: '👨‍👩‍👧‍👦 כמה ילדים יש לך? (כתוב מספר, למשל: 2)',
  numChildren: '🎂 מה הגילאים של הילדים? (למשל: 3,5,8 או "דלג" אם לא רלוונטי)',
  childrenAges: '🚗 יש לך רכב? (כתוב: כן/לא)',
  hasCar: PREFERENCES_QUESTION,
  preferences: COMPLETION_MESSAGE,
  complete: ''
};

export async function handleOnboardingStep(
  chatId: string | number,
  text: string
): Promise<{ step: OnboardingStep; message?: string; complete: boolean }> {
  let profile = getUserProfile(chatId);

  // If no profile exists, create one and start from city step
  if (!profile) {
    profile = createOrUpdateUserProfile(chatId, { onboardingStep: 'city' });
  }

  const currentStep = (profile.onboardingStep || 'city') as OnboardingStep;

  console.log(`[handleOnboardingStep] Current step: ${currentStep}, text: "${text}"`);

  // Handle skip command - IMPORTANT: Check this FIRST before processing
  const textLower = text.toLowerCase().trim();
  if (textLower === 'דלג' || textLower === 'skip') {
    console.log(`[handleOnboardingStep] User wants to skip step: ${currentStep}`);
    return await handleSkip(chatId, currentStep);
  }

  switch (currentStep) {
    case 'welcome':
      // If we're at welcome step, user just responded - treat as city
      return await handleCity(chatId, text);
    case 'city':
      // User is providing city name
      return await handleCity(chatId, text);
    
    case 'address':
      return handleAddress(chatId, text);
    
    case 'numChildren':
      return handleNumChildren(chatId, text);
    
    case 'childrenAges':
      return handleChildrenAges(chatId, text);
    
    case 'hasCar':
      return handleHasCar(chatId, text);
    
    case 'preferences':
      return handlePreferences(chatId, text);
    
    default:
      console.log(`[handleOnboardingStep] Unknown step or complete: ${currentStep}`);
      return { step: 'complete', complete: true };
  }
}

async function geocodeCity(city: string): Promise<{ lat: number; lon: number } | null> {
  // Try OpenWeather Geocoding API first (free)
  if (config.openWeatherApiKey) {
    try {
      const url = `http://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(city)},Israel&limit=1&appid=${config.openWeatherApiKey}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json() as any[];
        if (data && data.length > 0 && data[0].lat && data[0].lon) {
          return { lat: data[0].lat, lon: data[0].lon };
        }
      }
    } catch (e) {
      console.warn('OpenWeather geocoding failed:', e);
    }
  }
  
  // Fallback: hardcoded coordinates for major Israeli cities
  const cityCoordinates: Record<string, { lat: number; lon: number }> = {
    'תל אביב': { lat: 32.0853, lon: 34.7818 },
    'תל אביב יפו': { lat: 32.0853, lon: 34.7818 },
    'ירושלים': { lat: 31.7683, lon: 35.2137 },
    'חיפה': { lat: 32.7940, lon: 34.9896 },
    'באר שבע': { lat: 31.2529, lon: 34.7915 },
    'הוד השרון': { lat: 32.1594, lon: 34.8932 },
    'רעננה': { lat: 32.1853, lon: 34.8726 },
    'הרצליה': { lat: 32.1644, lon: 34.8436 },
    'רמת גן': { lat: 32.0853, lon: 34.8024 },
    'פתח תקווה': { lat: 32.0871, lon: 34.8876 }
  };
  
  // Check Hebrew names
  if (cityCoordinates[city]) {
    return cityCoordinates[city];
  }
  
  // Check English names (if city is in English)
  const cityLower = city.toLowerCase();
  for (const [key, coords] of Object.entries(cityCoordinates)) {
    // Try to match - simple approach
    if (key.toLowerCase().includes(cityLower) || cityLower.includes(key.toLowerCase())) {
      return coords;
    }
  }
  
  return null;
}

async function handleCity(chatId: string | number, text: string): Promise<{ step: OnboardingStep; message?: string; complete: boolean }> {
  const city = text.trim();
  if (!city || city.length < 2) {
    return {
      step: 'city' as OnboardingStep,
      message: 'אנא הזן שם עיר תקין',
      complete: false
    };
  }
  
  // Try to geocode the city
  const coords = await geocodeCity(city);
  
  const updates: Partial<UserProfile> = {
    city,
    onboardingStep: 'address'
  };
  
  if (coords) {
    updates.homeLat = coords.lat;
    updates.homeLon = coords.lon;
  }
  
  createOrUpdateUserProfile(chatId, updates);
  
  // City is saved in user profile only, not in userConfig
  
  return {
    step: 'address' as OnboardingStep,
    message: ONBOARDING_QUESTIONS.address,
    complete: false
  };
}

function handleAddress(chatId: string | number, text: string): { step: OnboardingStep; message?: string; complete: boolean } {
  const address = text.trim();
  if (address && address !== 'דלג' && address !== 'skip') {
    createOrUpdateUserProfile(chatId, {
      address,
      onboardingStep: 'numChildren'
    });
  } else {
    createOrUpdateUserProfile(chatId, {
      onboardingStep: 'numChildren'
    });
  }
  
  return {
    step: 'numChildren',
    message: ONBOARDING_QUESTIONS.numChildren,
    complete: false
  };
}

function handleNumChildren(chatId: string | number, text: string): { step: OnboardingStep; message?: string; complete: boolean } {
  const num = parseInt(text.trim());
  if (isNaN(num) || num < 0 || num > 20) {
    return {
      step: 'numChildren' as OnboardingStep,
      message: 'אנא הזן מספר תקין בין 0 ל-20',
      complete: false
    };
  }
  
  createOrUpdateUserProfile(chatId, {
    numChildren: num,
    onboardingStep: num > 0 ? 'childrenAges' : 'hasCar'
  });
  
  const nextQuestion = num > 0 ? ONBOARDING_QUESTIONS.childrenAges : ONBOARDING_QUESTIONS.hasCar;
  
  return {
    step: (num > 0 ? 'childrenAges' : 'hasCar') as OnboardingStep,
    message: nextQuestion,
    complete: false
  };
}

function handleChildrenAges(chatId: string | number, text: string): { step: OnboardingStep; message?: string; complete: boolean } {
  const agesStr = text.trim();
  if (agesStr === 'דלג' || agesStr === 'skip') {
    createOrUpdateUserProfile(chatId, {
      onboardingStep: 'hasCar'
    });
    return {
      step: 'hasCar',
      message: ONBOARDING_QUESTIONS.hasCar,
      complete: false
    };
  }
  
  const ages = agesStr.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n) && n > 0 && n < 20);
  if (ages.length === 0) {
    return {
      step: 'childrenAges' as OnboardingStep,
      message: 'אנא הזן גילאים תקינים (למשל: 3,5,8)',
      complete: false
    };
  }
  
  createOrUpdateUserProfile(chatId, {
    childrenAges: ages,
    onboardingStep: 'hasCar'
  });
  
  return {
    step: 'hasCar' as OnboardingStep,
    message: ONBOARDING_QUESTIONS.hasCar,
    complete: false
  };
}

function handleHasCar(chatId: string | number, text: string): { step: OnboardingStep; message?: string; complete: boolean } {
  const hasCar = /כן|yes|יש|true|1/.test(text.toLowerCase());
  
  createOrUpdateUserProfile(chatId, {
    hasCar,
    onboardingStep: 'preferences'
  });
  
  return {
    step: 'preferences',
    message: PREFERENCES_QUESTION,
    complete: false
  };
}

function handlePreferences(chatId: string | number, text: string): { step: OnboardingStep; message?: string; complete: boolean } {
  const prefs = text.trim().toLowerCase();
  
  // Save preferences if provided (not skip)
  if (prefs && prefs !== 'דלג' && prefs !== 'skip') {
    const preferredActivities = text.split(',').map(s => s.trim()).filter(s => s.length > 0);
    createOrUpdateUserProfile(chatId, {
      preferredActivities,
      onboardingComplete: true,
      onboardingStep: 'complete'
    });
  } else {
    // User skipped - mark as complete anyway
    createOrUpdateUserProfile(chatId, {
      onboardingComplete: true,
      onboardingStep: 'complete'
    });
  }
  
  // Always return completion message (ONBOARDING_QUESTIONS.preferences contains the completion message)
  return {
    step: 'complete' as OnboardingStep,
    message: ONBOARDING_QUESTIONS.preferences,
    complete: true
  };
}

async function handleSkip(chatId: string | number, step: OnboardingStep): Promise<{ step: OnboardingStep; message?: string; complete: boolean }> {
  console.log(`[handleSkip] Skipping step: ${step}`);
  
  switch (step) {
    case 'address':
      return handleAddress(chatId, 'דלג');
    case 'childrenAges':
      return handleChildrenAges(chatId, 'דלג');
    case 'preferences':
      // For preferences, complete the onboarding
      return handlePreferences(chatId, 'דלג');
    default:
      // Can't skip this step
      return {
        step: step as OnboardingStep,
        message: ONBOARDING_QUESTIONS[step],
        complete: false
      };
  }
}

export async function startOnboarding(chatId: string | number): Promise<void> {
  const profile = getUserProfile(chatId);
  
  // Always reset onboarding when /start is pressed, unless already complete
  if (profile && profile.onboardingComplete) {
    await sendTelegramMessage(chatId, 'הפרופיל שלך כבר הוגדר. אם תרצה לעדכן פרטים, השתמש בפקודות SET.');
    return;
  }
  
  // Reset onboarding state - set to 'city' (not 'welcome') since welcome message is shown now
  createOrUpdateUserProfile(chatId, { 
    onboardingStep: 'city',
    onboardingComplete: false 
  });
  
  await sendTelegramMessage(chatId, ONBOARDING_QUESTIONS.welcome);
}

export function isInOnboarding(chatId: string | number): boolean {
  const profile = getUserProfile(chatId);

  console.log(`[isInOnboarding] Checking chatId: ${chatId}, profile:`, JSON.stringify(profile));

  // No profile = not in onboarding
  if (!profile) {
    console.log(`[isInOnboarding] No profile found for chatId: ${chatId}`);
    return false;
  }

  // If onboarding is marked complete, not in onboarding
  if (profile.onboardingComplete === true) {
    console.log(`[isInOnboarding] Onboarding complete for chatId: ${chatId}`);
    return false;
  }

  // If onboardingStep is 'complete', not in onboarding
  if (profile.onboardingStep === 'complete') {
    console.log(`[isInOnboarding] Onboarding step is complete for chatId: ${chatId}`);
    return false;
  }

  // If onboardingStep exists and is not complete, user is in onboarding
  // This includes: 'welcome', 'city', 'address', 'numChildren', 'childrenAges', 'hasCar', 'preferences'
  const inOnboarding = profile.onboardingStep !== undefined && profile.onboardingStep !== 'complete';
  
  console.log(`[isInOnboarding] Result for chatId ${chatId}: ${inOnboarding}, step: ${profile.onboardingStep}`);
  return inOnboarding;
}

