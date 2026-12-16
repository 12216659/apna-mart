// iOS / Android map (MapLibre Native). Same props/ref API as AppMap.web.js:
//   props: initialCenter {latitude, longitude}, initialZoom, onCenterChange(center, byUser), onMoveStart()
//   ref:   flyTo({ latitude, longitude, zoom? })
// Uses the native MapLibre engine when it is in the app binary (development/release builds).
// In Expo Go the native engine is missing, so the same map runs in a WebView (WebViewMap).
import { Component, forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet, TurboModuleRegistry, View } from 'react-native';

import MapUnavailable from './MapUnavailable';
import WebViewMap from './WebViewMap';
import env from '../../config/env';
import { cleanMarkers } from './markers';

const NATIVE_MARKER = { store: '#159447', home: '#F5A623', rider: '#14201A', user: '#F5A623' };
const nativeStyles = StyleSheet.create({
  marker: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
});

// Check for the native module BEFORE importing the package: its import calls
// TurboModuleRegistry.getEnforcing(), which throws in Expo Go.
function hasNativeMapLibre() {
  try {
    return Boolean(TurboModuleRegistry.get('MLRNMapViewModule'));
  } catch {
    return false;
  }
}

let MapLibre = null;
if (hasNativeMapLibre()) {
  try {
    MapLibre = require('@maplibre/maplibre-react-native');
  } catch {
    MapLibre = null;
  }
}

class MapBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    // If the native map fails at runtime, fall back to the WebView map.
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const NativeMap = forwardRef(function NativeMap({ initialCenter, initialZoom = 16, onCenterChange, onMoveStart, markers, style }, ref) {
  const camera = useRef(null);
  const { Map, Camera } = MapLibre;

  useImperativeHandle(ref, () => ({
    flyTo: ({ latitude, longitude, zoom }) =>
      camera.current?.flyTo({
        center: [longitude, latitude],
        zoom: zoom ?? initialZoom,
        duration: 700,
      }),
  }));

  return (
    <Map
      style={[StyleSheet.absoluteFill, style]}
      mapStyle={env.mapStyleUrl}
      logo={false}
      attribution // required by OpenStreetMap data licence
      onRegionWillChange={(e) => e.nativeEvent?.userInteraction && onMoveStart?.()}
      onRegionDidChange={(e) => {
        const [longitude, latitude] = e.nativeEvent?.center || [];
        if (Number.isFinite(latitude)) onCenterChange?.({ latitude, longitude }, Boolean(e.nativeEvent?.userInteraction));
      }}
    >
      <Camera
        ref={camera}
        initialViewState={{
          center: [initialCenter.longitude, initialCenter.latitude],
          zoom: initialZoom,
        }}
      />
      {/* Tracking markers (F9). Native build untested until a development build exists (F13). */}
      {MapLibre.MarkerView
        ? cleanMarkers(markers).map((m) => (
            <MapLibre.MarkerView key={m.id} coordinate={[m.longitude, m.latitude]} lngLat={[m.longitude, m.latitude]}>
              <View style={[nativeStyles.marker, { backgroundColor: NATIVE_MARKER[m.kind] }]} accessibilityLabel={m.label || m.kind} />
            </MapLibre.MarkerView>
          ))
        : null}
    </Map>
  );
});

const AppMap = forwardRef(function AppMap(props, ref) {
  if (!env.mapStyleUrl) return <MapUnavailable reason="notConfigured" style={props.style} />;
  if (!MapLibre?.Map) return <WebViewMap ref={ref} {...props} />;
  return (
    <MapBoundary fallback={<WebViewMap ref={ref} {...props} />}>
      <NativeMap ref={ref} {...props} />
    </MapBoundary>
  );
});

export default AppMap;
