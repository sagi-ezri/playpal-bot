import fetch from 'node-fetch';
import { config } from '../config.js';
import { readConfig } from '../storage/userConfig.js';
import { getUserProfile } from '../storage/userProfile.js';

export type WeatherSummary = {
  date: string;
  tempDayC: number;
  tempEveC: number;
  description: string;
  icon: string;
  rainMm?: number;
};

export async function getWeekendWeather(chatId?: string | number): Promise<WeatherSummary[]> {
  if (!config.openWeatherApiKey) throw new Error('Missing OPENWEATHER_API_KEY');
  
  // Get user profile if available (only source for location)
  const userProfile = chatId ? getUserProfile(chatId) : null;
  const lat = userProfile?.homeLat;
  const lon = userProfile?.homeLon;
  
  // If no location in profile, we can't fetch weather
  if (!lat || !lon) {
    console.warn(`No location in user profile for chatId ${chatId} - cannot fetch weather`);
    // Return empty array - better than crashing
    return [];
  }
  const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${config.openWeatherApiKey}&units=metric`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`OpenWeather error: ${res.status}`);
  const data = await res.json() as any;

  // OpenWeather 3-hour forecast: aggregate by day (today..+4)
  const byDay = new Map<string, { tempsDay: number[]; tempsEve: number[]; desc: string; icon: string; rain: number }>();
  for (const item of data.list as any[]) {
    const dtTxt: string = item.dt_txt; // "YYYY-MM-DD HH:mm:ss"
    const day = dtTxt.slice(0, 10);
    const hour = Number(dtTxt.slice(11, 13));
    const existing = byDay.get(day);
    const entry = existing ?? { tempsDay: [] as number[], tempsEve: [] as number[], desc: item.weather?.[0]?.description ?? '', icon: item.weather?.[0]?.icon ?? '', rain: 0 };
    const temp: number = item.main?.temp ?? 0;
    if (hour >= 10 && hour <= 16) entry.tempsDay.push(temp);
    if (hour >= 17 && hour <= 21) entry.tempsEve.push(temp);
    const rain = item.rain?.['3h'] ?? 0;
    entry.rain += rain;
    // Prefer the most recent description/icon
    entry.desc = item.weather?.[0]?.description ?? entry.desc;
    entry.icon = item.weather?.[0]?.icon ?? entry.icon;
    byDay.set(day, entry);
  }

  const results: WeatherSummary[] = [];
  for (const [day, agg] of byDay.entries()) {
    results.push({
      date: day,
      tempDayC: avg(agg.tempsDay),
      tempEveC: avg(agg.tempsEve),
      description: agg.desc,
      icon: agg.icon,
      rainMm: Number(agg.rain.toFixed(1))
    });
  }
  results.sort((a, b) => a.date.localeCompare(b.date));
  return results.slice(0, 4);
}

function avg(nums: number[]): number {
  if (!nums.length) return NaN;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));
}

