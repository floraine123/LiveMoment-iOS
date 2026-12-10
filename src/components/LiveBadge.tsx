import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

interface LiveBadgeProps {
  active?: boolean;
  pulsing?: boolean;
  compact?: boolean;
  label?: string;
}

/**
 * Apple-inspired concentric LIVE badge indicator.
 */
export function LiveBadge({
  active = true,
  pulsing = false,
  compact = false,
  label = 'LIVE',
}: LiveBadgeProps) {
  const accent = active ? colors.liveYellow : colors.textSecondary;

  return (
    <View
      style={[
        styles.pill,
        compact && styles.pillCompact,
        pulsing && styles.pillPulsing,
        !active && styles.pillInactive,
      ]}
    >
      <View style={[styles.outerRing, { borderColor: accent }]}>
        <View style={[styles.innerRing, { borderColor: accent }]}>
          <View style={[styles.dot, { backgroundColor: accent }]} />
        </View>
      </View>
      <Text
        style={[
          styles.label,
          compact && styles.labelCompact,
          { color: pulsing ? '#000000' : accent },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 10, 0.35)',
  },
  pillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 4,
  },
  pillPulsing: {
    backgroundColor: colors.liveYellow,
    borderColor: colors.liveYellow,
  },
  pillInactive: {
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  outerRing: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerRing: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  labelCompact: {
    fontSize: 9,
    letterSpacing: 0.5,
  },
});
