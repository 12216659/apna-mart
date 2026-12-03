// Phone map fallback: MapLibre GL running inside a WebView. Same props/ref API as AppMap:
//   props: initialCenter, initialZoom, onCenterChange(center, byUser), onMoveStart()
//   ref:   flyTo({ latitude, longitude, zoom? })
// Used when the native MapLibre engine isn't in the app binary (Expo Go). react-native-webview
// ships with Expo Go, so the map works there without a development build.
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import MapUnavailable from './MapUnavailable';
import env from '../../config/env';
import { buildMapHtml } from './webMapHtml';

const WebViewMap = forwardRef(function WebViewMap({ initialCenter, initialZoom = 16, onCenterChange, onMoveStart, style }, ref) {
  const web = useRef(null);
  const [failed, setFailed] = useState(false);

  // Built once: changing the HTML would reload the map. Later moves go through flyTo.
  const html = useMemo(
    () => buildMapHtml({ styleUrl: env.mapStyleUrl, latitude: initialCenter.latitude, longitude: initialCenter.longitude, zoom: initialZoom }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useImperativeHandle(ref, () => ({
    flyTo: ({ latitude, longitude, zoom }) => {
      const z = zoom ?? initialZoom;
      web.current?.injectJavaScript(`window.__amFlyTo && window.__amFlyTo(${Number(latitude)}, ${Number(longitude)}, ${Number(z)}); true;`);
    },
  }));

  const onMessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === 'movestart') onMoveStart?.();
    else if (msg.type === 'moveend' && Number.isFinite(msg.latitude)) onCenterChange?.({ latitude: msg.latitude, longitude: msg.longitude }, Boolean(msg.byUser));
    else if (msg.type === 'error') {
      if (__DEV__) console.warn('[map:webview]', msg.message);
      setFailed(true);
    }
  };

  if (!env.mapStyleUrl) return <MapUnavailable reason="notConfigured" style={style} />;
  if (failed) return <MapUnavailable reason="loadFailed" style={style} />;

  return (
    <View style={[StyleSheet.absoluteFill, style]}>
      <WebView
        ref={web}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://localhost/' }}
        onMessage={onMessage}
        onError={() => setFailed(true)}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        style={styles.web}
        testID="map-webview"
      />
    </View>
  );
});

export default WebViewMap;

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: 'transparent' } });
