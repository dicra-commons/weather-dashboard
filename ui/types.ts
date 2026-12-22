export interface WeatherStation {
  id: string;
  name: string;
  district?: string | null;
  state?: string | null;
  latitude: number;
  longitude: number;
  distanceKm: number;
  lastUpdated: string;
  stale: boolean;
}

export interface CurrentWeather {
  temp: number | null;
  feelsLike: number | null;
  condition: string;
  humidity: number | null;
  windSpeed: number | null;
  windDir: string;
  pressure: number | null;
  rainToday: number | null; // mm since 08:30 IST, as IMD counts a rainfall day
  icon: string;
}

// The station's readings of the last 24 hours, one value an hour. A parameter the station does not report is absent.
export type HourlyKey = 'temp' | 'rh' | 'wind' | 'mslp' | 'rain';
export type HourlySeries = { hours: string[] } & Partial<Record<HourlyKey, (number | null)[]>>;

export interface ForecastDay {
  date: string;
  day: string;
  maxTemp: number | null;
  minTemp: number | null;
  condition: string;
  icon: string;
}

// IMD's forecast for a district: how widely rain is expected on each of five days, and what it warns of
export interface DistrictDay {
  date: string;
  spread: string; // IMD's word: Dry, Isolated, Scattered, Fairly Widespread, Widespread
  share: number | null; // the upper end of the share of the district's stations that word stands for, 0 for a dry day
  events: string[] | null; // null: IMD's warnings hold no such day for this district
  color: Alert['level'] | null;
}
export interface DistrictOutlook { name: string; state: string | null; issued: string; days: DistrictDay[] } // issued: the day IMD wrote it

export interface ForecastSource {
  city: string;
  distanceKm: number;
  issued: string;
}

// One Sachet nowcast alert as the page shows it, with its distance from the place the page is for.
export interface Alert {
  id: string;
  category: string | null; // Thunderstorm, Rain, Fog, Snow, Others
  area: string;
  events: string[]; // what the alert warns of, "Light rain", none for Others
  level: 'red' | 'orange' | 'yellow' | 'green'; // IMD's colour code
  start: string; // UTC ISO
  end: string;
  lat: number | null;
  lon: number | null;
  distanceKm: number | null;
  listed: boolean; // in Sachet's list when the sync last looked: Sachet takes some alerts out before their end
}

export interface WeatherData {
  station: WeatherStation | null;
  current: CurrentWeather | null;
  history: HourlySeries | null;
  daily: ForecastDay[];
  forecastSource: ForecastSource | null;
  district: DistrictOutlook | null; // of the nearest station, from today on
  updatedAt: string; // when the sync job last published the station readings (UTC ISO)
  alerts: Alert[]; // every alert of the last 7 days, in force or over: the alerts card sorts them out
}

// Files written by the sync job (python -m sync) next to the page, under data/ -----------
export interface StationReading {
  id: string;
  name: string | null;
  district: string | null;
  state: string | null;
  lat: number;
  lon: number;
  time: string; // UTC ISO
  temp: number | null;
  temp_min: number | null;
  temp_max: number | null;
  feels_like: number | null;
  rh: number | null;
  wind_kmh: number | null;
  wind_max_kmh: number | null;
  wind_dir: number | null;
  mslp: number | null;
  rain_mm: number | null;
  condition: string | null;
}

export interface CityForecast {
  code: string;
  name: string | null;
  lat: number;
  lon: number;
  issued: string;
  days: { date: string; max: number | null; min: number | null; text: string | null }[];
}

export interface NowcastAlert {
  id: string;
  severity: string | null;
  color: string | null;
  category: string | null;
  area: string | null;
  events: string | null;
  start: string | null;
  end: string | null;
  lat: number | null;
  lon: number | null;
  seen?: string | null; // the sync run that last found it in Sachet's list
}

export interface LatestFile { generated_at: string; stations: StationReading[] }
export interface ForecastFile { generated_at: string; cities: CityForecast[] }
export interface AlertsFile { generated_at: string; alerts: NowcastAlert[] }
