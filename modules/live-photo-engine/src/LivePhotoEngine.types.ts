import type { ViewProps } from 'react-native';

export type PermissionStatus = 'granted' | 'limited' | 'denied' | 'undetermined';

export interface PermissionStatuses {
  camera: PermissionStatus;
  microphone: PermissionStatus;
  photos: PermissionStatus;
}

export type CameraFacing = 'back' | 'front';
export type FlashMode = 'off' | 'on' | 'auto';

export interface LivePhotoAsset {
  id: string;
  thumbnailUri: string;
  width: number;
  height: number;
  createdAt: number;
  isLivePhoto: boolean;
  isFavorite: boolean;
}

export interface VideoAsset {
  id: string;
  thumbnailUri: string;
  durationMs: number;
  width: number;
  height: number;
  createdAt: number;
}

export interface CapturedPhotoResult {
  assetId: string;
  photoUri: string;
  isLivePhoto: boolean;
  createdAt: number;
}

export interface ExtractedFrameItem {
  timestampMs: number;
  uri: string;
}

export interface ExtractedFramesResult {
  durationMs: number;
  frames: ExtractedFrameItem[];
}

export interface CameraReadyEvent {
  isLivePhotoSupported: boolean;
  hasUltraWide: boolean;
  hasTelephoto: boolean;
}

export interface LiveCameraViewRef {
  capturePhoto: () => Promise<CapturedPhotoResult>;
}

export interface LiveCameraViewProps extends ViewProps {
  facing?: CameraFacing;
  zoom?: number;
  flashMode?: FlashMode;
  livePhotoEnabled?: boolean;
  isActive?: boolean;
  onCameraReady?: (event: { nativeEvent: CameraReadyEvent }) => void;
  onLivePhotoCapturing?: (event: { nativeEvent: { isCapturing: boolean } }) => void;
  onPhotoCaptured?: (event: { nativeEvent: CapturedPhotoResult }) => void;
  onFocusPoint?: (event: { nativeEvent: { x: number; y: number } }) => void;
  onError?: (event: { nativeEvent: { message: string } }) => void;
}

export interface LivePhotoPlayerViewProps extends ViewProps {
  assetId: string;
  muted?: boolean;
  contentMode?: 'contain' | 'cover';
  playbackTrigger?: number;
  onPlaybackStateChange?: (event: { nativeEvent: { isPlaying: boolean } }) => void;
  onLoadComplete?: (event: { nativeEvent: { isLivePhoto: boolean } }) => void;
}
