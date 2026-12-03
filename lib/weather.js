// Cuaca lewat OpenWeatherMap. API key dari .env (WEATHER_API_KEY).
import { config } from '../config.js';

export async function getWeather(city) {
  if (!config.weatherApiKey) throw new Error('WEATHER_NOT_CONFIGURED');
  const url = 'https://api.openweathermap.org/data/2.5/weather'
    + `?q=${encodeURIComponent(city)}&appid=${config.weatherApiKey}&units=metric&lang=id`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (res.status === 404) throw new Error('CITY_NOT_FOUND');
  if (!res.ok) throw new Error('WEATHER_FAILED');
  const d = await res.json();
  return [
    `🌤 *Cuaca ${d.name}${d.sys?.country ? `, ${d.sys.country}` : ''}*`,
    d.weather?.[0]?.description || '-',
    `🌡 Suhu: ${d.main.temp} °C (terasa ${d.main.feels_like} °C)`,
    `💧 Kelembapan: ${d.main.humidity}%`,
    `💨 Angin: ${d.wind.speed} m/s`,
  ].join('\n');
}
