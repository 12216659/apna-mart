// Display helpers for addresses (no business rules).

export function formatAddress(a) {
  if (!a) return '';
  const line = [a.house, a.street, a.area, a.landmark ? `near ${a.landmark}` : null, a.city].filter(Boolean).join(', ');
  return a.postalCode ? `${line} – ${a.postalCode}` : line;
}

export const ADDRESS_ICONS = { home: 'home-outline', work: 'briefcase-outline', other: 'location-outline' };

/** Short label for the header / selected location. */
export function shortLabel(place) {
  if (!place) return '';
  return place.area || place.name || place.street || place.city || '';
}
