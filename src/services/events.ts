import fetch from 'node-fetch';
import { config } from '../config.js';
import { readConfig } from '../storage/userConfig.js';
import { getUserProfile } from '../storage/userProfile.js';
import { verifyPlaceExists, getVerifiedPlaces } from './llm.js';

export type NearbyEvent = {
  name: string;
  when: string;
  address?: string;
  url?: string;
  source: 'llm' | 'mock'; // 'llm' means verified by LLM, 'mock' means unverified
};

// Get nearby events - use LLM to verify places exist
export async function getNearbyFamilyEvents(chatId?: string | number): Promise<NearbyEvent[]> {
  const results: NearbyEvent[] = [];
  
  // Get user profile if available (only source for city/location)
  const userProfile = chatId ? getUserProfile(chatId) : null;
  
  // City MUST come from user profile - no fallback to config
  const city = userProfile?.city;
  const lat = userProfile?.homeLat;
  const lon = userProfile?.homeLon;
  
  // If no city in profile, we can't proceed
  if (!city) {
    console.warn(`No city in user profile for chatId ${chatId} - cannot fetch events`);
    return [];
  }
  
  // Use LLM to get verified playgrounds and parks
  if (config.llmApiKey && lat !== undefined && lon !== undefined) {
    try {
      const verifiedPlaces = await getVerifiedPlaces(
        city,
        lat,
        lon
      );
      
      for (const place of verifiedPlaces) {
        results.push({
          name: place.name,
          when: 'כל היום',
          address: place.address,
          source: 'llm' as any // Verified by LLM
        });
      }
    } catch (e) {
      console.error('Error fetching verified places from LLM:', e);
    }
  }
  
  // Verify mock places with LLM if available - but be strict!
  const mockPlaces = mockIdeas();
  const knownFakePlaces = ['גן ההסתדרות', 'גן מלץ'];
  
  for (const mockPlace of mockPlaces) {
    // Skip known fake places
    if (knownFakePlaces.some(fake => mockPlace.name.includes(fake))) {
      continue;
    }
    
    if (config.llmApiKey) {
      try {
        const verification = await verifyPlaceExists(mockPlace.name, city);
        // Only accept if exists AND confidence is high or medium (not low)
        if (verification.exists && (verification.confidence === 'high' || verification.confidence === 'medium')) {
          results.push({
            name: verification.verifiedName || mockPlace.name,
            when: mockPlace.when,
            address: verification.address || mockPlace.address,
            source: 'llm' as any
          });
        } else {
          console.log(`Skipping ${mockPlace.name} - not verified (confidence: ${verification.confidence})`);
        }
      } catch (e) {
        // If verification fails, don't add - better safe than sorry
        console.warn(`Could not verify ${mockPlace.name}:`, e);
      }
    } else {
      // No LLM - don't add mock places to avoid fake suggestions
      // Only add if explicitly requested by user
      console.warn(`No LLM API key - skipping ${mockPlace.name} to avoid unverified places`);
    }
  }
  
  // Remove duplicates
  const uniqueResults: NearbyEvent[] = [];
  for (const result of results) {
    const isDuplicate = uniqueResults.some(r => 
      r.name === result.name || 
      (r.address && result.address && r.address === result.address)
    );
    if (!isDuplicate) {
      uniqueResults.push(result);
    }
  }
  
  return uniqueResults.slice(0, 15);
}

// Removed Google Maps and Eventbrite APIs - now using LLM only

function mockIdeas(): NearbyEvent[] {
  // Fallback playgrounds - only used if LLM API is not available
  // These are NOT verified and should be marked as such
  // IMPORTANT: Use LLM API key to get verified locations!
  return [
    { name: 'גינת ארבע עונות', when: 'כל היום', address: 'הוד השרון', source: 'mock' },
    { name: 'גינת מרכז דוד', when: 'כל היום', address: 'הוד השרון', source: 'mock' },
    { name: 'פארק האגם', when: 'כל היום', address: 'הוד השרון', source: 'mock' },
    { name: 'גן שעשועים שכונתי', when: 'כל היום', address: 'הוד השרון', source: 'mock' }
  ];
}

