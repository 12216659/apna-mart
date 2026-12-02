import { useWindowDimensions } from 'react-native';

import { breakpoints } from '../theme';

export default function useResponsive() {
  const { width, height } = useWindowDimensions();
  return {
    width,
    height,
    isTablet: width >= breakpoints.tablet,
    isDesktop: width >= breakpoints.desktop,
  };
}
