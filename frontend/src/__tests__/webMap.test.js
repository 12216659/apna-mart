import { buildMapHtml, MAPLIBRE_GL_VERSION } from '../components/map/webMapHtml';

describe('WebView map page (Expo Go fallback)', () => {
  const html = buildMapHtml({ styleUrl: 'https://tiles.example/style.json', latitude: 17.4375, longitude: 78.4483, zoom: 16 });

  it('loads a pinned maplibre-gl build and the configured style', () => {
    expect(MAPLIBRE_GL_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(html).toContain(`maplibre-gl@${MAPLIBRE_GL_VERSION}/dist/maplibre-gl.js`);
    expect(html).toContain('"styleUrl":"https://tiles.example/style.json"');
    expect(html).toContain('"center":[78.4483,17.4375]');
  });

  it('reports moves back to React Native and supports flyTo', () => {
    expect(html).toContain("type: 'moveend'");
    expect(html).toContain("type: 'movestart'");
    expect(html).toContain('window.__amFlyTo');
    expect(html).toContain('attributionControl'); // OpenStreetMap credit must stay visible
  });

  it('cannot be broken out of by the config values', () => {
    const evil = buildMapHtml({ styleUrl: '</script><script>alert(1)</script>', latitude: 1, longitude: 2, zoom: 3 });
    // JSON.stringify keeps it inside a string literal; the closing tag must not appear raw.
    expect(evil.match(/<\/script><script>alert/g)).toBeNull();
  });
});
