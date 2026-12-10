import AVFoundation
import Photos
import UIKit

struct CapturedLivePhotoResult {
  let assetId: String
  let photoUri: String
  let videoUri: String?
  let isLivePhoto: Bool
  let createdAt: Double
}

final class LivePhotoCaptureProcessor: NSObject, AVCapturePhotoCaptureDelegate {
  private let willCaptureLivePhotoHandler: (Bool) -> Void
  private let completionHandler: (Result<CapturedLivePhotoResult, Error>) -> Void

  private var photoData: Data?
  private var livePhotoCompanionMovieURL: URL?
  private var captureError: Error?
  private var isLivePhotoCapture: Bool = false

  init(
    willCaptureLivePhoto: @escaping (Bool) -> Void,
    completion: @escaping (Result<CapturedLivePhotoResult, Error>) -> Void
  ) {
    self.willCaptureLivePhotoHandler = willCaptureLivePhoto
    self.completionHandler = completion
    super.init()
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    willBeginCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings
  ) {
    if resolvedSettings.livePhotoMovieDimensions.width > 0 &&
       resolvedSettings.livePhotoMovieDimensions.height > 0 {
      isLivePhotoCapture = true
      DispatchQueue.main.async {
        self.willCaptureLivePhotoHandler(true)
      }
    }
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishProcessingPhoto photo: AVCapturePhoto,
    error: Error?
  ) {
    if let error = error {
      captureError = error
      return
    }
    photoData = photo.fileDataRepresentation()
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishRecordingLivePhotoMovieForEventualFileAt outputFileURL: URL,
    resolvedSettings: AVCaptureResolvedPhotoSettings
  ) {
    DispatchQueue.main.async {
      self.willCaptureLivePhotoHandler(false)
    }
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishProcessingLivePhotoToMovieFileAt outputFileURL: URL,
    duration: CMTime,
    photoDisplayTime: CMTime,
    resolvedSettings: AVCaptureResolvedPhotoSettings,
    error: Error?
  ) {
    if let error = error {
      captureError = error
      return
    }
    livePhotoCompanionMovieURL = outputFileURL
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
    error: Error?
  ) {
    if isLivePhotoCapture {
      DispatchQueue.main.async {
        self.willCaptureLivePhotoHandler(false)
      }
    }

    if let error = error ?? captureError {
      cleanupTempFiles()
      DispatchQueue.main.async {
        self.completionHandler(.failure(error))
      }
      return
    }

    guard let photoData = photoData else {
      cleanupTempFiles()
      let err = NSError(
        domain: "LivePhotoEngine",
        code: -1,
        userInfo: [NSLocalizedDescriptionKey: "No photo data captured."]
      )
      DispatchQueue.main.async {
        self.completionHandler(.failure(err))
      }
      return
    }

    // Write a preview file in temporary directory for immediate UI thumbnail display
    let cacheDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("LiveMomentCaptures", isDirectory: true)
    try? FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)

    let filename = UUID().uuidString
    let photoPreviewURL = cacheDir.appendingPathComponent("\(filename).jpg")
    try? photoData.write(to: photoPreviewURL)

    let movieURL = livePhotoCompanionMovieURL
    let capturedIsLive = isLivePhotoCapture && movieURL != nil

    saveToPhotoLibrary(
      photoData: photoData,
      movieURL: movieURL,
      photoPreviewURL: photoPreviewURL,
      isLivePhoto: capturedIsLive
    )
  }

  private func saveToPhotoLibrary(
    photoData: Data,
    movieURL: URL?,
    photoPreviewURL: URL,
    isLivePhoto: Bool
  ) {
    var createdLocalIdentifier: String?

    PHPhotoLibrary.shared().performChanges({
      let options = PHAssetResourceCreationOptions()
      let creationRequest = PHAssetCreationRequest.forAsset()
      creationRequest.addResource(with: .photo, data: photoData, options: options)

      if let movieURL = movieURL {
        let movieOptions = PHAssetResourceCreationOptions()
        movieOptions.shouldMoveFile = true
        creationRequest.addResource(with: .pairedVideo, fileURL: movieURL, options: movieOptions)
      }

      createdLocalIdentifier = creationRequest.placeholderForCreatedAsset?.localIdentifier
    }, completionHandler: { success, error in
      if let error = error {
        self.cleanupTempFiles()
        DispatchQueue.main.async {
          self.completionHandler(.failure(error))
        }
        return
      }

      guard success, let assetId = createdLocalIdentifier else {
        let err = NSError(
          domain: "LivePhotoEngine",
          code: -2,
          userInfo: [NSLocalizedDescriptionKey: "Failed to save Live Photo to Photos library."]
        )
        DispatchQueue.main.async {
          self.completionHandler(.failure(err))
        }
        return
      }

      let result = CapturedLivePhotoResult(
        assetId: assetId,
        photoUri: photoPreviewURL.absoluteString,
        videoUri: nil,
        isLivePhoto: isLivePhoto,
        createdAt: Date().timeIntervalSince1970 * 1000
      )
      DispatchQueue.main.async {
        self.completionHandler(.success(result))
      }
    })
  }

  private func cleanupTempFiles() {
    if let movieURL = livePhotoCompanionMovieURL {
      try? FileManager.default.removeItem(at: movieURL)
    }
  }
}
