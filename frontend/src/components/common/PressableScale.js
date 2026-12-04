import { useRef } from 'react';
import { Animated, Platform, Pressable } from 'react-native';

/**
 * Pressable that springs down slightly while pressed (identity v3 micro-interaction for tiles,
 * cards and banners). Same props as Pressable. `style` is the animated (visible) box;
 * `containerStyle` sizes the touch target (width / flex in grids and rails).
 */
export default function PressableScale({ style, containerStyle, scaleTo = 0.96, children, onPressIn, onPressOut, ...rest }) {
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (to) =>
    Animated.spring(scale, {
      toValue: to,
      useNativeDriver: Platform.OS !== 'web',
      speed: 40,
      bounciness: to === 1 ? 6 : 0,
    }).start();
  return (
    <Pressable
      {...rest}
      style={containerStyle}
      onPressIn={(e) => {
        animate(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animate(1);
        onPressOut?.(e);
      }}
    >
      {(state) => <Animated.View style={[style, { transform: [{ scale }] }]}>{typeof children === 'function' ? children(state) : children}</Animated.View>}
    </Pressable>
  );
}
