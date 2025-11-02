import fetch from 'node-fetch';
import { config } from '../config.js';

export type LLMProvider = 'openai' | 'anthropic' | 'google';

export interface LLMConfig {
  provider: LLMProvider;
  apiKey: string;
  model?: string;
}

/**
 * Verify if a place exists using LLM knowledge
 */
export async function verifyPlaceExists(placeName: string, city: string): Promise<{
  exists: boolean;
  verifiedName?: string;
  address?: string;
  confidence: 'high' | 'medium' | 'low';
}> {
  if (!config.llmApiKey) {
    // No LLM API key - return unverified
    return { exists: false, confidence: 'low' };
  }

  const llmConfig: LLMConfig = {
    provider: (config.llmProvider as LLMProvider) || 'openai',
    apiKey: config.llmApiKey,
    model: config.llmModel
  };

  try {
    const prompt = `אתה עוזר שמאמת מידע על מקומות בישראל. חשוב מאוד: החזר רק מקומות שאתה בטוח ב-100% שקיימים בפועל!

שם המקום: "${placeName}"
עיר: "${city}"

חשוב מאוד:
- אם אינך בטוח ב-100% שהמקום קיים, החזר exists: false
- אם המקום לא קיים בעיר ${city}, החזר exists: false
- אל תמציא מקומות או תנחש - רק מקומות שאתה יודע שקיימים בוודאות

החזר תשובה בפורמט JSON:
{
  "exists": true/false,
  "verifiedName": "השם המדויק של המקום כפי שהוא מופיע ב-Google Maps או ב-Wikipedia (רק אם קיים!)",
  "address": "כתובת מדויקת אם יש",
  "confidence": "high/medium/low",
  "reason": "סיבה קצרה - למה אתה בטוח שהמקום קיים או לא קיים"
}

אם אינך בטוח שהמקום קיים, החזר exists: false, confidence: "low".`;

    const result = await callLLM(llmConfig, prompt);
    
    try {
      const parsed = JSON.parse(result);
      // Only accept places with high confidence, or medium with explicit verification
      const confidence = parsed.confidence || 'low';
      const exists = parsed.exists === true;
      
      // Reject if confidence is low
      if (exists && confidence === 'low') {
        return { exists: false, confidence: 'low' };
      }
      
      return {
        exists: exists && (confidence === 'high' || confidence === 'medium'),
        verifiedName: parsed.verifiedName || placeName,
        address: parsed.address,
        confidence: confidence as 'high' | 'medium' | 'low'
      };
    } catch {
      // If JSON parsing fails, check if LLM said it exists
      const lowerResult = result.toLowerCase();
      const exists = lowerResult.includes('קיים') || lowerResult.includes('exists') || 
                     lowerResult.includes('true') || lowerResult.includes('כן');
      return {
        exists,
        verifiedName: placeName,
        confidence: exists ? 'medium' : 'low'
      };
    }
  } catch (error) {
    console.error('LLM verification error:', error);
    return { exists: false, confidence: 'low' };
  }
}

/**
 * Get verified playgrounds and parks using LLM
 */
export async function getVerifiedPlaces(
  city: string,
  lat: number,
  lon: number
): Promise<Array<{ name: string; address?: string; verified: boolean }>> {
  if (!config.llmApiKey) {
    return [];
  }

  const llmConfig: LLMConfig = {
    provider: (config.llmProvider as LLMProvider) || 'openai',
    apiKey: config.llmApiKey,
    model: config.llmModel
  };

  try {
    const prompt = `אתה עוזר שמכין רשימת גנים ופארקים בעיר ${city} בישראל.

חשוב מאוד: החזר רק מקומות שאתה בטוח ב-100% שקיימים בפועל בעיר ${city}!

אם אינך בטוח לגבי מקום מסוים, אל תכלול אותו ברשימה.
אל תמציא שמות של מקומות - רק מקומות שאתה יודע בוודאות שקיימים.

רשימת מקומות לא תקפים שלא קיימים ב-${city} (אל תכלול אותם!):
- גן ההסתדרות
- גן מלץ
- כל מקום שאתה לא בטוח בו

החזר תשובה בפורמט JSON:
{
  "places": [
    {
      "name": "שם המקום המדויק (רק אם אתה בטוח ב-100% שהוא קיים!)",
      "address": "כתובת מדויקת אם יש",
      "type": "גן/גינת משחקים/פארק",
      "confidence": "high"
    }
  ]
}

חשוב: אם אינך בטוח לגבי מקום, אל תכלול אותו! עדיף רשימה קצרה של מקומות אמיתיים מאשר רשימה ארוכה עם מקומות לא קיימים.`;

    const result = await callLLM(llmConfig, prompt);
    
    try {
      const parsed = JSON.parse(result);
      if (parsed.places && Array.isArray(parsed.places)) {
        // Filter out places with low confidence or known fake places
        const knownFakePlaces = ['גן ההסתדרות', 'גן מלץ', 'גן ההסתדרות הוד השרון', 'גן מלץ הוד השרון'];
        
        return parsed.places
          .filter((p: any) => {
            // Make sure p.name is a string, not an object
            const nameStr = typeof p.name === 'string' ? p.name : (p.name?.name || p.name || '').toString();
            const name = nameStr.toLowerCase();
            // Reject known fake places
            if (knownFakePlaces.some(fake => name.includes(fake.toLowerCase()))) {
              return false;
            }
            // Only accept high confidence places
            return p.confidence === 'high' || !p.confidence; // Accept if no confidence specified (assume verified)
          })
          .map((p: any) => {
            // Extract name properly - handle both string and object cases
            let name = p.name;
            if (typeof name === 'object' && name !== null) {
              name = name.name || name.type || JSON.stringify(name);
            }
            if (typeof name !== 'string') {
              name = String(name || 'מקום לא מזוהה');
            }
            // Clean up name - remove JSON artifacts like "name": or "type":
            name = name.replace(/^["']|["']$/g, '') // Remove quotes
                      .replace(/^\s*"name"\s*:\s*["']?/i, '') // Remove "name":
                      .replace(/^\s*"type"\s*:\s*["']?/i, '') // Remove "type":
                      .replace(/["']?\s*$/, '') // Remove trailing quotes
                      .trim();
            
            // If name still contains JSON structure, try to extract just the value
            const jsonMatch = name.match(/^\s*"name"\s*:\s*"([^"]+)"|^\s*"type"\s*:\s*"([^"]+)"/i);
            if (jsonMatch) {
              name = jsonMatch[1] || jsonMatch[2] || name;
            }
            
            return {
              name: name,
              address: typeof p.address === 'string' ? p.address : undefined,
              verified: true
            };
          });
      }
    } catch {
      // Try to extract place names from text response - but be very careful!
      const knownFakePlaces = ['גן ההסתדרות', 'גן מלץ'];
      const lines = result.split('\n').filter((l: string) => l.trim());
      const places: Array<{ name: string; address?: string; verified: boolean }> = [];
      
      for (const line of lines) {
        if (/גן|גינת|פארק/.test(line)) {
          const match = line.match(/(?:^|\s)([^,\n]+(?:גן|גינת|פארק)[^,\n]*)/);
          if (match) {
            const placeName = match[1].trim();
            // Reject known fake places
            const isFake = knownFakePlaces.some(fake => placeName.includes(fake));
            if (!isFake) {
              places.push({ name: placeName, verified: true });
            }
          }
        }
      }
      
      return places.slice(0, 8);
    }
  } catch (error) {
    console.error('LLM places fetch error:', error);
  }

  return [];
}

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
          content: 'אתה עוזר שמספק מידע מדויק על מקומות בישראל. תמיד החזר תשובות בפורמט JSON כאשר מתבקש.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.1, // Lower temperature for more factual, less creative responses
      max_tokens: 1000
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
      max_tokens: 1000,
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

