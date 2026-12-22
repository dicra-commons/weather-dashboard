import React, { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, IControl, Map as GlMap } from 'maplibre-gl';
import type { Flavor } from '@protomaps/basemaps';
import { MapPin } from 'lucide-react';
import { WeatherStation } from '../types';
import { useI18n } from '../i18n';

type Props = {
  station: WeatherStation;
  origin: { lat: number; lon: number; label?: string };
};

// DiCRA's own base map of India, the one the other DiCRA dashboards draw: one file of vector tiles on DiCRA's CDN with
// its fonts and icons. The page asks no outside map service for tiles.
const BASEMAP = 'https://d3jnlkrsl22dlr.cloudfront.net/dicra-dev/basemap';
// The map stays on India: the box the page's places and stations lie in (65 to 100 east, 5 to 40 north) with room
// around it, so a place on the coast or in Ladakh can still sit in the middle. The file itself covers more.
// The widest view is the one where this box just covers the map: all of India on a phone, a band across it on a desktop.
const INDIA: [number, number, number, number] = [60, 0, 105, 42];
// The tiles stop at zoom 12. Two levels closer they are still sharp, being lines and not pictures.
const CLOSEST = 14;
// Room around the two pins: a name is up to 160px wide, the station's sits above its pin, the place's under its dot,
// and the buttons take the right edge.
const PADDING = { top: 80, bottom: 72, left: 84, right: 100 };

// The other dashboards draw this base map near white, as a ground for their data layers, with the town names off.
// Here the map is the content, so it is the same data in Protomaps' light colours, warmed to sit on this page.
const COLOURS: Partial<Flavor> = {
  background: '#F4F1EA',
  earth: '#F4F1EA',
  water: '#B5D5E2',
  buildings: '#E3DED3',
  boundaries: '#8F8A7C',
  city_label: '#3D3D3A',
  city_label_halo: '#F4F1EA',
  state_label: '#8A8173',
  state_label_halo: '#F4F1EA',
  country_label: '#6B705C',
  ocean_label: '#5E8494',
};

const STATION = '#e07b39';
const PLACE = '#4d7c2f';
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

type Engine = { gl: typeof import('maplibre-gl'); layers: ReturnType<typeof import('@protomaps/basemaps').layers> };

// MapLibre, the tile reader and the map's style are their own download, fetched when the map card first shows.
let engine: Promise<Engine> | null = null;
const loadEngine = () =>
  (engine ??= Promise.all([
    import('maplibre-gl'),
    import('pmtiles'),
    import('@protomaps/basemaps'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ])
    .then(([gl, pmtiles, basemaps, worker]) => {
      gl.setWorkerUrl(worker.default);
      gl.addProtocol('pmtiles', new pmtiles.Protocol().tile);
      return { gl, layers: basemaps.layers('protomaps', { ...basemaps.namedFlavor('light'), ...COLOURS }, { lang: 'en' }) };
    })
    .catch((err) => {
      engine = null; // a failed download is tried again the next time the card shows
      throw err;
    }));

// A pin is plain DOM that MapLibre moves with the map. The station is a drop pin with its name above, the place a dot
// with its name below, so the two names do not sit on each other when station and place are close.
const pin = (kind: 'station' | 'place', name: string, label: string) => {
  const el = document.createElement('div');
  el.className = `map-pin map-pin-${kind}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${label}: ${name}`);
  el.innerHTML =
    kind === 'station'
      ? `<svg width="30" height="38" viewBox="0 0 32 40" aria-hidden="true"><path d="M16 1C8.8 1 3 6.8 3 14c0 9.4 13 25 13 25s13-15.6 13-25C29 6.8 23.2 1 16 1Z" fill="${STATION}" stroke="#fff" stroke-width="2"/><circle cx="16" cy="14" r="5" fill="#fff"/></svg>`
      : '<span class="map-pin-dot"></span>';
  const text = document.createElement('span');
  text.className = 'map-pin-name';
  text.dir = 'auto';
  text.textContent = name; // a name is data, never markup
  if (kind === 'station') el.prepend(text);
  else el.append(text);
  return el;
};

// One more button under + and -: back to the station and the place together.
const resetButton = (title: string, onClick: () => void): IControl => {
  const group = document.createElement('div');
  group.className = 'maplibregl-ctrl maplibregl-ctrl-group';
  const button = document.createElement('button');
  button.type = 'button';
  button.title = title;
  button.setAttribute('aria-label', title);
  button.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="margin:auto;display:block"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
  button.onclick = onClick;
  group.append(button);
  return { onAdd: () => group, onRemove: () => group.remove() };
};

const NOTHING = { type: 'FeatureCollection' as const, features: [] };

export const MapBlock: React.FC<Props> = ({ station, origin }) => {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement | null>(null);
  // the map on screen once its style is in. A new language builds a new map, a new place moves this one.
  const [live, setLive] = useState<{ gl: Engine['gl']; map: GlMap } | null>(null);
  const [failed, setFailed] = useState(false);
  const showBoth = useRef<(animate: boolean) => void>(() => undefined);
  const placed = useRef<GlMap | null>(null);

  const at: [number, number] = [station.longitude, station.latitude];
  const from: [number, number] = [origin.lon, origin.lat];
  const same = Math.abs(at[0] - from[0]) < 1e-5 && Math.abs(at[1] - from[1]) < 1e-5;
  const placeName = origin.label?.split(',')[0].trim() || t('map.yourLocation');
  const wheelHint = t('map.wheelHint', { key: MAC ? '⌘' : 'Ctrl' });
  const touchHint = t('map.touchHint');
  const stationLabel = t('map.station');
  const placeLabel = t('map.location');
  // the words MapLibre shows itself. Joined, so the map is rebuilt when a word changes and not on every render.
  const words = [t('map.title'), t('map.zoomIn'), t('map.zoomOut'), t('map.fullscreen'), t('map.exitFullscreen'), t('map.reset'), wheelHint, touchHint].join('\n');
  const first = useRef({ at, from, same });
  first.current = { at, from, same };

  // Pins, the line between them and the view. Declared before the map itself so that on leaving the page the pins go first.
  useEffect(() => {
    if (!live) return;
    const { gl, map } = live;
    const pins = [new gl.Marker({ element: pin('station', station.name, stationLabel), anchor: 'bottom' }).setLngLat(at).addTo(map)];
    if (!same) {
      // the dot is 18px and sits on the place itself, its name hangs under it
      pins.push(new gl.Marker({ element: pin('place', placeName, placeLabel), anchor: 'top', offset: [0, -9] }).setLngLat(from).addTo(map));
    }
    (map.getSource('link') as GeoJSONSource | undefined)?.setData(
      same ? NOTHING : { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [from, at] } }
    );
    showBoth.current = (animate) =>
      same
        ? map.flyTo({ center: at, zoom: 11, animate })
        : map.fitBounds(new gl.LngLatBounds(from, from).extend(at), { padding: PADDING, maxZoom: 12, maxDuration: 2500, animate });
    // The map opens on the two pins. A place picked later is flown to (not for a visitor who asked for less motion:
    // MapLibre then jumps).
    showBoth.current(placed.current === map);
    placed.current = map;
    return () => pins.forEach((p) => p.remove());
    // station and origin are new objects at every refresh of the readings: only a new position or name redraws
  }, [live, at[0], at[1], from[0], from[1], station.name, placeName, stationLabel, placeLabel]);

  useEffect(() => {
    let gone = false;
    let map: GlMap | undefined;
    loadEngine()
      .then(({ gl, layers }) => {
        if (gone || !box.current) return;
        const [title, zoomIn, zoomOut, fullscreen, exitFullscreen, reset, wheel, touch] = words.split('\n');
        const start = first.current;
        const made = new gl.Map({
          container: box.current,
          style: {
            version: 8,
            glyphs: `${BASEMAP}/fonts/{fontstack}/{range}.pbf`,
            sprite: `${BASEMAP}/sprites/v4/light`,
            sources: {
              protomaps: {
                type: 'vector',
                url: `pmtiles://${BASEMAP}/india-basemap.pmtiles`,
                attribution: '<a href="https://github.com/protomaps/basemaps" target="_blank" rel="noopener noreferrer">Protomaps</a> © <a href="https://openstreetmap.org" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
              },
              link: { type: 'geojson', data: NOTHING },
            },
            layers: [
              ...layers,
              // a dotted line from the place to its station
              { id: 'link', type: 'line', source: 'link', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#2A2A2A', 'line-opacity': 0.6, 'line-width': 1.6, 'line-dasharray': [0.5, 2.5] } },
            ],
          },
          ...(start.same
            ? { center: start.at, zoom: 11 }
            : { bounds: new gl.LngLatBounds(start.from, start.from).extend(start.at), fitBoundsOptions: { padding: PADDING, maxZoom: 12 } }),
          maxBounds: INDIA,
          // always in view, and without MapLibre's own name in front it fits beside the scale on a phone
          attributionControl: { compact: false },
          maxZoom: CLOSEST,
          // The page scrolls over the map: the wheel alone and one finger move the page, Ctrl + wheel and two fingers
          // move the map, and MapLibre says so over the map when a visitor tries. Dragging with the mouse, the buttons,
          // a double click and the keyboard always work, and full screen frees every gesture.
          cooperativeGestures: true,
          // north stays up and the map stays flat: nothing here is read better turned or tilted
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          locale: {
            'Map.Title': title,
            'NavigationControl.ZoomIn': zoomIn,
            'NavigationControl.ZoomOut': zoomOut,
            'FullscreenControl.Enter': fullscreen,
            'FullscreenControl.Exit': exitFullscreen,
            'CooperativeGesturesHandler.WindowsHelpText': wheel,
            'CooperativeGesturesHandler.MacHelpText': wheel,
            'CooperativeGesturesHandler.MobileHelpText': touch,
          },
        });
        map = made;
        // MapLibre keeps the view inside India's box by itself, but "-" would stay lit at the widest view and do
        // nothing. With that view's zoom as the least zoom the button turns off there. World size is 512px at zoom 0.
        const nw = gl.MercatorCoordinate.fromLngLat([INDIA[0], INDIA[3]]);
        const se = gl.MercatorCoordinate.fromLngLat([INDIA[2], INDIA[1]]);
        const widest = () => {
          const { clientWidth, clientHeight } = made.getContainer();
          // a hair closer than the exact fit, so the box's own limit never moves the zoom off this one. 0 for a hidden map.
          made.setMinZoom(Math.max(0, Math.log2(Math.max(clientWidth / (se.x - nw.x), clientHeight / (se.y - nw.y)) / 512) + 0.01));
        };
        widest();
        made.on('resize', widest);
        made.touchZoomRotate.disableRotation();
        made.keyboard.disableRotation();
        made.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
        made.addControl(resetButton(reset, () => showBoth.current(true)), 'top-right');
        made.addControl(new gl.FullscreenControl(), 'top-left');
        made.addControl(new gl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-left');
        made.once('style.load', () => !gone && setLive({ gl, map: made }));
      })
      // no WebGL on this device, or the map could not be downloaded: the card steps aside, the station card has the place
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      setLive(null);
      map?.remove();
    };
  }, [words]);

  if (failed) return null;

  // The legend doubles as two buttons: each flies to its pin.
  const show = (center: [number, number]) => live?.map.flyTo({ center, zoom: Math.max(live.map.getZoom(), 11) });
  const legend = 'flex items-center gap-1.5 rounded-full border border-ashgray bg-white/50 px-2.5 py-1 text-charcoal hover:border-olive/60 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-olive/50 transition-colors';

  return (
    <div className="bg-bonewhite border border-ashgray rounded-2xl p-4 shadow-sm col-span-1 md:col-span-2 lg:col-span-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-charcoal">
          <MapPin size={16} className="text-olive" />
          {t('map.title')}
        </h2>
        <div className="text-xs flex items-center gap-2">
          <button type="button" className={legend} onClick={() => show(at)}>
            <span className="inline-block w-3 h-3 rounded-full border-2 border-white shadow" style={{ background: STATION }} /> {stationLabel}
          </button>
          {!same && (
            <button type="button" className={legend} onClick={() => show(from)}>
              <span className="inline-block w-3 h-3 rounded-full border-2 border-white shadow" style={{ background: PLACE }} /> {placeLabel}
            </button>
          )}
        </div>
      </div>
      <div className="relative">
        {/* left to right in every language, so the buttons and the scale stay where MapLibre puts them */}
        <div ref={box} dir="ltr" className="weather-map isolate w-full h-80 sm:h-[26rem] rounded-xl overflow-hidden border border-ashgray/60" />
        {!live && <div className="skeleton absolute inset-0 rounded-xl" aria-hidden="true" />}
      </div>
      {/* the same words MapLibre shows over the map when the wheel or one finger is tried: one line for a mouse, one for touch */}
      <p className="mt-2 text-xs text-slate">
        <span className="[@media(pointer:coarse)]:hidden">{wheelHint}</span>
        <span className="hidden [@media(pointer:coarse)]:inline">{touchHint}</span>
      </p>
    </div>
  );
};
