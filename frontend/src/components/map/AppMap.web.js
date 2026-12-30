// Web map (maplibre-gl). Same props/ref API as AppMap.native.js.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LngLatBounds, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import MapUnavailable from './MapUnavailable';
import env from '../../config/env';
import { cleanMarkers } from './markers';
import { canRunMap } from '../../utils/browserSupport';

const supported = canRunMap();

const MARKER = {
  store: ['#159447', '🏪'],
  home: ['#F5A623', '🏠'],
  rider: ['#14201A', '🛵'],
  user: ['#F5A623', '👤'],
};

function markerEl(kind, label) {
  const [bg, glyph] = MARKER[kind] || MARKER.store;
  const el = document.createElement('div');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label || kind);
  el.style.cssText = `width:36px;height:36px;border-radius:18px;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:17px;line-height:1;box-shadow:0 2px 8px rgba(0,0,0,.25);background:${bg}`;
  el.textContent = glyph;
  return el;
}

// Served from public/ (see scripts/copy-maplibre-worker.js).
setWorkerUrl('/maplibre-gl-worker.mjs');

const AppMap = forwardRef(function AppMap({ initialCenter, initialZoom = 16, onCenterChange, onMoveStart, markers, fitMarkers = false, style }, ref) {
  const container = useRef(null);
  const map = useRef(null);
  const registry = useRef({});
  const fitted = useRef(false);
  const markerJson = JSON.stringify(cleanMarkers(markers));
  const handlers = useRef({ onCenterChange, onMoveStart });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    handlers.current = { onCenterChange, onMoveStart };
  });

  useImperativeHandle(ref, () => ({
    flyTo: ({ latitude, longitude, zoom }) =>
      map.current?.flyTo({
        center: [longitude, latitude],
        zoom: zoom ?? initialZoom,
        duration: 700,
      }),
  }));

  useEffect(() => {
    if (!supported || !env.mapStyleUrl || !container.current) return undefined;
    const m = new MapLibreMap({
      container: container.current,
      style: env.mapStyleUrl,
      center: [initialCenter.longitude, initialCenter.latitude],
      zoom: initialZoom,
      attributionControl: { compact: true }, // required by OpenStreetMap data licence
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.on('movestart', (e) => e.originalEvent && handlers.current.onMoveStart?.());
    m.on('moveend', (e) => {
      const c = m.getCenter();
      handlers.current.onCenterChange?.({ latitude: c.lat, longitude: c.lng }, Boolean(e.originalEvent));
    });
    m.on('error', (e) => {
      // Style/tile errors before the first render mean the provider is unreachable.
      if (!m.isStyleLoaded()) setFailed(true);
      if (__DEV__) console.warn('[map]', e?.error?.message || e);
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
    // Map is created once; later center changes go through flyTo.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tracking markers (F9): add/move/remove by id; fit the view once if asked.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const list = JSON.parse(markerJson);
    const seen = new Set();
    list.forEach((mk) => {
      seen.add(mk.id);
      if (registry.current[mk.id]) registry.current[mk.id].setLngLat([mk.longitude, mk.latitude]);
      else
        registry.current[mk.id] = new Marker({
          element: markerEl(mk.kind, mk.label),
        })
          .setLngLat([mk.longitude, mk.latitude])
          .addTo(m);
    });
    Object.keys(registry.current).forEach((id) => {
      if (!seen.has(id)) {
        registry.current[id].remove();
        delete registry.current[id];
      }
    });
    if (fitMarkers && !fitted.current && list.length) {
      fitted.current = true;
      if (list.length === 1) m.jumpTo({ center: [list[0].longitude, list[0].latitude], zoom: 16 });
      else
        m.fitBounds(
          list.reduce((b, mk) => b.extend([mk.longitude, mk.latitude]), new LngLatBounds()),
          { padding: 70, maxZoom: 16, duration: 0 },
        );
    }
  }, [markerJson, fitMarkers]);

  if (!env.mapStyleUrl) return <MapUnavailable reason="notConfigured" style={style} />;
  if (!supported) return <MapUnavailable style={style} />;
  if (failed) return <MapUnavailable reason="loadFailed" style={style} />;
  // maplibre's CSS sets `position: relative` on its container, so it fills a positioned wrapper.
  return (
    <View style={[StyleSheet.absoluteFill, style]}>
      <View ref={container} style={styles.fill} />
    </View>
  );
});

export default AppMap;

const styles = StyleSheet.create({ fill: { flex: 1 } });
