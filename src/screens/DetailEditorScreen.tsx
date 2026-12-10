import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  deleteAsset,
  extractFrames,
  LivePhotoPlayerView,
  toggleFavorite,
  updateCoverFrame,
  type ExtractedFrameItem,
  type LivePhotoAsset,
} from '../../modules/live-photo-engine';
import { LiveBadge } from '../components/LiveBadge';
import { colors } from '../theme/colors';

interface DetailEditorScreenProps {
  asset: LivePhotoAsset;
  onBack: () => void;
  onAssetUpdated: (newAssetId?: string) => void;
  onAssetDeleted: (assetId: string) => void;
}

export function DetailEditorScreen({
  asset,
  onBack,
  onAssetUpdated,
  onAssetDeleted,
}: DetailEditorScreenProps) {
  const insets = useSafeAreaInsets();

  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [playbackTrigger, setPlaybackTrigger] = useState(0);
  const [isFavorite, setIsFavorite] = useState(asset.isFavorite);

  // Cover Frame Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [loadingFrames, setLoadingFrames] = useState(false);
  const [savingCover, setSavingCover] = useState(false);
  const [frames, setFrames] = useState<ExtractedFrameItem[]>([]);
  const [durationMs, setDurationMs] = useState(0);
  const [selectedFrameIndex, setSelectedFrameIndex] = useState(0);

  useEffect(() => {
    setIsFavorite(asset.isFavorite);
    setEditorOpen(false);
    setFrames([]);
  }, [asset.id, asset.isFavorite]);

  const handleOpenCoverEditor = async () => {
    if (!asset.isLivePhoto) {
      Alert.alert('提示', '仅实况照片支持挑选和更改封面帧。');
      return;
    }

    if (editorOpen) {
      setEditorOpen(false);
      return;
    }

    setEditorOpen(true);
    if (frames.length > 0) return;

    setLoadingFrames(true);
    try {
      const result = await extractFrames(asset.id, 12);
      setFrames(result.frames);
      setDurationMs(result.durationMs);
      setSelectedFrameIndex(Math.floor(result.frames.length / 2));
    } catch (error) {
      const msg = error instanceof Error ? error.message : '无法解析实况视频帧';
      Alert.alert('解析失败', msg);
      setEditorOpen(false);
    } finally {
      setLoadingFrames(false);
    }
  };

  const handleSaveCoverFrame = async () => {
    const selected = frames[selectedFrameIndex];
    if (!selected || savingCover) return;

    setSavingCover(true);
    try {
      const { assetId: newAssetId } = await updateCoverFrame(
        asset.id,
        selected.timestampMs
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert(
        '封面帧已更新',
        '已基于所选帧重新合成原生 Live Photo 并保存到系统相册。'
      );
      setEditorOpen(false);
      onAssetUpdated(newAssetId);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '保存封面帧失败';
      Alert.alert('保存失败', msg);
    } finally {
      setSavingCover(false);
    }
  };

  const handleToggleFavorite = async () => {
    try {
      const next = await toggleFavorite(asset.id);
      setIsFavorite(next);
      Haptics.selectionAsync().catch(() => {});
      onAssetUpdated();
    } catch {
      // Ignore
    }
  };

  const handleDelete = () => {
    Alert.alert('删除照片', '确定要从系统相册中删除这张照片吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            const ok = await deleteAsset(asset.id);
            if (ok) {
              onAssetDeleted(asset.id);
            }
          } catch (error) {
            const msg = error instanceof Error ? error.message : '删除失败';
            Alert.alert('错误', msg);
          }
        },
      },
    ]);
  };

  const selectedFrame = frames[selectedFrameIndex];

  return (
    <View style={styles.root}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 14) }]}>
        <Pressable onPress={onBack} style={styles.navButton}>
          <Text style={styles.navText}>← 返回</Text>
        </Pressable>

        {asset.isLivePhoto ? (
          <LiveBadge
            active
            pulsing={isPlaying}
            label={isPlaying ? 'LIVE 播放中' : 'LIVE'}
          />
        ) : (
          <Text style={styles.staticLabel}>静态照片</Text>
        )}

        <Pressable
          onPress={() => setMuted((m) => !m)}
          style={[styles.navButton, { alignItems: 'flex-end' }]}
        >
          <Text style={styles.navText}>{muted ? '🔇 静音' : '🔊 有声'}</Text>
        </Pressable>
      </View>

      {/* Main Stage: Either selected cover frame preview or native PHLivePhotoView */}
      <View style={styles.stage}>
        {editorOpen && selectedFrame ? (
          <Image
            source={{ uri: selectedFrame.uri }}
            style={styles.coverPreviewImage}
            resizeMode="contain"
          />
        ) : (
          <LivePhotoPlayerView
            assetId={asset.id}
            muted={muted}
            contentMode="contain"
            playbackTrigger={playbackTrigger}
            style={styles.player}
            onPlaybackStateChange={(e) => setIsPlaying(e.nativeEvent.isPlaying)}
          />
        )}

        {!editorOpen && asset.isLivePhoto && (
          <View style={styles.hintBar} pointerEvents="box-none">
            <Pressable
              onPress={() => setPlaybackTrigger((n) => n + 1)}
              style={styles.playPill}
            >
              <Text style={styles.playPillText}>▶ 点击预览或长按画面播放实况</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Cover Frame Filmstrip Editor Drawer */}
      {editorOpen && (
        <View style={styles.editorDrawer}>
          <View style={styles.editorHeader}>
            <Text style={styles.editorTitle}>滑动挑选主要封面帧</Text>
            {selectedFrame && (
              <Text style={styles.timeCode}>
                {(selectedFrame.timestampMs / 1000).toFixed(2)}s / {(durationMs / 1000).toFixed(2)}s
              </Text>
            )}
          </View>

          {loadingFrames ? (
            <View style={styles.framesLoading}>
              <ActivityIndicator color={colors.liveYellow} />
              <Text style={styles.framesLoadingText}>正在提取实况视频帧...</Text>
            </View>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filmstrip}
              >
                {frames.map((frame, index) => {
                  const selected = index === selectedFrameIndex;
                  return (
                    <Pressable
                      key={`${frame.timestampMs}_${index}`}
                      onPress={() => {
                        setSelectedFrameIndex(index);
                        Haptics.selectionAsync().catch(() => {});
                      }}
                      style={[
                        styles.frameItem,
                        selected && styles.frameItemSelected,
                      ]}
                    >
                      <Image
                        source={{ uri: frame.uri }}
                        style={styles.frameThumb}
                      />
                    </Pressable>
                  );
                })}
              </ScrollView>

              <View style={styles.editorActions}>
                <Pressable
                  onPress={() => setEditorOpen(false)}
                  style={styles.cancelBtn}
                  disabled={savingCover}
                >
                  <Text style={styles.cancelBtnText}>取消</Text>
                </Pressable>
                <Pressable
                  onPress={handleSaveCoverFrame}
                  style={styles.saveBtn}
                  disabled={savingCover}
                >
                  {savingCover ? (
                    <ActivityIndicator color="#000000" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>设为主要封面照片</Text>
                  )}
                </Pressable>
              </View>
            </>
          )}
        </View>
      )}

      {/* Bottom Action Bar */}
      <View
        style={[
          styles.bottomBar,
          { paddingBottom: Math.max(insets.bottom + 12, 24) },
        ]}
      >
        <Pressable onPress={handleToggleFavorite} style={styles.actionItem}>
          <Text style={[styles.actionIcon, isFavorite && { color: colors.danger }]}>
            {isFavorite ? '♥' : '♡'}
          </Text>
          <Text style={styles.actionLabel}>{isFavorite ? '已收藏' : '收藏'}</Text>
        </Pressable>

        <Pressable onPress={handleOpenCoverEditor} style={styles.actionItem}>
          <Text
            style={[
              styles.actionIcon,
              editorOpen && { color: colors.liveYellow },
            ]}
          >
            🎞
          </Text>
          <Text
            style={[
              styles.actionLabel,
              editorOpen && { color: colors.liveYellow },
            ]}
          >
            编辑封面帧
          </Text>
        </Pressable>

        <Pressable onPress={handleDelete} style={styles.actionItem}>
          <Text style={[styles.actionIcon, { color: colors.danger }]}>🗑</Text>
          <Text style={[styles.actionLabel, { color: colors.danger }]}>删除</Text>
        </Pressable>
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
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  navButton: {
    minWidth: 74,
    paddingVertical: 6,
  },
  navText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  staticLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  stage: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
  },
  player: {
    flex: 1,
  },
  coverPreviewImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  hintBar: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  playPill: {
    backgroundColor: 'rgba(18, 18, 22, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  playPillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '500',
  },
  editorDrawer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
    paddingBottom: 14,
  },
  editorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  editorTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  timeCode: {
    color: colors.liveYellow,
    fontSize: 12,
    fontWeight: '600',
  },
  framesLoading: {
    height: 92,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  framesLoadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  filmstrip: {
    paddingHorizontal: 16,
    gap: 6,
  },
  frameItem: {
    width: 56,
    height: 76,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.72,
  },
  frameItemSelected: {
    borderColor: colors.liveYellow,
    opacity: 1,
    transform: [{ scale: 1.05 }],
  },
  frameThumb: {
    width: '100%',
    height: '100%',
  },
  editorActions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    marginTop: 14,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 2,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: colors.liveYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '700',
  },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 12,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  actionItem: {
    alignItems: 'center',
    gap: 4,
    minWidth: 72,
  },
  actionIcon: {
    color: colors.textPrimary,
    fontSize: 20,
  },
  actionLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
});
