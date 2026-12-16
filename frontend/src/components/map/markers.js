// Map markers for order tracking (F9), shared by the web map and the WebView map.
// kind: 'store' | 'home' | 'rider' | 'user' (the customer's own position). Drawn as plain DOM elements inside maplibre-gl.

const KINDS = ['store', 'home', 'rider', 'user'];

/** Serialisable marker list with finite coordinates only: [{ id, kind, latitude, longitude, label }]. */
export function cleanMarkers(markers = []) {
  return (markers || [])
    .filter((m) => m && Number.isFinite(m.latitude) && Number.isFinite(m.longitude))
    .map((m) => ({
      id: String(m.id),
      kind: KINDS.includes(m.kind) ? m.kind : 'store',
      latitude: m.latitude,
      longitude: m.longitude,
      label: m.label || '',
    }));
}

/**
 * Browser-side code (as text) defining amSetMarkers(map, registry, list, fit). Injected into the
 * WebView page and evaluated on web, so both platforms draw identical markers.
 */
export const MARKERS_JS = `
var AM_MARKER = {
  store: { bg: '#159447', glyph: '\\u{1F3EA}' },
  home: { bg: '#F5A623', glyph: '\\u{1F3E0}' },
  rider: { bg: '#14201A', glyph: '\\u{1F6F5}' },
  user: { bg: '#F5A623', glyph: '\\u{1F9CD}' }
};
function amMarkerEl(kind, label) {
  var st = AM_MARKER[kind] || AM_MARKER.store;
  var el = document.createElement('div');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label || kind);
  el.style.cssText = 'width:36px;height:36px;border-radius:18px;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:17px;line-height:1;box-shadow:0 2px 8px rgba(0,0,0,.25);background:' + st.bg;
  el.textContent = st.glyph;
  return el;
}
function amSetMarkers(map, registry, list, fit) {
  var seen = {};
  list.forEach(function (m) {
    seen[m.id] = true;
    if (registry[m.id]) registry[m.id].setLngLat([m.longitude, m.latitude]);
    else registry[m.id] = new maplibregl.Marker({ element: amMarkerEl(m.kind, m.label) }).setLngLat([m.longitude, m.latitude]).addTo(map);
  });
  Object.keys(registry).forEach(function (id) { if (!seen[id]) { registry[id].remove(); delete registry[id]; } });
  if (fit && list.length) {
    if (list.length === 1) map.jumpTo({ center: [list[0].longitude, list[0].latitude], zoom: 16 });
    else {
      var b = new maplibregl.LngLatBounds();
      list.forEach(function (m) { b.extend([m.longitude, m.latitude]); });
      map.fitBounds(b, { padding: 70, maxZoom: 16, duration: 0 });
    }
  }
}
`;
