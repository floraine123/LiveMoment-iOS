import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { requireNativeView } from 'expo';
import { isNativeLivePhotoEngineAvailable } from './LivePhotoEngineModule';
import type { LivePhotoPlayerViewProps } from './LivePhotoEngine.types';

const NativeLivePhotoPlayerView = isNativeLivePhotoEngineAvailable
  ? requireNativeView<LivePhotoPlayerViewProps>('LivePhotoEngine', 'LivePhotoPlayerView')
  : null;

export function LivePhotoPlayerView(props: LivePhotoPlayerViewProps) {
  if (!NativeLivePhotoPlayerView) {
    return (
      <View style={[styles.fallback, props.style]}>
        <Text style={styles.fallbackTitle}>PHLivePhotoView 播放器</Text>
        <Text style={styles.fallbackSubtitle}>
          在 iPhone 真机上长按画面即可播放原生 Live Photo 动效与环境声。
        </Text>
      </View>
    );
  }

  return <NativeLivePhotoPlayerView {...props} />;
}

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  fallbackTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    marginBottom: 8,
  },
  fallbackSubtitle: {
    color: '#8E8E93',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
});
