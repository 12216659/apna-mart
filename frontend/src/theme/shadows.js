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
  card: make(2, 8, 0.06, 2),
  soft: make(4, 12, 0.08, 4),
  raised: make(8, 24, 0.12, 8),
});

export default shadows;
