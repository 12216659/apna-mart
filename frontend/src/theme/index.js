import colors, { pastelFor } from './colors';
import shadows from './shadows';
import { spacing, radius, touchTarget, breakpoints } from './spacing';
import { variants, fontFamilyFor, lineHeightFor, MAX_FONT_SCALE } from './typography';

const theme = Object.freeze({ colors, shadows, spacing, radius, touchTarget, breakpoints, variants });

export { colors, pastelFor, shadows, spacing, radius, touchTarget, breakpoints, variants, fontFamilyFor, lineHeightFor, MAX_FONT_SCALE };
export default theme;
