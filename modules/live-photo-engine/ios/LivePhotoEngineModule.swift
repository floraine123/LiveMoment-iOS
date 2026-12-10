import AVFoundation
import ExpoModulesCore
import Photos
import UIKit

public final class LivePhotoEngineModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LivePhotoEngine")

    AsyncFunction("getPermissionStatuses") { () -> [String: String] in
      return Self.currentPermissionMap()
    }

    AsyncFunction("requestPermissions") { () async -> [String: String] in
      if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
        _ = await AVCaptureDevice.requestAccess(for: .video)
      }
      if AVCaptureDevice.authorizationStatus(for: .audio) == .notDetermined {
        _ = await AVCaptureDevice.requestAccess(for: .audio)
      }
      if PHPhotoLibrary.authorizationStatus(for: .readWrite) == .notDetermined {
        _ = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
      }
      return Self.currentPermissionMap()
    }

    AsyncFunction("fetchLivePhotos") { (limit: Int, onlyLive: Bool) async throws -> [[String: Any]] in
      let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
      guard status == .authorized || status == .limited else {
        return []
      }

      let fetchOptions = PHFetchOptions()
      fetchOptions.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
      fetchOptions.fetchLimit = max(1, min(limit, 120))
      if onlyLive {
        fetchOptions.predicate = NSPredicate(
          format: "(mediaSubtype & %d) != 0",
          PHAssetMediaSubtype.photoLive.rawValue
        )
      }

      let assets = PHAsset.fetchAssets(with: .image, options: fetchOptions)
      let cacheDir = FileManager.default.temporaryDirectory
        .appendingPathComponent("LiveMomentThumbs", isDirectory: true)
      try? FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)

      let imageManager = PHCachingImageManager()
      let reqOptions = PHImageRequestOptions()
      reqOptions.deliveryMode = .highQualityFormat
      reqOptions.resizeMode = .fast
      reqOptions.isSynchronous = true
      reqOptions.isNetworkAccessAllowed = true

      var items: [[String: Any]] = []
      let targetSize = CGSize(width: 360, height: 360)

      assets.enumerateObjects { asset, _, _ in
        let safeId = asset.localIdentifier.replacingOccurrences(of: "/", with: "_")
        let thumbURL = cacheDir.appendingPathComponent("\(safeId).jpg")

        if !FileManager.default.fileExists(atPath: thumbURL.path) {
          imageManager.requestImage(
            for: asset,
            targetSize: targetSize,
            contentMode: .aspectFill,
            options: reqOptions
          ) { image, _ in
            if let data = image?.jpegData(compressionQuality: 0.78) {
              try? data.write(to: thumbURL)
            }
          }
        }

        items.append([
          "id": asset.localIdentifier,
          "thumbnailUri": thumbURL.absoluteString,
          "width": asset.pixelWidth,
          "height": asset.pixelHeight,
          "createdAt": (asset.creationDate?.timeIntervalSince1970 ?? 0) * 1000.0,
          "isLivePhoto": asset.mediaSubtypes.contains(.photoLive),
          "isFavorite": asset.isFavorite
        ])
      }

      return items
    }

    AsyncFunction("toggleFavorite") { (assetId: String) async throws -> Bool in
      let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
      guard let asset = fetchResult.firstObject else {
        throw NSError(
          domain: "LivePhotoEngine",
          code: 404,
          userInfo: [NSLocalizedDescriptionKey: "Asset not found"]
        )
      }
      let nextFavorite = !asset.isFavorite
      try await PHPhotoLibrary.shared().performChanges {
        let req = PHAssetChangeRequest(for: asset)
        req.isFavorite = nextFavorite
      }
      return nextFavorite
    }

    AsyncFunction("deleteAsset") { (assetId: String) async throws -> Bool in
      let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
      guard let asset = fetchResult.firstObject else {
        return false
      }
      try await PHPhotoLibrary.shared().performChanges {
        PHAssetChangeRequest.deleteAssets([asset] as NSArray)
      }
      return true
    }

    AsyncFunction("extractFrames") { (assetId: String, frameCount: Int) async throws -> [String: Any] in
      let result = try await LivePhotoAssembler.extractFrames(
        assetId: assetId,
        frameCount: frameCount
      )
      return [
        "durationMs": result.durationMs,
        "frames": result.frames.map { frame in
          [
            "timestampMs": frame.timestampMs,
            "uri": frame.uri
          ]
        }
      ]
    }

    AsyncFunction("updateCoverFrame") { (assetId: String, timestampMs: Double) async throws -> [String: Any] in
      let newAssetId = try await LivePhotoAssembler.updateCoverFrame(
        assetId: assetId,
        timestampMs: timestampMs
      )
      return [
        "assetId": newAssetId
      ]
    }

    AsyncFunction("fetchVideos") { (limit: Int) async throws -> [[String: Any]] in
      let status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
      guard status == .authorized || status == .limited else {
        return []
      }

      let fetchOptions = PHFetchOptions()
      fetchOptions.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
      fetchOptions.fetchLimit = max(1, min(limit, 80))

      let assets = PHAsset.fetchAssets(with: .video, options: fetchOptions)
      let cacheDir = FileManager.default.temporaryDirectory
        .appendingPathComponent("LiveMomentVideoThumbs", isDirectory: true)
      try? FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)

      let imageManager = PHCachingImageManager()
      let reqOptions = PHImageRequestOptions()
      reqOptions.deliveryMode = .highQualityFormat
      reqOptions.resizeMode = .fast
      reqOptions.isSynchronous = true
      reqOptions.isNetworkAccessAllowed = true

      var items: [[String: Any]] = []
      let targetSize = CGSize(width: 360, height: 360)

      assets.enumerateObjects { asset, _, _ in
        let safeId = asset.localIdentifier.replacingOccurrences(of: "/", with: "_")
        let thumbURL = cacheDir.appendingPathComponent("\(safeId).jpg")

        if !FileManager.default.fileExists(atPath: thumbURL.path) {
          imageManager.requestImage(
            for: asset,
            targetSize: targetSize,
            contentMode: .aspectFill,
            options: reqOptions
          ) { image, _ in
            if let data = image?.jpegData(compressionQuality: 0.78) {
              try? data.write(to: thumbURL)
            }
          }
        }

        items.append([
          "id": asset.localIdentifier,
          "thumbnailUri": thumbURL.absoluteString,
          "durationMs": asset.duration * 1000.0,
          "width": asset.pixelWidth,
          "height": asset.pixelHeight,
          "createdAt": (asset.creationDate?.timeIntervalSince1970 ?? 0) * 1000.0
        ])
      }

      return items
    }

    AsyncFunction("extractVideoFrames") { (videoAssetId: String, startMs: Double, clipDurationMs: Double, frameCount: Int) async throws -> [String: Any] in
      let result = try await LivePhotoAssembler.extractVideoFrames(
        videoAssetId: videoAssetId,
        startMs: startMs,
        clipDurationMs: clipDurationMs,
        frameCount: frameCount
      )
      return [
        "durationMs": result.durationMs,
        "frames": result.frames.map { frame in
          [
            "timestampMs": frame.timestampMs,
            "uri": frame.uri
          ]
        }
      ]
    }

    AsyncFunction("convertVideoToLivePhoto") { (videoAssetId: String, startMs: Double, clipDurationMs: Double, coverTimestampMs: Double) async throws -> [String: Any] in
      let newAssetId = try await LivePhotoAssembler.convertVideoToLivePhoto(
        videoAssetId: videoAssetId,
        startMs: startMs,
        clipDurationMs: clipDurationMs,
        coverTimestampMs: coverTimestampMs
      )
      return [
        "assetId": newAssetId
      ]
    }

    // Native Live Camera View
    View(LiveCameraView.self) {
      Events(
        "onCameraReady",
        "onLivePhotoCapturing",
        "onPhotoCaptured",
        "onFocusPoint",
        "onError"
      )

      Prop("facing") { (view: LiveCameraView, facing: String) in
        view.setFacing(facing)
      }

      Prop("zoom") { (view: LiveCameraView, zoom: Double) in
        view.setZoom(zoom)
      }

      Prop("flashMode") { (view: LiveCameraView, flashMode: String) in
        view.setFlashMode(flashMode)
      }

      Prop("livePhotoEnabled") { (view: LiveCameraView, enabled: Bool) in
        view.setLivePhotoEnabled(enabled)
      }

      Prop("isActive") { (view: LiveCameraView, isActive: Bool) in
        view.setIsActive(isActive)
      }

      AsyncFunction("capturePhoto") { (view: LiveCameraView) async throws -> [String: Any] in
        return try await withCheckedThrowingContinuation { continuation in
          view.capturePhoto { result in
            switch result {
            case .success(let captured):
              continuation.resume(returning: [
                "assetId": captured.assetId,
                "photoUri": captured.photoUri,
                "isLivePhoto": captured.isLivePhoto,
                "createdAt": captured.createdAt
              ])
            case .failure(let error):
              continuation.resume(throwing: error)
            }
          }
        }
      }
    }

    // Native PHLivePhotoView Player
    View(LivePhotoPlayerView.self) {
      Events("onPlaybackStateChange", "onLoadComplete")

      Prop("assetId") { (view: LivePhotoPlayerView, assetId: String) in
        view.setAssetId(assetId)
      }

      Prop("muted") { (view: LivePhotoPlayerView, muted: Bool) in
        view.setMuted(muted)
      }

      Prop("contentMode") { (view: LivePhotoPlayerView, mode: String) in
        view.setContentMode(mode)
      }

      Prop("playbackTrigger") { (view: LivePhotoPlayerView, trigger: Int) in
        view.setPlaybackTrigger(trigger)
      }
    }
  }

  private static func currentPermissionMap() -> [String: String] {
    let camera = mapAVStatus(AVCaptureDevice.authorizationStatus(for: .video))
    let microphone = mapAVStatus(AVCaptureDevice.authorizationStatus(for: .audio))
    let photos = mapPHStatus(PHPhotoLibrary.authorizationStatus(for: .readWrite))
    return [
      "camera": camera,
      "microphone": microphone,
      "photos": photos
    ]
  }

  private static func mapAVStatus(_ status: AVAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "granted"
    case .denied, .restricted: return "denied"
    case .notDetermined: return "undetermined"
    @unknown default: return "undetermined"
    }
  }

  private static func mapPHStatus(_ status: PHAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "granted"
    case .limited: return "limited"
    case .denied, .restricted: return "denied"
    case .notDetermined: return "undetermined"
    @unknown default: return "undetermined"
    }
  }
}
