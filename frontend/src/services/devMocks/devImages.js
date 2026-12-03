// DEV-ONLY: original illustrations (scripts/generate-dev-art.js) served by the mock backend as
// image URLs, exactly like a real backend would send product/store/category image URLs.
import { Asset } from 'expo-asset';

const MODULES = {
  bn_staples: require('../../../assets/dev-catalog/bn_staples.png'),
  bn_veg: require('../../../assets/dev-catalog/bn_veg.png'),
  cat_bakery: require('../../../assets/dev-catalog/cat_bakery.png'),
  cat_bev: require('../../../assets/dev-catalog/cat_bev.png'),
  cat_dairy: require('../../../assets/dev-catalog/cat_dairy.png'),
  cat_home: require('../../../assets/dev-catalog/cat_home.png'),
  cat_oil: require('../../../assets/dev-catalog/cat_oil.png'),
  cat_snacks: require('../../../assets/dev-catalog/cat_snacks.png'),
  cat_staples: require('../../../assets/dev-catalog/cat_staples.png'),
  cat_veg: require('../../../assets/dev-catalog/cat_veg.png'),
  p_apple: require('../../../assets/dev-catalog/p_apple.png'),
  p_atta: require('../../../assets/dev-catalog/p_atta.png'),
  p_banana: require('../../../assets/dev-catalog/p_banana.png'),
  p_biscuit: require('../../../assets/dev-catalog/p_biscuit.png'),
  p_bread: require('../../../assets/dev-catalog/p_bread.png'),
  p_chips: require('../../../assets/dev-catalog/p_chips.png'),
  p_coffee: require('../../../assets/dev-catalog/p_coffee.png'),
  p_coriander: require('../../../assets/dev-catalog/p_coriander.png'),
  p_curd: require('../../../assets/dev-catalog/p_curd.png'),
  p_detergent: require('../../../assets/dev-catalog/p_detergent.png'),
  p_dish: require('../../../assets/dev-catalog/p_dish.png'),
  p_eggs: require('../../../assets/dev-catalog/p_eggs.png'),
  p_floor: require('../../../assets/dev-catalog/p_floor.png'),
  p_ghee: require('../../../assets/dev-catalog/p_ghee.png'),
  p_juice: require('../../../assets/dev-catalog/p_juice.png'),
  p_milk: require('../../../assets/dev-catalog/p_milk.png'),
  p_namkeen: require('../../../assets/dev-catalog/p_namkeen.png'),
  p_oil: require('../../../assets/dev-catalog/p_oil.png'),
  p_onion: require('../../../assets/dev-catalog/p_onion.png'),
  p_paneer: require('../../../assets/dev-catalog/p_paneer.png'),
  p_potato: require('../../../assets/dev-catalog/p_potato.png'),
  p_rice: require('../../../assets/dev-catalog/p_rice.png'),
  p_rusk: require('../../../assets/dev-catalog/p_rusk.png'),
  p_sugar: require('../../../assets/dev-catalog/p_sugar.png'),
  p_tea: require('../../../assets/dev-catalog/p_tea.png'),
  p_tomato: require('../../../assets/dev-catalog/p_tomato.png'),
  p_toordal: require('../../../assets/dev-catalog/p_toordal.png'),
  p_turmeric: require('../../../assets/dev-catalog/p_turmeric.png'),
  st_dev1_cover: require('../../../assets/dev-catalog/st_dev1_cover.png'),
  st_dev1_logo: require('../../../assets/dev-catalog/st_dev1_logo.png'),
  st_dev2_cover: require('../../../assets/dev-catalog/st_dev2_cover.png'),
  st_dev2_logo: require('../../../assets/dev-catalog/st_dev2_logo.png'),
  st_dev3_cover: require('../../../assets/dev-catalog/st_dev3_cover.png'),
  st_dev3_logo: require('../../../assets/dev-catalog/st_dev3_logo.png'),
  st_dev4_cover: require('../../../assets/dev-catalog/st_dev4_cover.png'),
  st_dev4_logo: require('../../../assets/dev-catalog/st_dev4_logo.png'),
};

/** URL for a dev catalogue image id (e.g. 'p_tomato', 'st_dev1_logo'), or null if none. */
export function devImage(id) {
  const mod = MODULES[id];
  if (!mod) return null;
  try {
    return Asset.fromModule(mod).uri || null;
  } catch {
    return null;
  }
}
