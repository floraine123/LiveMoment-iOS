import ExpoModulesCore
import Photos
import PhotosUI
import UIKit

final class LivePhotoPlayerView: ExpoView, PHLivePhotoViewDelegate {
  let onPlaybackStateChange = EventDispatcher()
  let onLoadComplete = EventDispatcher()

  private let livePhotoView = PHLivePhotoView()
  private let fallbackImageView = UIImageView()
  private var currentAssetId: String = ""
  private var currentRequestId: PHImageRequestID = PHInvalidImageRequestID
  private var lastPlaybackTrigger: Int = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .black

    fallbackImageView.contentMode = .scaleAspectFit
    fallbackImageView.clipsToBounds = true
    addSubview(fallbackImageView)

    livePhotoView.contentMode = .scaleAspectFit
    livePhotoView.clipsToBounds = true
    livePhotoView.delegate = self
    addSubview(livePhotoView)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    fallbackImageView.frame = bounds
    livePhotoView.frame = bounds
  }

  func setAssetId(_ assetId: String) {
    guard assetId != currentAssetId else { return }
    currentAssetId = assetId
    loadAsset(assetId)
  }

  func setMuted(_ muted: Bool) {
    livePhotoView.isMuted = muted
  }

  func setContentMode(_ mode: String) {
    let uiMode: UIView.ContentMode = mode == "cover" ? .scaleAspectFill : .scaleAspectFit
    livePhotoView.contentMode = uiMode
    fallbackImageView.contentMode = uiMode
  }

  func setPlaybackTrigger(_ trigger: Int) {
    guard trigger > 0 && trigger != lastPlaybackTrigger else { return }
    lastPlaybackTrigger = trigger
    if livePhotoView.livePhoto != nil {
      livePhotoView.stopPlayback()
      livePhotoView.startPlayback(with: .full)
    }
  }

  private func loadAsset(_ assetId: String) {
    if currentRequestId != PHInvalidImageRequestID {
      PHImageManager.default().cancelImageRequest(currentRequestId)
      currentRequestId = PHInvalidImageRequestID
    }

    guard !assetId.isEmpty else {
      livePhotoView.livePhoto = nil
      fallbackImageView.image = nil
      return
    }

    let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
    guard let asset = fetchResult.firstObject else { return }

    let scale = UIScreen.main.scale
    let targetSize = CGSize(
      width: max(bounds.width, 390) * scale,
      height: max(bounds.height, 520) * scale
    )

    let isLive = asset.mediaSubtypes.contains(.photoLive)

    if isLive {
      let options = PHLivePhotoRequestOptions()
      options.deliveryMode = .highQualityFormat
      options.isNetworkAccessAllowed = true

      currentRequestId = PHImageManager.default().requestLivePhoto(
        for: asset,
        targetSize: targetSize,
        contentMode: .aspectFit,
        options: options
      ) { [weak self] livePhoto, info in
        guard let self = self else { return }
        DispatchQueue.main.async {
          if let livePhoto = livePhoto {
            self.fallbackImageView.isHidden = true
            self.livePhotoView.isHidden = false
            self.livePhotoView.livePhoto = livePhoto
            let isDegraded = (info?[PHImageResultIsDegradedKey] as? Bool) ?? false
            if !isDegraded {
              self.onLoadComplete(["isLivePhoto": true])
            }
          }
        }
      }
    } else {
      let options = PHImageRequestOptions()
      options.deliveryMode = .highQualityFormat
      options.isNetworkAccessAllowed = true

      currentRequestId = PHImageManager.default().requestImage(
        for: asset,
        targetSize: targetSize,
        contentMode: .aspectFit,
        options: options
      ) { [weak self] image, info in
        guard let self = self else { return }
        DispatchQueue.main.async {
          if let image = image {
            self.livePhotoView.livePhoto = nil
            self.livePhotoView.isHidden = true
            self.fallbackImageView.isHidden = false
            self.fallbackImageView.image = image
            let isDegraded = (info?[PHImageResultIsDegradedKey] as? Bool) ?? false
            if !isDegraded {
              self.onLoadComplete(["isLivePhoto": false])
            }
          }
        }
      }
    }
  }

  // MARK: - PHLivePhotoViewDelegate

  func livePhotoView(
    _ livePhotoView: PHLivePhotoView,
    willBeginPlaybackWith playbackStyle: PHLivePhotoViewPlaybackStyle
  ) {
    let generator = UIImpactFeedbackGenerator(style: .light)
    generator.impactOccurred()
    onPlaybackStateChange(["isPlaying": true])
  }

  func livePhotoView(
    _ livePhotoView: PHLivePhotoView,
    didEndPlaybackWith playbackStyle: PHLivePhotoViewPlaybackStyle
  ) {
    onPlaybackStateChange(["isPlaying": false])
  }
}
