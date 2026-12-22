/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_WEATHER_API_URL?: string;
  readonly VITE_PLACE_API_URL?: string;
  readonly VITE_WEATHER_DATA_URL?: string;
  readonly VITE_DEFAULT_LATITUDE?: string;
  readonly VITE_DEFAULT_LONGITUDE?: string;
  readonly VITE_DEFAULT_LABEL?: string;
}
