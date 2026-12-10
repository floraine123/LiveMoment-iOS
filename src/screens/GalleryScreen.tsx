import React from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LivePhotoAsset } from '../../modules/live-photo-engine';
import { LiveBadge } from '../components/LiveBadge';
import { colors } from '../theme/colors';

interface GalleryScreenProps {
  assets: LivePhotoAsset[];
  loading: boolean;
  onlyLive: boolean;
  onToggleFilter: (onlyLive: boolean) => void;
  onRefresh: () => void;
  onSelectAsset: (asset: LivePhotoAsset) => void;
  onOpenVideoToLive: () => void;
  onBackToCamera: () => void;
}

const COLUMNS = 3;
const GAP = 3;
const TILE_SIZE = Math.floor((Dimensions.get('window').width - GAP * (COLUMNS + 1)) / COLUMNS);

export function GalleryScreen({
  assets,
  loading,
  onlyLive,
  onToggleFilter,
  onRefresh,
  onSelectAsset,
  onOpenVideoToLive,
  onBackToCamera,
}: GalleryScreenProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14) }]}>
        <Pressable onPress={onBackToCamera} style={styles.backButton}>
          <Text style={styles.backText}>← 相机</Text>
        </Pressable>

        <Text style={styles.title}>实况相册</Text>

        <Pressable onPress={onOpenVideoToLive} style={styles.refreshButton}>
          <Text style={styles.videoConvertText}>视频转实况</Text>
        </Pressable>
      </View>

      {/* Filter Segmented Bar */}
      <View style={styles.filterRow}>
        <Pressable
          onPress={() => onToggleFilter(true)}
          style={[styles.filterTab, onlyLive && styles.filterTabActive]}
        >
          <Text style={[styles.filterText, onlyLive && styles.filterTextActive]}>
            仅实况照片
          </Text>
        </Pressable>
        <Pressable
          onPress={() => onToggleFilter(false)}
          style={[styles.filterTab, !onlyLive && styles.filterTabActive]}
        >
          <Text style={[styles.filterText, !onlyLive && styles.filterTextActive]}>
            全部照片
          </Text>
        </Pressable>
      </View>

      {/* Grid */}
      {loading && assets.length === 0 ? (
        <View style={styles.centerEmpty}>
          <ActivityIndicator color={colors.liveYellow} size="large" />
          <Text style={styles.emptySubtitle}>正在加载系统相册...</Text>
        </View>
      ) : assets.length === 0 ? (
        <View style={styles.centerEmpty}>
          <Text style={styles.emptyTitle}>还没有实况照片</Text>
          <Text style={styles.emptySubtitle}>
            返回相机按下快门拍摄一张，会自动保存到 iPhone 系统相册并显示在这里。
          </Text>
          <Pressable onPress={onBackToCamera} style={styles.ctaButton}>
            <Text style={styles.ctaText}>去拍一张</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={assets}
          keyExtractor={(item) => item.id}
          numColumns={COLUMNS}
          contentContainerStyle={[
            styles.grid,
            { paddingBottom: Math.max(insets.bottom + 20, 32) },
          ]}
          columnWrapperStyle={styles.row}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={onRefresh}
              tintColor={colors.liveYellow}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onSelectAsset(item)}
              style={styles.tile}
            >
              <Image
                source={{ uri: item.thumbnailUri }}
                style={styles.tileImage}
              />
              {item.isLivePhoto && (
                <View style={styles.liveTag}>
                  <LiveBadge active compact label="LIVE" />
                </View>
              )}
              {item.isFavorite && (
                <View style={styles.favTag}>
                  <Text style={styles.favHeart}>♥</Text>
                </View>
              )}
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
  backButton: {
    minWidth: 68,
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
  refreshButton: {
    minWidth: 68,
    alignItems: 'flex-end',
    paddingVertical: 6,
  },
  refreshText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  videoConvertText: {
    color: colors.liveYellow,
    fontSize: 14,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 12,
    padding: 3,
    borderRadius: 12,
    backgroundColor: colors.surfaceElevated,
  },
  filterTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  filterTabActive: {
    backgroundColor: '#2C2C34',
  },
  filterText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  filterTextActive: {
    color: colors.textPrimary,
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
  liveTag: {
    position: 'absolute',
    top: 6,
    left: 6,
  },
  favTag: {
    position: 'absolute',
    bottom: 6,
    right: 7,
  },
  favHeart: {
    color: colors.danger,
    fontSize: 14,
  },
  centerEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    gap: 12,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
  },
  ctaButton: {
    marginTop: 8,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: colors.liveYellow,
  },
  ctaText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '700',
  },
});
