import { Platform } from 'react-native';

function make(y, blur, opacity, elevation) {
  return Platform.select({
    web: { boxShadow: `0px ${y}px ${blur}px rgba(0,0,0,${opacity})` },
    android: { elevation },
    default: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity,
      shadowRadius: blur / 2,
    },
  });
}

const shadows = Object.freeze({
  none: {},
  card: make(1, 4, 0.05, 1), // cards rely on a hairline border; shadow is only a hint
  soft: make(2, 10, 0.08, 3),
  raised: make(6, 20, 0.12, 8), // floating cart bar, sheets
});

export default shadows;
