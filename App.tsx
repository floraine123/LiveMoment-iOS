import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  fetchLivePhotos,
  getPermissionStatuses,
  isNativeLivePhotoEngineAvailable,
  requestPermissions,
  type CapturedPhotoResult,
  type LivePhotoAsset,
  type PermissionStatuses,
} from './modules/live-photo-engine';
import { CameraScreen } from './src/screens/CameraScreen';
import { DetailEditorScreen } from './src/screens/DetailEditorScreen';
import { GalleryScreen } from './src/screens/GalleryScreen';
import { VideoToLiveScreen } from './src/screens/VideoToLiveScreen';
import { colors } from './src/theme/colors';

type Route = 'camera' | 'gallery' | 'detail' | 'videoToLive';

function LiveMomentApp() {
  const [route, setRoute] = useState<Route>('camera');
  const [permissions, setPermissions] = useState<PermissionStatuses | null>(null);
  const [assets, setAssets] = useState<LivePhotoAsset[]>([]);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [onlyLive, setOnlyLive] = useState(true);
  const [selectedAsset, setSelectedAsset] = useState<LivePhotoAsset | null>(null);
  const [latestThumbUri, setLatestThumbUri] = useState<string | undefined>(undefined);

  const loadGallery = useCallback(
    async (filterOnlyLive: boolean, focusAssetId?: string) => {
      setLoadingGallery(true);
      try {
        const list = await fetchLivePhotos(60, filterOnlyLive);
        setAssets(list);
        if (list.length > 0 && !latestThumbUri) {
          setLatestThumbUri(list[0].thumbnailUri);
        }
        if (focusAssetId) {
          const found = list.find((item) => item.id === focusAssetId);
          if (found) {
            setSelectedAsset(found);
          }
        }
      } finally {
        setLoadingGallery(false);
      }
    },
    [latestThumbUri]
  );

  useEffect(() => {
    (async () => {
      const current = await getPermissionStatuses();
      setPermissions(current);
      if (current.photos === 'granted' || current.photos === 'limited') {
        loadGallery(true);
      }
    })();
  }, [loadGallery]);

  const handleRequestPermissions = async () => {
    const next = await requestPermissions();
    setPermissions(next);
    if (next.photos === 'granted' || next.photos === 'limited') {
      loadGallery(onlyLive);
    }
  };

  const handlePhotoSaved = (result: CapturedPhotoResult) => {
    setLatestThumbUri(result.photoUri);
    loadGallery(onlyLive);
  };

  const handleOpenGallery = () => {
    setRoute('gallery');
    loadGallery(onlyLive);
  };

  const handleToggleFilter = (nextOnlyLive: boolean) => {
    setOnlyLive(nextOnlyLive);
    loadGallery(nextOnlyLive);
  };

  const needsPermissions =
    isNativeLivePhotoEngineAvailable &&
    permissions !== null &&
    (permissions.camera !== 'granted' ||
      (permissions.photos !== 'granted' && permissions.photos !== 'limited'));

  if (needsPermissions) {
    return (
      <View style={styles.permissionScreen}>
        <StatusBar style="light" />
        <Text style={styles.permissionTitle}>开启实况拍摄权限</Text>
        <Text style={styles.permissionDesc}>
          LiveMoment 需要访问相机、麦克风和系统相册，以在 iPhone 上拍摄带声音的原生 Live Photo、写入系统相册并编辑封面帧。
        </Text>
        <Pressable onPress={handleRequestPermissions} style={styles.permissionBtn}>
          <Text style={styles.permissionBtnText}>授权相机与相册</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {route === 'camera' && (
        <CameraScreen
          isActive={route === 'camera'}
          latestThumbnailUri={latestThumbUri ?? assets[0]?.thumbnailUri}
          onOpenGallery={handleOpenGallery}
          onOpenVideoToLive={() => setRoute('videoToLive')}
          onPhotoSaved={handlePhotoSaved}
        />
      )}

      {route === 'gallery' && (
        <GalleryScreen
          assets={assets}
          loading={loadingGallery}
          onlyLive={onlyLive}
          onToggleFilter={handleToggleFilter}
          onRefresh={() => loadGallery(onlyLive)}
          onSelectAsset={(item) => {
            setSelectedAsset(item);
            setRoute('detail');
          }}
          onOpenVideoToLive={() => setRoute('videoToLive')}
          onBackToCamera={() => setRoute('camera')}
        />
      )}

      {route === 'videoToLive' && (
        <VideoToLiveScreen
          onBack={() => setRoute('camera')}
          onConverted={async (newLivePhotoAssetId) => {
            setOnlyLive(true);
            const list = await fetchLivePhotos(60, true);
            setAssets(list);
            const created = list.find((item) => item.id === newLivePhotoAssetId) ?? list[0];
            if (created) {
              setLatestThumbUri(created.thumbnailUri);
              setSelectedAsset(created);
              setRoute('detail');
            } else {
              setRoute('gallery');
            }
          }}
        />
      )}

      {route === 'detail' && selectedAsset && (
        <DetailEditorScreen
          asset={selectedAsset}
          onBack={() => setRoute('gallery')}
          onAssetUpdated={(newId) => {
            loadGallery(onlyLive, newId);
          }}
          onAssetDeleted={(deletedId) => {
            setAssets((prev) => prev.filter((item) => item.id !== deletedId));
            setSelectedAsset(null);
            setRoute('gallery');
          }}
        />
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <LiveMomentApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  permissionScreen: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  permissionTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 12,
  },
  permissionDesc: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
  },
  permissionBtn: {
    backgroundColor: colors.liveYellow,
    paddingHorizontal: 26,
    paddingVertical: 13,
    borderRadius: 999,
  },
  permissionBtnText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '700',
  },
});
