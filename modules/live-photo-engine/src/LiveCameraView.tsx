import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { requireNativeView } from 'expo';
import { isNativeLivePhotoEngineAvailable } from './LivePhotoEngineModule';
import type {
  CapturedPhotoResult,
  LiveCameraViewProps,
  LiveCameraViewRef,
} from './LivePhotoEngine.types';

interface NativeCameraHandle {
  capturePhoto?: () => Promise<CapturedPhotoResult>;
}

const NativeLiveCameraView = isNativeLivePhotoEngineAvailable
  ? requireNativeView<LiveCameraViewProps & { ref?: React.Ref<NativeCameraHandle> }>(
      'LivePhotoEngine',
      'LiveCameraView'
    )
  : null;

export const LiveCameraView = forwardRef<LiveCameraViewRef, LiveCameraViewProps>(
  function LiveCameraView(props, ref) {
    const nativeRef = useRef<NativeCameraHandle | null>(null);

    useImperativeHandle(ref, () => ({
      async capturePhoto(): Promise<CapturedPhotoResult> {
        if (!nativeRef.current?.capturePhoto) {
          throw new Error(
            'Native LiveCameraView is unavailable. Build with EAS or Xcode on iOS to capture real Live Photos.'
          );
        }
        return nativeRef.current.capturePhoto();
      },
    }));

    if (!NativeLiveCameraView) {
      return (
        <View style={[styles.fallback, props.style]}>
          <Text style={styles.fallbackTitle}>LiveMoment 原生相机预览</Text>
          <Text style={styles.fallbackSubtitle}>
            当前运行环境未加载 iOS 原生模块。请通过 EAS Build 或 Xcode 安装到 iPhone 18 Pro Max 后启用硬件实况拍摄。
          </Text>
        </View>
      );
    }

    return <NativeLiveCameraView ref={nativeRef} {...props} />;
  }
);

const styles = StyleSheet.create({
  fallback: {
    flex: 1,
    backgroundColor: '#0A0A0C',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  fallbackTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 10,
  },
  fallbackSubtitle: {
    color: '#9A9AA6',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
});
