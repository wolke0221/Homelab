import { getLogger } from './logger.js';

const log = getLogger('weather');

// Default: Dortmund (Hakans Standort — kann in Config ueberschrieben werden)
const DEFAULT_LAT = 51.51;
const DEFAULT_LNG = 7.47;
const DEFAULT_CITY = 'Dortmund';

const WMO_CODES = {
  0: '☀️ Klar',
  1: '🌤️ Überwiegend klar',
  2: '⛅ Teilweise bewölkt',
  3: '☁️ Bewölkt',
  45: '🌫️ Nebel',
  48: '🌫️ Nebel (Reif)',
  51: '🌦️ Leichter Nieselregen',
  53: '🌦️ Nieselregen',
  55: '🌧️ Starker Nieselregen',
  61: '🌧️ Leichter Regen',
  63: '🌧️ Regen',
  65: '🌧️ Starker Regen',
  71: '🌨️ Leichter Schnee',
  73: '🌨️ Schnee',
  75: '❄️ Starker Schnee',
  80: '🌦️ Regenschauer',
  81: '🌧️ Starke Schauer',
  82: '⛈️ Heftige Schauer',
  95: '⛈️ Gewitter',
  96: '⛈️ Gewitter mit Hagel',
  99: '⛈️ Starkes Gewitter',
};

/**
 * Get weather for a city using Open-Meteo (no API key needed).
 * Returns formatted text ready for Telegram.
 */
export async function getWeather(city) {
  try {
    // Step 1: Geocode city name
    const geo = await geocodeCity(city);
    if (!geo) return { error: `Stadt "${city}" nicht gefunden.` };

    // Step 2: Fetch weather
    const params = new URLSearchParams({
      latitude: String(geo.lat),
      longitude: String(geo.lng),
      current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'Europe/Berlin',
      forecast_days: '3',
    });

    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
    const data = await res.json();

    if (!data.current) return { error: 'Wetterdaten nicht verfügbar.' };

    // Format current
    const current = data.current;
    const weatherDesc = WMO_CODES[current.weather_code] || `Code ${current.weather_code}`;
    const cityName = geo.name || city;

    let text = `🌡️ *${cityName}* — Aktuell\n`;
    text += `${weatherDesc}\n`;
    text += `Temperatur: ${current.temperature_2m}°C\n`;
    text += `Luftfeuchtigkeit: ${current.relative_humidity_2m}%\n`;
    text += `Wind: ${current.wind_speed_10m} km/h\n`;

    // Format forecast
    if (data.daily) {
      text += `\n📅 *Vorhersage*\n`;
      const days = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
      for (let i = 0; i < Math.min(3, data.daily.time.length); i++) {
        const date = new Date(data.daily.time[i]);
        const dayName = i === 0 ? 'Heute' : i === 1 ? 'Morgen' : days[date.getDay()];
        const code = WMO_CODES[data.daily.weather_code[i]] || '';
        const min = data.daily.temperature_2m_min[i];
        const max = data.daily.temperature_2m_max[i];
        const rain = data.daily.precipitation_probability_max[i];
        text += `${dayName}: ${code} ${min}–${max}°C`;
        if (rain > 30) text += ` 🌧${rain}%`;
        text += '\n';
      }
    }

    log.info('Wetter abgerufen', { city: cityName });
    return { text, city: cityName };
  } catch (err) {
    log.error('Wetter Fehler', { error: err.message, city });
    return { error: `Wetterfehler: ${err.message}` };
  }
}

/**
 * Get weather for default location.
 */
export async function getDefaultWeather() {
  return getWeather(DEFAULT_CITY);
}

/**
 * Geocode a city name using Open-Meteo geocoding (no key needed).
 */
async function geocodeCity(city) {
  try {
    const params = new URLSearchParams({
      name: city,
      count: '1',
      language: 'de',
    });

    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`);
    const data = await res.json();

    if (!data.results?.length) return null;

    const r = data.results[0];
    return { lat: r.latitude, lng: r.longitude, name: r.name };
  } catch {
    return null;
  }
}
