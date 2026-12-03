// Phone map fallback: MapLibre GL running inside a WebView. Same props/ref API as AppMap:
//   props: initialCenter, initialZoom, onCenterChange(center, byUser), onMoveStart()
//   ref:   flyTo({ latitude, longitude, zoom? })
// Used when the native MapLibre engine isn't in the app binary (Expo Go). react-native-webview
// ships with Expo Go, so the map works there without a development build.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import MapUnavailable from './MapUnavailable';
import env from '../../config/env';
import { buildMapHtml } from './webMapHtml';
import { cleanMarkers } from './markers';

const WebViewMap = forwardRef(function WebViewMap({ initialCenter, initialZoom = 16, onCenterChange, onMoveStart, markers, fitMarkers = false, style }, ref) {
  const web = useRef(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const fitted = useRef(false);
  // Escape '<' (as the 6 characters <) so marker labels can never close the page's script.
  const markerJson = JSON.stringify(cleanMarkers(markers)).replace(/</g, '\\u003c');
  const hasMarkers = Boolean(markers);

  // Push markers whenever they change (after the page reported ready). Fit the view once.
  useEffect(() => {
    if (!ready || !hasMarkers) return;
    const fit = fitMarkers && !fitted.current;
    if (fit) fitted.current = true;
    web.current?.injectJavaScript(`window.__amMarkers && window.__amMarkers(${markerJson}, ${fit}); true;`);
  }, [ready, markerJson, fitMarkers, hasMarkers]);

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
    if (msg.type === 'ready') setReady(true);
    else if (msg.type === 'movestart') onMoveStart?.();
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
