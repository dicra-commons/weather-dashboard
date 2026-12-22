import { Alert, AlertsFile, CityForecast, DistrictOutlook, ForecastDay, HourlySeries, NowcastAlert, StationReading, WeatherData } from "./types";

// IMD readings and forecasts come one place at a time from the lookup (prod /weather/api/, pre-prod /api/), which
// picks the nearest fresh station and forecast city. Only Sachet's public alerts are a file next to the page.
const API_URL = import.meta.env.VITE_WEATHER_API_URL || `${import.meta.env.BASE_URL}api/`;
const DATA_URL = import.meta.env.VITE_WEATHER_DATA_URL || `${import.meta.env.BASE_URL}data/`;
// A reading older than this is not shown as current weather (the lookup uses the same limit).
const FRESH_HOURS = 3;

type Nearby = {
  generated_at: string | null;
  station: StationReading | null;
  forecast: CityForecast | null;
  history?: HourlySeries | null; // absent until the sync has written history.json
  district?: DistrictOutlook | null; // absent until the lookup knows the district forecasts
};

// Rounded to about 1 km: CloudFront caches answers per place, and the exact position stays in the browser.
const lookups = new Map<string, Promise<Nearby>>();
const lookup = (lat: number, lon: number): Promise<Nearby> => {
  const key = `lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`;
  if (!lookups.has(key)) {
    const answer = fetch(`${API_URL}nearby?${key}`).then((res) => {
      if (!res.ok) throw new Error(`weather lookup ${res.status}`);
      return res.json() as Promise<Nearby>;
    });
    answer.catch(() => lookups.delete(key)); // a failure is retried on the next request
    lookups.set(key, answer);
  }
  return lookups.get(key)!;
};

let alertsFile: Promise<AlertsFile> | null = null;
const loadAlerts = () =>
  (alertsFile ??= fetch(`${DATA_URL}alerts.json`)
    .then((res) => (res.ok ? (res.json() as Promise<AlertsFile>) : { generated_at: "", alerts: [] }))
    .catch(() => ({ generated_at: "", alerts: [] })));

// Answers are kept for the visit. When new readings are due the page drops them and asks again.
export const clearDataCache = () => {
  lookups.clear();
  alertsFile = null;
};

// The sync runs every 15 minutes, matching IMD's feed, and its readings reach the page about 4 minutes after it writes
// them: the lookup rereads its files every minute and CloudFront keeps an answer for 2. This is the first such time
// after now, from when the data on screen was made, rounded up to 5 minutes; a missed run moves it on by 15 minutes.
const RUN_EVERY = 15 * 60_000;
const SEEN_AFTER_RUN = 4 * 60_000;
export const nextUpdate = (generatedAt: string | null | undefined, now = Date.now()): number | null => {
  const made = Date.parse(generatedAt ?? "");
  if (isNaN(made)) return null;
  const runs = Math.max(1, Math.floor((now - made - SEEN_AFTER_RUN) / RUN_EVERY) + 1);
  return Math.ceil((made + runs * RUN_EVERY + SEEN_AFTER_RUN) / 300_000) * 300_000;
};

export const distanceKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};


export const iconFor = (text?: string | null): string => {
  const t = (text || "").toLowerCase();
  if (/thunder|lightning|squall/.test(t)) return "cloud-lightning";
  if (/rain|shower|drizzle/.test(t)) return "cloud-rain";
  if (/fog|mist|haze|smoke|dust/.test(t)) return "cloud-fog";
  if (/partly|becoming/.test(t)) return "cloud-sun";
  if (/cloud|overcast/.test(t)) return "cloud";
  if (/clear|sunny/.test(t)) return "sun";
  return "cloud";
};

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compass = (deg: number | null) => (deg == null ? "" : COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]);

const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const mapDays = (city: CityForecast): ForecastDay[] =>
  city.days
    .filter((d) => d.date >= todayInIndia())
    .map((d) => ({
      date: d.date,
      day: new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short" }),
      maxTemp: d.max,
      minTemp: d.min,
      condition: d.text || "Not available",
      icon: iconFor(d.text),
    }));

const LEVELS: Alert["level"][] = ["red", "orange", "yellow", "green"];

// Sachet's alert tidied for reading: stray spaces out of the area ("Baramati "), IMD's AP and NP written out, the
// events as a list in sentence case with repeats dropped ("FOG" and "Fog" both arrive).
const mapAlert = (a: NowcastAlert, lat: number, lon: number, listed: boolean): Alert => {
  const color = (a.color || "").toLowerCase() as Alert["level"];
  const events = (a.events || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return {
    id: a.id,
    category: a.category,
    area: (a.area || "").replace(/\s+/g, " ").trim().replace(/ AP$/, " Airport").replace(/ NP$/, " National Park"),
    events: [...new Set(events)].map((e) => e[0].toUpperCase() + e.slice(1)),
    level: LEVELS.includes(color) ? color : "yellow",
    start: a.start || a.end || "",
    end: a.end || a.start || "",
    lat: a.lat,
    lon: a.lon,
    distanceKm: a.lat != null && a.lon != null ? distanceKm(lat, lon, a.lat, a.lon) : null,
    listed,
  };
};

export async function fetchForecastByLocation(latitude: number, longitude: number): Promise<WeatherData> {
  const [near, alertsFile] = await Promise.all([lookup(latitude, longitude), loadAlerts()]);
  const now = Date.now();

  const reading = near.station;
  const history = near.history?.hours?.length ? near.history : null;
  // IMD sends wind 0 for a station with no wind sensor. The sync leaves the wind series out when a whole day was 0,
  // so 0 with no series is no reading, and 0 with one is a calm hour.
  const noWind = reading?.wind_kmh === 0 && history != null && !history.wind;
  // Sachet takes some alerts out of its list before their end. Only an alert the sync saw there on its last run is
  // in force. A file from before the sync recorded that has no "seen", and every alert in it counts as listed.
  const tracked = alertsFile.alerts.some((a) => a.seen);
  const station = reading
    ? {
        id: reading.id,
        name: reading.name || "Unnamed station",
        district: reading.district,
        state: reading.state,
        latitude: reading.lat,
        longitude: reading.lon,
        distanceKm: distanceKm(latitude, longitude, reading.lat, reading.lon),
        lastUpdated: reading.time,
        stale: now - Date.parse(reading.time) > FRESH_HOURS * 3600_000,
      }
    : null;
  const current = reading
    ? {
        temp: reading.temp,
        feelsLike: reading.feels_like,
        condition: reading.condition || "Not reported",
        humidity: reading.rh,
        windSpeed: noWind ? null : reading.wind_kmh,
        windDir: compass(reading.wind_dir),
        pressure: reading.mslp,
        rainToday: reading.rain_mm,
        icon: iconFor(reading.condition),
      }
    : null;

  const city = near.forecast;
  const districtDays = (near.district?.days ?? []).filter((d) => d.date >= todayInIndia());
  return {
    station,
    current,
    history,
    daily: city ? mapDays(city) : [],
    district: near.district?.issued && districtDays.length ? { ...near.district, days: districtDays } : null,
    updatedAt: near.generated_at ?? "",
    forecastSource: city
      ? { city: city.name || "IMD city", distanceKm: distanceKm(latitude, longitude, city.lat, city.lon), issued: city.issued }
      : null,
    alerts: alertsFile.alerts
      .map((a) => mapAlert(a, latitude, longitude, !tracked || a.seen === alertsFile.generated_at))
      .filter((a) => !Number.isNaN(Date.parse(a.end))), // a row with no time at all cannot be placed
  };
}
