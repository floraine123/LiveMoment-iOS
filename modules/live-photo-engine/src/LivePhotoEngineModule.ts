import { requireOptionalNativeModule } from 'expo-modules-core';
import type {
  ExtractedFramesResult,
  LivePhotoAsset,
  PermissionStatuses,
} from './LivePhotoEngine.types';

interface NativeLivePhotoEngineModule {
  getPermissionStatuses(): Promise<PermissionStatuses>;
  requestPermissions(): Promise<PermissionStatuses>;
  fetchLivePhotos(limit: number, onlyLive: boolean): Promise<LivePhotoAsset[]>;
  toggleFavorite(assetId: string): Promise<boolean>;
  deleteAsset(assetId: string): Promise<boolean>;
  extractFrames(assetId: string, frameCount: number): Promise<ExtractedFramesResult>;
  updateCoverFrame(assetId: string, timestampMs: number): Promise<{ assetId: string }>;
}

const nativeModule = requireOptionalNativeModule<NativeLivePhotoEngineModule>('LivePhotoEngine');

export const isNativeLivePhotoEngineAvailable = nativeModule !== null;

export async function getPermissionStatuses(): Promise<PermissionStatuses> {
  if (!nativeModule) {
    return { camera: 'undetermined', microphone: 'undetermined', photos: 'undetermined' };
  }
  return nativeModule.getPermissionStatuses();
}

export async function requestPermissions(): Promise<PermissionStatuses> {
  if (!nativeModule) {
    return { camera: 'denied', microphone: 'denied', photos: 'denied' };
  }
  return nativeModule.requestPermissions();
}

export async function fetchLivePhotos(
  limit = 60,
  onlyLive = false
): Promise<LivePhotoAsset[]> {
  if (!nativeModule) {
    return [];
  }
  return nativeModule.fetchLivePhotos(limit, onlyLive);
}

export async function toggleFavorite(assetId: string): Promise<boolean> {
  if (!nativeModule) {
    return false;
  }
  return nativeModule.toggleFavorite(assetId);
}

export async function deleteAsset(assetId: string): Promise<boolean> {
  if (!nativeModule) {
    return false;
  }
  return nativeModule.deleteAsset(assetId);
}

export async function extractFrames(
  assetId: string,
  frameCount = 12
): Promise<ExtractedFramesResult> {
  if (!nativeModule) {
    return { durationMs: 0, frames: [] };
  }
  return nativeModule.extractFrames(assetId, frameCount);
}

export async function updateCoverFrame(
  assetId: string,
  timestampMs: number
): Promise<{ assetId: string }> {
  if (!nativeModule) {
    throw new Error('LivePhotoEngine native module is not available in this runtime.');
  }
  return nativeModule.updateCoverFrame(assetId, timestampMs);
}
