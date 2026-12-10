import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  LiveCameraView,
  type CameraFacing,
  type CameraReadyEvent,
  type CapturedPhotoResult,
  type FlashMode,
  type LiveCameraViewRef,
} from '../../modules/live-photo-engine';
import { LiveBadge } from '../components/LiveBadge';
import { ShutterButton } from '../components/ShutterButton';
import { ZoomSelector } from '../components/ZoomSelector';
import { colors } from '../theme/colors';

interface CameraScreenProps {
  isActive: boolean;
  latestThumbnailUri?: string;
  onOpenGallery: () => void;
  onOpenVideoToLive: () => void;
  onPhotoSaved: (result: CapturedPhotoResult) => void;
}

const FLASH_ORDER: FlashMode[] = ['off', 'auto', 'on'];
const FLASH_LABELS: Record<FlashMode, string> = {
  off: '⚡ 关',
  auto: '⚡ 自动',
  on: '⚡ 开',
};

export function CameraScreen({
  isActive,
  latestThumbnailUri,
  onOpenGallery,
  onOpenVideoToLive,
  onPhotoSaved,
}: CameraScreenProps) {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<LiveCameraViewRef>(null);

  const [facing, setFacing] = useState<CameraFacing>('back');
  const [flashMode, setFlashMode] = useState<FlashMode>('off');
  const [livePhotoEnabled, setLivePhotoEnabled] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);
  const [zoomPresets, setZoomPresets] = useState<number[]>([0.5, 1, 2, 5]);
  const [isCapturingLive, setIsCapturingLive] = useState<boolean>(false);
  const [isShutterBusy, setIsShutterBusy] = useState<boolean>(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number } | null>(null);

  const shutterFlashOpacity = useRef(new Animated.Value(0)).current;
  const focusOpacity = useRef(new Animated.Value(0)).current;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastText(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastText(null);
    }, 1800);
  }, []);

  const handleCameraReady = useCallback(
    (event: { nativeEvent: CameraReadyEvent }) => {
      const { hasUltraWide, hasTelephoto } = event.nativeEvent;
      if (facing === 'back') {
        if (hasUltraWide && hasTelephoto) {
          setZoomPresets([0.5, 1, 2, 5]);
        } else if (hasUltraWide) {
          setZoomPresets([0.5, 1, 2]);
        } else {
          setZoomPresets([1, 2]);
        }
      }
    },
    [facing]
  );

  const handleCycleFlash = () => {
    const nextIdx = (FLASH_ORDER.indexOf(flashMode) + 1) % FLASH_ORDER.length;
    setFlashMode(FLASH_ORDER[nextIdx]);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleToggleLive = () => {
    const next = !livePhotoEnabled;
    setLivePhotoEnabled(next);
    Haptics.selectionAsync().catch(() => {});
    showToast(next ? '实况照片 已开启' : '实况照片 已关闭');
  };

  const handleFlipCamera = () => {
    const nextFacing: CameraFacing = facing === 'back' ? 'front' : 'back';
    setFacing(nextFacing);
    setZoom(1);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleSelectZoom = (nextZoom: number) => {
    setZoom(nextZoom);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleFocusPoint = (event: { nativeEvent: { x: number; y: number } }) => {
    setFocusPoint(event.nativeEvent);
    focusOpacity.setValue(1);
    Animated.sequence([
      Animated.delay(700),
      Animated.timing(focusOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleCapture = async () => {
    if (isShutterBusy) return;
    setIsShutterBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    // Quick viewfinder shutter blink
    shutterFlashOpacity.setValue(0.65);
    Animated.timing(shutterFlashOpacity, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start();

    try {
      const result = await cameraRef.current?.capturePhoto();
      if (result) {
        onPhotoSaved(result);
        showToast(result.isLivePhoto ? '已保存实况照片到相册' : '已保存照片到相册');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '拍摄失败，请重试';
      Alert.alert('拍摄提示', message);
    } finally {
      setIsShutterBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) }]}>
        <Pressable onPress={handleCycleFlash} style={styles.topButton}>
          <Text
            style={[
              styles.topButtonText,
              flashMode === 'on' && { color: colors.liveYellow },
            ]}
          >
            {FLASH_LABELS[flashMode]}
          </Text>
        </Pressable>

        <View style={styles.centerStatus}>
          {isCapturingLive ? (
            <LiveBadge active pulsing label="LIVE 录制中" />
          ) : toastText ? (
            <View style={styles.toastPill}>
              <Text style={styles.toastText}>{toastText}</Text>
            </View>
          ) : (
            <Text style={styles.brandTitle}>LiveMoment</Text>
          )}
        </View>

        <Pressable onPress={handleToggleLive} style={styles.liveToggleHit}>
          <LiveBadge
            active={livePhotoEnabled}
            label={livePhotoEnabled ? 'LIVE' : '关闭'}
          />
        </Pressable>
      </View>

      {/* Camera Viewfinder */}
      <View style={styles.viewfinderContainer}>
        <LiveCameraView
          ref={cameraRef}
          style={styles.camera}
          facing={facing}
          zoom={zoom}
          flashMode={flashMode}
          livePhotoEnabled={livePhotoEnabled}
          isActive={isActive}
          onCameraReady={handleCameraReady}
          onLivePhotoCapturing={(e) => setIsCapturingLive(e.nativeEvent.isCapturing)}
          onFocusPoint={handleFocusPoint}
          onError={(e) => showToast(e.nativeEvent.message)}
        />

        {/* Shutter Flash Overlay */}
        <Animated.View
          pointerEvents="none"
          style={[styles.shutterFlash, { opacity: shutterFlashOpacity }]}
        />

        {/* Tap-to-Focus Reticle */}
        {focusPoint && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.focusReticle,
              {
                left: focusPoint.x - 36,
                top: focusPoint.y - 36,
                opacity: focusOpacity,
              },
            ]}
          />
        )}

        {/* Zoom Selector Overlay (Back Camera Only) */}
        {facing === 'back' && (
          <View style={styles.zoomOverlay}>
            <ZoomSelector
              presets={zoomPresets}
              selectedZoom={zoom}
              onSelect={handleSelectZoom}
            />
          </View>
        )}
      </View>

      {/* Bottom Controls */}
      <View
        style={[
          styles.bottomDeck,
          { paddingBottom: Math.max(insets.bottom + 14, 28) },
        ]}
      >
        <View style={styles.modeStrip}>
          <Text style={styles.modeActive}>实况照片</Text>
          <Pressable onPress={onOpenVideoToLive} hitSlop={8}>
            <Text style={styles.modeInactive}>视频转实况</Text>
          </Pressable>
        </View>

        <View style={styles.shutterRow}>
          {/* Latest Photo / Gallery Button */}
          <Pressable
            onPress={onOpenGallery}
            style={styles.galleryButton}
            accessibilityLabel="打开实况相册"
          >
            {latestThumbnailUri ? (
              <Image
                source={{ uri: latestThumbnailUri }}
                style={styles.galleryThumb}
              />
            ) : (
              <Text style={styles.galleryPlaceholder}>相册</Text>
            )}
          </Pressable>

          {/* Main Shutter */}
          <ShutterButton
            onPress={handleCapture}
            disabled={isShutterBusy}
            isCapturingLive={isCapturingLive}
          />

          {/* Flip Camera Button */}
          <Pressable
            onPress={handleFlipCamera}
            style={styles.flipButton}
            accessibilityLabel="切换前后摄像头"
          >
            <Text style={styles.flipIcon}>↺</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    backgroundColor: colors.background,
  },
  topButton: {
    minWidth: 72,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
  },
  topButtonText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  centerStatus: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  toastPill: {
    backgroundColor: colors.liveYellowBg,
    borderColor: 'rgba(255, 214, 10, 0.45)',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  toastText: {
    color: colors.liveYellow,
    fontSize: 12,
    fontWeight: '600',
  },
  liveToggleHit: {
    minWidth: 72,
    alignItems: 'flex-end',
  },
  viewfinderContainer: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#09090B',
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  shutterFlash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
  focusReticle: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.liveYellow,
  },
  zoomOverlay: {
    position: 'absolute',
    bottom: 18,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  bottomDeck: {
    backgroundColor: colors.background,
    paddingTop: 14,
    paddingHorizontal: 28,
  },
  modeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    marginBottom: 18,
  },
  modeActive: {
    color: colors.liveYellow,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
  },
  modeInactive: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  galleryButton: {
    width: 54,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryThumb: {
    width: '100%',
    height: '100%',
  },
  galleryPlaceholder: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  flipButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipIcon: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '600',
  },
});
