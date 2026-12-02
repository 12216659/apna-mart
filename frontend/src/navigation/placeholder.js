// F1 helper: routes not built yet render PlaceholderScreen with a title and target phase.
// Metadata is bound into the component (not route params) so it never leaks into web URLs.
// As each phase lands, `placeholder(...)` is swapped for the real screen component.
import PlaceholderScreen from '../screens/shared/PlaceholderScreen';

const cache = new Map();

/**
 * @param {string} name   route name (cache key)
 * @param {string} title  i18n key or plain fallback text
 * @param {string} phase  build phase, e.g. 'F4'
 * @param {{ back?: boolean, cart?: boolean }} [opts]
 */
export function placeholder(name, title, phase, opts = {}) {
  if (!cache.has(name)) {
    function Placeholder() {
      return <PlaceholderScreen title={title} phase={phase} back={opts.back} cart={opts.cart} />;
    }
    Placeholder.displayName = `Placeholder(${name})`;
    cache.set(name, Placeholder);
  }
  return cache.get(name);
}
