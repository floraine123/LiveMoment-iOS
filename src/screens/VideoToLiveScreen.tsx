import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  convertVideoToLivePhoto,
  extractVideoFrames,
  fetchVideos,
  type ExtractedFrameItem,
  type VideoAsset,
} from '../../modules/live-photo-engine';
import { LiveBadge } from '../components/LiveBadge';
import { colors } from '../theme/colors';

interface VideoToLiveScreenProps {
  onBack: () => void;
  onConverted: (newLivePhotoAssetId: string) => void;
}

const COLUMNS = 3;
const GAP = 3;
const TILE_SIZE = Math.floor((Dimensions.get('window').width - GAP * (COLUMNS + 1)) / COLUMNS);
const CLIP_DURATIONS_SEC = [2, 3, 4, 5];

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function VideoToLiveScreen({ onBack, onConverted }: VideoToLiveScreenProps) {
  const insets = useSafeAreaInsets();

  const [videos, setVideos] = useState<VideoAsset[]>([]);
  const [loadingVideos, setLoadingVideos] = useState(false);

  // Selected video editor state
  const [selectedVideo, setSelectedVideo] = useState<VideoAsset | null>(null);
  const [clipDurationSec, setClipDurationSec] = useState<number>(3);
  const [startMs, setStartMs] = useState<number>(0);
  const [frames, setFrames] = useState<ExtractedFrameItem[]>([]);
  const [loadingFrames, setLoadingFrames] = useState(false);
  const [selectedFrameIndex, setSelectedFrameIndex] = useState(0);
  const [converting, setConverting] = useState(false);

  const loadVideos = useCallback(async () => {
    setLoadingVideos(true);
    try {
      const list = await fetchVideos(60);
      setVideos(list);
    } finally {
      setLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    loadVideos();
  }, [loadVideos]);

  const loadClipFrames = useCallback(
    async (video: VideoAsset, nextStartMs: number, nextClipSec: number) => {
      setLoadingFrames(true);
      try {
        const effectiveDurationMs = Math.min(nextClipSec * 1000, Math.max(500, video.durationMs));
        const result = await extractVideoFrames(video.id, nextStartMs, effectiveDurationMs, 10);
        setFrames(result.frames);
        setSelectedFrameIndex(Math.min(Math.floor(result.frames.length / 2), Math.max(0, result.frames.length - 1)));
      } catch (error) {
        const msg = error instanceof Error ? error.message : '无法读取视频画面帧';
        Alert.alert('加载失败', msg);
      } finally {
        setLoadingFrames(false);
      }
    },
    []
  );

  const handleSelectVideo = (video: VideoAsset) => {
    Haptics.selectionAsync().catch(() => {});
    const defaultClipSec = video.durationMs < 3000 ? Math.max(1, Math.round(video.durationMs / 1000)) : 3;
    setSelectedVideo(video);
    setClipDurationSec(defaultClipSec);
    setStartMs(0);
    setFrames([]);
    loadClipFrames(video, 0, defaultClipSec);
  };

  const handleShiftStart = (deltaMs: number) => {
    if (!selectedVideo || loadingFrames) return;
    const clipMs = Math.min(clipDurationSec * 1000, selectedVideo.durationMs);
    const maxStart = Math.max(0, selectedVideo.durationMs - clipMs);
    const nextStart = Math.min(maxStart, Math.max(0, startMs + deltaMs));
    if (Math.abs(nextStart - startMs) < 10) return;
    Haptics.selectionAsync().catch(() => {});
    setStartMs(nextStart);
    loadClipFrames(selectedVideo, nextStart, clipDurationSec);
  };

  const handleSelectClipDuration = (sec: number) => {
    if (!selectedVideo || loadingFrames) return;
    Haptics.selectionAsync().catch(() => {});
    const maxStart = Math.max(0, selectedVideo.durationMs - sec * 1000);
    const clampedStart = Math.min(startMs, maxStart);
    setClipDurationSec(sec);
    setStartMs(clampedStart);
    loadClipFrames(selectedVideo, clampedStart, sec);
  };

  const handleConvert = async () => {
    if (!selectedVideo || converting) return;
    const chosenFrame = frames[selectedFrameIndex];
    const effectiveClipMs = Math.min(clipDurationSec * 1000, Math.max(500, selectedVideo.durationMs - startMs));
    const coverTimestampMs = chosenFrame ? chosenFrame.timestampMs : startMs + effectiveClipMs / 2;

    setConverting(true);
    try {
      const { assetId } = await convertVideoToLivePhoto(
        selectedVideo.id,
        startMs,
        effectiveClipMs,
        coverTimestampMs
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        '转换成功',
        '已将短视频合成为原生实况照片并保存到 iPhone 系统相册！',
        [{ text: '立即查看', onPress: () => onConverted(assetId) }]
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : '转换失败，请尝试更短的片段或更换视频';
      Alert.alert('转换失败', msg);
    } finally {
      setConverting(false);
    }
  };

  // Step 2: Clip & Cover Frame Editor
  if (selectedVideo) {
    const selectedFrame = frames[selectedFrameIndex];
    const effectiveClipMs = Math.min(clipDurationSec * 1000, Math.max(500, selectedVideo.durationMs - startMs));
    const endMs = Math.min(selectedVideo.durationMs, startMs + effectiveClipMs);
    const canTrimStart = selectedVideo.durationMs > effectiveClipMs + 200;

    return (
      <View style={styles.root}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) }]}>
          <Pressable
            onPress={() => setSelectedVideo(null)}
            style={styles.headerBtn}
            disabled={converting}
          >
            <Text style={styles.backText}>← 重选视频</Text>
          </Pressable>
          <LiveBadge active label="视频转实况" />
          <View style={styles.headerBtn} />
        </View>

        {/* Cover Preview */}
        <View style={styles.previewStage}>
          {selectedFrame ? (
            <Image
              source={{ uri: selectedFrame.uri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          ) : (
            <Image
              source={{ uri: selectedVideo.thumbnailUri }}
              style={styles.previewImage}
              resizeMode="contain"
            />
          )}

          <View style={styles.previewBadge}>
            <Text style={styles.previewBadgeText}>
              截取区间 {(startMs / 1000).toFixed(1)}s – {(endMs / 1000).toFixed(1)}s（总长 {(selectedVideo.durationMs / 1000).toFixed(1)}s）
            </Text>
          </View>
        </View>

        {/* Controls Panel */}
        <View style={[styles.editorPanel, { paddingBottom: Math.max(insets.bottom + 14, 24) }]}>
          {/* Clip Duration Presets */}
          <View style={styles.controlRow}>
            <Text style={styles.controlLabel}>实况时长</Text>
            <View style={styles.durationPills}>
              {CLIP_DURATIONS_SEC.map((sec) => {
                const disabled = selectedVideo.durationMs < sec * 1000 - 300 && sec > 2;
                const active = clipDurationSec === sec;
                return (
                  <Pressable
                    key={sec}
                    onPress={() => handleSelectClipDuration(sec)}
                    disabled={disabled || loadingFrames || converting}
                    style={[
                      styles.durationPill,
                      active && styles.durationPillActive,
                      disabled && styles.durationPillDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.durationPillText,
                        active && styles.durationPillTextActive,
                      ]}
                    >
                      {sec}秒
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Start Time Stepper (when video is longer than clip) */}
          {canTrimStart && (
            <View style={styles.controlRow}>
              <Text style={styles.controlLabel}>起始点调整</Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => handleShiftStart(-2000)}
                  style={styles.stepBtn}
                  disabled={startMs <= 0 || loadingFrames || converting}
                >
                  <Text style={styles.stepBtnText}>-2s</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleShiftStart(-500)}
                  style={styles.stepBtn}
                  disabled={startMs <= 0 || loadingFrames || converting}
                >
                  <Text style={styles.stepBtnText}>-0.5s</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleShiftStart(500)}
                  style={styles.stepBtn}
                  disabled={endMs >= selectedVideo.durationMs - 50 || loadingFrames || converting}
                >
                  <Text style={styles.stepBtnText}>+0.5s</Text>
                </Pressable>
                <Pressable
                  onPress={() => handleShiftStart(2000)}
                  style={styles.stepBtn}
                  disabled={endMs >= selectedVideo.durationMs - 50 || loadingFrames || converting}
                >
                  <Text style={styles.stepBtnText}>+2s</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Cover Frame Filmstrip */}
          <View style={styles.filmstripHeader}>
            <Text style={styles.controlLabel}>点击挑选封面照片</Text>
            {selectedFrame && (
              <Text style={styles.coverTimeText}>
                封面帧 {(selectedFrame.timestampMs / 1000).toFixed(2)}s
              </Text>
            )}
          </View>

          {loadingFrames ? (
            <View style={styles.framesLoading}>
              <ActivityIndicator color={colors.liveYellow} />
              <Text style={styles.loadingText}>正在解析视频帧...</Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filmstrip}
            >
              {frames.map((frame, index) => {
                const active = index === selectedFrameIndex;
                return (
                  <Pressable
                    key={`${frame.timestampMs}_${index}`}
                    onPress={() => {
                      setSelectedFrameIndex(index);
                      Haptics.selectionAsync().catch(() => {});
                    }}
                    style={[styles.frameItem, active && styles.frameItemSelected]}
                  >
                    <Image source={{ uri: frame.uri }} style={styles.frameThumb} />
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {/* Convert Action Button */}
          <Pressable
            onPress={handleConvert}
            disabled={converting || loadingFrames}
            style={[styles.convertBtn, (converting || loadingFrames) && { opacity: 0.65 }]}
          >
            {converting ? (
              <View style={styles.convertingRow}>
                <ActivityIndicator color="#000000" size="small" />
                <Text style={styles.convertBtnText}>正在合成原生实况照片...</Text>
              </View>
            ) : (
              <Text style={styles.convertBtnText}>一键合成并保存为实况照片</Text>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  // Step 1: Pick a Video from Photos Library
  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) }]}>
        <Pressable onPress={onBack} style={styles.headerBtn}>
          <Text style={styles.backText}>← 返回</Text>
        </Pressable>

        <Text style={styles.title}>选择短视频</Text>

        <Pressable onPress={loadVideos} style={[styles.headerBtn, { alignItems: 'flex-end' }]}>
          <Text style={styles.refreshText}>刷新</Text>
        </Pressable>
      </View>

      <View style={styles.tipBanner}>
        <Text style={styles.tipText}>
          选择任意系统相册视频，截取 2–5 秒片段并挑选封面帧，即可生成真正的 iOS Live Photo。
        </Text>
      </View>

      {loadingVideos && videos.length === 0 ? (
        <View style={styles.centerEmpty}>
          <ActivityIndicator color={colors.liveYellow} size="large" />
          <Text style={styles.emptySub}>正在读取系统相册视频...</Text>
        </View>
      ) : videos.length === 0 ? (
        <View style={styles.centerEmpty}>
          <Text style={styles.emptyTitle}>相册中暂无视频</Text>
          <Text style={styles.emptySub}>
            请先在 iPhone 录制或保存一段短视频到相册，再下拉刷新。
          </Text>
        </View>
      ) : (
        <FlatList
          data={videos}
          keyExtractor={(item) => item.id}
          numColumns={COLUMNS}
          contentContainerStyle={[
            styles.grid,
            { paddingBottom: Math.max(insets.bottom + 20, 32) },
          ]}
          columnWrapperStyle={styles.row}
          refreshControl={
            <RefreshControl
              refreshing={loadingVideos}
              onRefresh={loadVideos}
              tintColor={colors.liveYellow}
            />
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => handleSelectVideo(item)} style={styles.tile}>
              <Image source={{ uri: item.thumbnailUri }} style={styles.tileImage} />
              <View style={styles.durationBadge}>
                <Text style={styles.durationBadgeText}>{formatDuration(item.durationMs)}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerBtn: {
    minWidth: 78,
    paddingVertical: 6,
  },
  backText: {
    color: colors.liveYellow,
    fontSize: 15,
    fontWeight: '600',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  refreshText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  tipBanner: {
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tipText: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  grid: {
    paddingHorizontal: GAP,
    paddingTop: GAP,
  },
  row: {
    gap: GAP,
    marginBottom: GAP,
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    backgroundColor: colors.surface,
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  durationBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  centerEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    gap: 10,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  previewStage: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
  },
  previewImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  previewBadge: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    backgroundColor: 'rgba(18, 18, 22, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  previewBadgeText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  editorPanel: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
    gap: 12,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  controlLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  durationPills: {
    flexDirection: 'row',
    gap: 8,
  },
  durationPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  durationPillActive: {
    backgroundColor: colors.liveYellowBg,
    borderColor: colors.liveYellow,
  },
  durationPillDisabled: {
    opacity: 0.35,
  },
  durationPillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  durationPillTextActive: {
    color: colors.liveYellow,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: 6,
  },
  stepBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepBtnText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  filmstripHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  coverTimeText: {
    color: colors.liveYellow,
    fontSize: 12,
    fontWeight: '600',
  },
  framesLoading: {
    height: 78,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  filmstrip: {
    paddingHorizontal: 16,
    gap: 6,
  },
  frameItem: {
    width: 54,
    height: 74,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.72,
  },
  frameItemSelected: {
    borderColor: colors.liveYellow,
    opacity: 1,
    transform: [{ scale: 1.04 }],
  },
  frameThumb: {
    width: '100%',
    height: '100%',
  },
  convertBtn: {
    marginHorizontal: 16,
    marginTop: 4,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: colors.liveYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  convertingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  convertBtnText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '700',
  },
});
