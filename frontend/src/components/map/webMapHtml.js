// HTML page for the WebView map fallback (used on phones without the native MapLibre engine,
// e.g. Expo Go). Loads a PINNED maplibre-gl build (its UMD bundle includes the worker inline)
// and talks to React Native with postMessage. Pure function so it can be unit-tested.
import { MARKERS_JS } from './markers';

export const MAPLIBRE_GL_VERSION = '4.7.1';
const CDN = `https://unpkg.com/maplibre-gl@${MAPLIBRE_GL_VERSION}/dist`;

export function buildMapHtml({ styleUrl, latitude, longitude, zoom }) {
  // Escape '<' so no config value can close the <script> tag it is embedded in.
  const cfg = JSON.stringify({ styleUrl, center: [longitude, latitude], zoom }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="${CDN}/maplibre-gl.css"/>
<style>html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#F1F3F1}</style>
</head><body><div id="map"></div>
<script src="${CDN}/maplibre-gl.js"></script>
<script>
${MARKERS_JS}
(function () {
  var post = function (msg) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); };
  if (typeof maplibregl === 'undefined') { post({ type: 'error', message: 'maplibre-gl failed to load' }); return; }
  try {
    var cfg = ${cfg};
    var map = new maplibregl.Map({
      container: 'map', style: cfg.styleUrl, center: cfg.center, zoom: cfg.zoom,
      attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false
    });
    map.touchZoomRotate.disableRotation();
    map.on('load', function () { post({ type: 'ready' }); });
    map.on('movestart', function (e) { if (e.originalEvent) post({ type: 'movestart' }); });
    map.on('moveend', function (e) {
      var c = map.getCenter();
      post({ type: 'moveend', latitude: c.lat, longitude: c.lng, byUser: !!e.originalEvent });
    });
    map.on('error', function (e) {
      if (!map.isStyleLoaded()) post({ type: 'error', message: String((e && e.error && e.error.message) || 'map error') });
    });
    // Tracking markers (F9): RN calls window.__amMarkers(list, fit) with sanitised JSON.
    var amRegistry = {};
    window.__amMarkers = function (list, fit) { amSetMarkers(map, amRegistry, list || [], fit); };
    // Animate, then make sure we arrived: if animation frames were paused (app backgrounded,
    // hidden view) the animation can end early, so jump to the target as a safety net.
    window.__amFlyTo = function (lat, lng, zoom) {
      map.flyTo({ center: [lng, lat], zoom: zoom, duration: 700 });
      setTimeout(function () {
        var c = map.getCenter();
        if (Math.abs(c.lat - lat) > 1e-5 || Math.abs(c.lng - lng) > 1e-5) map.jumpTo({ center: [lng, lat], zoom: zoom });
      }, 1000);
    };
  } catch (err) {
    post({ type: 'error', message: String(err) });
  }
})();
</script>
</body></html>`;
}
