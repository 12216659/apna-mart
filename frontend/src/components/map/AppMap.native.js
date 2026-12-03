// iOS / Android map (MapLibre Native). Same props/ref API as AppMap.web.js:
//   props: initialCenter {latitude, longitude}, initialZoom, onCenterChange(center, byUser), onMoveStart()
//   ref:   flyTo({ latitude, longitude, zoom? })
// MapLibre needs a development build; in Expo Go (or without MAP_STYLE_URL) we render MapUnavailable.
import { Component, forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';

import MapUnavailable from './MapUnavailable';
import env from '../../config/env';

let MapLibre = null;
try {
  MapLibre = require('@maplibre/maplibre-react-native');
} catch {
  MapLibre = null;
}

class MapBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <MapUnavailable reason="needsDevBuild" style={this.props.style} /> : this.props.children;
  }
}

const NativeMap = forwardRef(function NativeMap({ initialCenter, initialZoom = 16, onCenterChange, onMoveStart, style }, ref) {
  const camera = useRef(null);
  const { Map, Camera } = MapLibre;

  useImperativeHandle(ref, () => ({
    flyTo: ({ latitude, longitude, zoom }) => camera.current?.flyTo({ center: [longitude, latitude], zoom: zoom ?? initialZoom, duration: 700 }),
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
      <Camera ref={camera} initialViewState={{ center: [initialCenter.longitude, initialCenter.latitude], zoom: initialZoom }} />
    </Map>
  );
});

const AppMap = forwardRef(function AppMap(props, ref) {
  if (!env.mapStyleUrl) return <MapUnavailable reason="notConfigured" style={props.style} />;
  if (!MapLibre?.Map) return <MapUnavailable reason="needsDevBuild" style={props.style} />;
  return (
    <MapBoundary style={props.style}>
      <NativeMap ref={ref} {...props} />
    </MapBoundary>
  );
});

export default AppMap;
