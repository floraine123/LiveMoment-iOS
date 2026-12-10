import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

interface ZoomSelectorProps {
  presets: number[];
  selectedZoom: number;
  onSelect: (zoom: number) => void;
}

export function ZoomSelector({ presets, selectedZoom, onSelect }: ZoomSelectorProps) {
  return (
    <View style={styles.container}>
      {presets.map((preset) => {
        const active = Math.abs(selectedZoom - preset) < 0.01;
        const label = preset < 1 ? `.${Math.round(preset * 10)}` : `${preset}`;
        return (
          <Pressable
            key={preset}
            onPress={() => onSelect(preset)}
            style={[styles.button, active && styles.buttonActive]}
          >
            <Text style={[styles.text, active && styles.textActive]}>
              {active ? `${label}×` : label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  button: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  buttonActive: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    borderWidth: 1.5,
    borderColor: colors.liveYellow,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  textActive: {
    color: colors.liveYellow,
    fontSize: 13,
    fontWeight: '700',
  },
});
