// Web map (maplibre-gl). Same props/ref API as AppMap.native.js.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import MapUnavailable from './MapUnavailable';
import env from '../../config/env';

// Served from public/ (see scripts/copy-maplibre-worker.js).
setWorkerUrl('/maplibre-gl-worker.mjs');

const AppMap = forwardRef(function AppMap({ initialCenter, initialZoom = 16, onCenterChange, onMoveStart, style }, ref) {
  const container = useRef(null);
  const map = useRef(null);
  const handlers = useRef({ onCenterChange, onMoveStart });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    handlers.current = { onCenterChange, onMoveStart };
  });

  useImperativeHandle(ref, () => ({
    flyTo: ({ latitude, longitude, zoom }) => map.current?.flyTo({ center: [longitude, latitude], zoom: zoom ?? initialZoom, duration: 700 }),
  }));

  useEffect(() => {
    if (!env.mapStyleUrl || !container.current) return undefined;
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

  if (!env.mapStyleUrl) return <MapUnavailable reason="notConfigured" style={style} />;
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
