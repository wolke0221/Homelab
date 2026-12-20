import { getLogger } from './logger.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const log = getLogger('google-api');

// Load .env if env vars are missing (run.sh may not have loaded it yet)
if (!process.env.GOOGLE_API_KEY) {
  try {
    const envPath = resolve(process.cwd(), '.env');
    const lines = readFileSync(envPath, 'utf-8').split('\n');
    for (const line of lines) {
      const m = line.match(/^([A-Z_]+)=(.+)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
    log.info('.env nachgeladen fuer Google API');
  } catch { /* .env not found — skip */ }
}

const API_KEY = process.env.GOOGLE_API_KEY || '';
const SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID || '';

log.info('Google API Init', { hasApiKey: !!API_KEY, hasSearchId: !!SEARCH_ENGINE_ID });

/**
 * Search for images via Google Custom Search API.
 * Returns array of { url, title, source, thumbnail }
 */
export async function searchImages(query, num = 3) {
  if (!API_KEY || !SEARCH_ENGINE_ID) {
    return { error: 'Google API nicht konfiguriert' };
  }

  const params = new URLSearchParams({
    key: API_KEY,
    cx: SEARCH_ENGINE_ID,
    q: query,
    searchType: 'image',
    num: String(Math.min(num, 10)),
    safe: 'active',
  });

  const url = `https://www.googleapis.com/customsearch/v1?${params}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      const body = await res.text();
      log.error('Google Search Fehler', { status: res.status, body: body.slice(0, 200) });
      return { error: `Google API Fehler: ${res.status}` };
    }

    const data = await res.json();
    const items = (data.items || []).map(item => ({
      url: item.link,
      title: item.title || '',
      source: item.displayLink || '',
      thumbnail: item.image?.thumbnailLink || item.link,
    }));

    log.info('Bildersuche', { query, results: items.length });
    return { images: items };
  } catch (err) {
    log.error('Google Search Netzwerkfehler', { error: err.message });
    return { error: `Netzwerkfehler: ${err.message}` };
  }
}

/**
 * Get a static map image URL for a location.
 * Returns a direct image URL (no API call needed — URL is the image).
 */
export function staticMapUrl(lat, lng, zoom = 14, size = '600x400') {
  if (!API_KEY) return null;

  const params = new URLSearchParams({
    center: `${lat},${lng}`,
    zoom: String(zoom),
    size,
    markers: `color:red|${lat},${lng}`,
    key: API_KEY,
  });

  return `https://maps.googleapis.com/maps/api/staticmap?${params}`;
}

/**
 * Geocode an address to lat/lng.
 */
export async function geocode(address) {
  if (!API_KEY) return { error: 'Google API nicht konfiguriert' };

  const params = new URLSearchParams({
    address,
    key: API_KEY,
  });

  try {
    const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`);
    const data = await res.json();

    if (data.status !== 'OK' || !data.results?.length) {
      return { error: `Geocoding: ${data.status}` };
    }

    const result = data.results[0];
    return {
      lat: result.geometry.location.lat,
      lng: result.geometry.location.lng,
      formatted: result.formatted_address,
    };
  } catch (err) {
    log.error('Geocoding Fehler', { error: err.message });
    return { error: err.message };
  }
}

/**
 * Search for nearby places.
 */
export async function searchPlaces(query, location) {
  if (!API_KEY) return { error: 'Google API nicht konfiguriert' };

  const params = new URLSearchParams({
    textQuery: query,
    key: API_KEY,
  });

  // If location provided, add bias
  const headers = { 'Content-Type': 'application/json' };
  const body = { textQuery: query };

  if (location) {
    body.locationBias = {
      circle: {
        center: { latitude: location.lat, longitude: location.lng },
        radius: 5000,
      },
    };
  }

  try {
    const res = await fetch(
      `https://places.googleapis.com/v1/places:searchText`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': API_KEY,
          'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.rating,places.userRatingCount',
        },
        body: JSON.stringify(body),
      }
    );

    const data = await res.json();
    const places = (data.places || []).slice(0, 5).map(p => ({
      name: p.displayName?.text || '',
      address: p.formattedAddress || '',
      rating: p.rating || null,
      reviews: p.userRatingCount || 0,
    }));

    return { places };
  } catch (err) {
    log.error('Places Fehler', { error: err.message });
    return { error: err.message };
  }
}
