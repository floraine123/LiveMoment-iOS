import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';

interface ShutterButtonProps {
  onPress: () => void;
  disabled?: boolean;
  isCapturingLive?: boolean;
}

export function ShutterButton({
  onPress,
  disabled = false,
  isCapturingLive = false,
}: ShutterButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.88,
      useNativeDriver: true,
      speed: 40,
      bounciness: 0,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 28,
      bounciness: 6,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="拍摄实况照片"
      style={({ pressed }) => [styles.outer, isCapturingLive && styles.outerCapturing, pressed && { opacity: 0.95 }]}
    >
      <Animated.View
        style={[
          styles.inner,
          { transform: [{ scale }] },
          isCapturingLive && styles.innerCapturing,
          disabled && styles.innerDisabled,
        ]}
      />
      {isCapturingLive && <View style={styles.liveRingGlow} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  outerCapturing: {
    borderColor: colors.liveYellow,
  },
  inner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: '#FFFFFF',
  },
  innerCapturing: {
    backgroundColor: colors.liveYellow,
  },
  innerDisabled: {
    opacity: 0.5,
  },
  liveRingGlow: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 2,
    borderColor: 'rgba(255, 214, 10, 0.45)',
  },
});
