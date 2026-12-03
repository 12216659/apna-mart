// UI-only fallback icon for a category tile when the backend sends no image.
const ICONS = {
  'vegetables-fruits': 'nutrition-outline',
  'dairy-eggs': 'egg-outline',
  'atta-rice-dal': 'basket-outline',
  'oil-ghee-masala': 'flask-outline',
  snacks: 'fast-food-outline',
  beverages: 'cafe-outline',
  bakery: 'pizza-outline',
  household: 'sparkles-outline',
};
export const categoryIcon = (slug) => ICONS[slug] || 'leaf-outline';
