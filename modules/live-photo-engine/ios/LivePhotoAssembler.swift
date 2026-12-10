import AVFoundation
import CoreMedia
import ImageIO
import Photos
import UIKit
import UniformTypeIdentifiers

struct ExtractedFrame {
  let timestampMs: Double
  let uri: String
}

struct ExtractedFramesResult {
  let frames: [ExtractedFrame]
  let durationMs: Double
}

final class LivePhotoAssembler {
  enum AssemblerError: LocalizedError {
    case assetNotFound
    case notALivePhoto
    case frameExtractionFailed
    case imageEncodingFailed
    case movieRemuxFailed(String)
    case saveFailed(String)

    var errorDescription: String? {
      switch self {
      case .assetNotFound: return "Photo asset was not found in the library."
      case .notALivePhoto: return "Selected asset does not contain a Live Photo paired video."
      case .frameExtractionFailed: return "Failed to extract frames from Live Photo video."
      case .imageEncodingFailed: return "Failed to encode the selected cover frame with Live Photo metadata."
      case .movieRemuxFailed(let msg): return "Failed to remux paired video: \(msg)"
      case .saveFailed(let msg): return "Failed to save updated Live Photo: \(msg)"
      }
    }
  }

  /// Exports the paired `.mov` resource of a PHAsset to a temporary URL.
  static func exportPairedVideo(for asset: PHAsset) async throws -> URL {
    let resources = PHAssetResource.assetResources(for: asset)
    guard let videoResource = resources.first(where: {
      $0.type == .pairedVideo || $0.type == .fullSizePairedVideo
    }) else {
      throw AssemblerError.notALivePhoto
    }

    let tempDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("LiveMomentVideos", isDirectory: true)
    try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

    let outputURL = tempDir.appendingPathComponent("\(UUID().uuidString).mov")
    if FileManager.default.fileExists(atPath: outputURL.path) {
      try FileManager.default.removeItem(at: outputURL)
    }

    let options = PHAssetResourceRequestOptions()
    options.isNetworkAccessAllowed = true

    return try await withCheckedThrowingContinuation { continuation in
      PHAssetResourceManager.default().writeData(for: videoResource, toFile: outputURL, options: options) { error in
        if let error = error {
          continuation.resume(throwing: error)
        } else {
          continuation.resume(returning: outputURL)
        }
      }
    }
  }

  /// Extracts evenly-spaced filmstrip thumbnail frames from a Live Photo's paired video.
  static func extractFrames(assetId: String, frameCount: Int) async throws -> ExtractedFramesResult {
    let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
    guard let asset = fetchResult.firstObject else {
      throw AssemblerError.assetNotFound
    }

    let videoURL = try await exportPairedVideo(for: asset)
    defer { try? FileManager.default.removeItem(at: videoURL) }

    let avAsset = AVURLAsset(url: videoURL)
    let duration = try await avAsset.load(.duration)
    let durationSeconds = CMTimeGetSeconds(duration)
    guard durationSeconds.isFinite && durationSeconds > 0 else {
      throw AssemblerError.frameExtractionFailed
    }

    let safeCount = max(2, min(frameCount, 24))
    let generator = AVAssetImageGenerator(asset: avAsset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 240, height: 240)
    generator.requestedTimeToleranceBefore = CMTime(seconds: 0.05, preferredTimescale: 600)
    generator.requestedTimeToleranceAfter = CMTime(seconds: 0.05, preferredTimescale: 600)

    let cacheDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("LiveMomentFrames/\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)

    var extracted: [ExtractedFrame] = []
    for index in 0..<safeCount {
      let progress = Double(index) / Double(safeCount - 1)
      let seconds = min(max(0.0, progress * durationSeconds), max(0.0, durationSeconds - 0.02))
      let time = CMTime(seconds: seconds, preferredTimescale: 600)

      do {
        let (cgImage, actualTime) = try await generator.image(at: time)
        let uiImage = UIImage(cgImage: cgImage)
        if let jpegData = uiImage.jpegData(compressionQuality: 0.72) {
          let frameURL = cacheDir.appendingPathComponent("frame_\(index).jpg")
          try jpegData.write(to: frameURL)
          extracted.append(
            ExtractedFrame(
              timestampMs: CMTimeGetSeconds(actualTime) * 1000.0,
              uri: frameURL.absoluteString
            )
          )
        }
      } catch {
        continue
      }
    }

    if extracted.isEmpty {
      throw AssemblerError.frameExtractionFailed
    }

    return ExtractedFramesResult(frames: extracted, durationMs: durationSeconds * 1000.0)
  }

  /// Creates a new native Live Photo in Photos using the frame at `timestampMs` as the new cover photo.
  static func updateCoverFrame(assetId: String, timestampMs: Double) async throws -> String {
    let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
    guard let asset = fetchResult.firstObject else {
      throw AssemblerError.assetNotFound
    }

    let sourceVideoURL = try await exportPairedVideo(for: asset)
    defer { try? FileManager.default.removeItem(at: sourceVideoURL) }

    let avAsset = AVURLAsset(url: sourceVideoURL)
    let duration = try await avAsset.load(.duration)
    let durationSeconds = CMTimeGetSeconds(duration)
    let clampedSeconds = min(max(0.0, timestampMs / 1000.0), max(0.0, durationSeconds - 0.02))
    let targetTime = CMTime(seconds: clampedSeconds, preferredTimescale: 600)

    // 1. Extract full-resolution cover frame
    let generator = AVAssetImageGenerator(asset: avAsset)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero

    let (coverCGImage, _) = try await generator.image(at: targetTime)
    let assetIdentifier = UUID().uuidString

    let workDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("LiveMomentAssemble/\(assetIdentifier)", isDirectory: true)
    try FileManager.default.createDirectory(at: workDir, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: workDir) }

    // 2. Write still image with Apple Live Photo MakerNote pairing key ("17")
    let stillURL = workDir.appendingPathComponent("cover.jpg")
    try writeStillImage(cgImage: coverCGImage, to: stillURL, assetIdentifier: assetIdentifier)

    // 3. Remux paired video with matching content identifier + still-image-time metadata
    let pairedMovieURL = workDir.appendingPathComponent("paired.mov")
    try await remuxPairedVideo(
      sourceURL: sourceVideoURL,
      outputURL: pairedMovieURL,
      assetIdentifier: assetIdentifier,
      stillImageTime: targetTime
    )

    // 4. Save paired still + video into Photos library as a genuine Live Photo
    return try await saveLivePhotoToLibrary(stillURL: stillURL, movieURL: pairedMovieURL)
  }

  private static func writeStillImage(
    cgImage: CGImage,
    to destinationURL: URL,
    assetIdentifier: String
  ) throws {
    guard let destination = CGImageDestinationCreateWithURL(
      destinationURL as CFURL,
      UTType.jpeg.identifier as CFString,
      1,
      nil
    ) else {
      throw AssemblerError.imageEncodingFailed
    }

    let properties: [CFString: Any] = [
      kCGImageDestinationLossyCompressionQuality: 0.94,
      kCGImagePropertyMakerAppleDictionary: [
        "17": assetIdentifier
      ]
    ]

    CGImageDestinationAddImage(destination, cgImage, properties as CFDictionary)
    guard CGImageDestinationFinalize(destination) else {
      throw AssemblerError.imageEncodingFailed
    }
  }

  private static func remuxPairedVideo(
    sourceURL: URL,
    outputURL: URL,
    assetIdentifier: String,
    stillImageTime: CMTime
  ) async throws {
    let asset = AVURLAsset(url: sourceURL)
    let reader = try AVAssetReader(asset: asset)
    let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mov)

    // Add QuickTime content identifier metadata linking this video to the cover photo
    let contentIdItem = AVMutableMetadataItem()
    contentIdItem.key = "com.apple.quicktime.content.identifier" as (NSCopying & NSObjectProtocol)
    contentIdItem.keySpace = .quickTimeMetadata
    contentIdItem.value = assetIdentifier as (NSCopying & NSObjectProtocol)
    contentIdItem.dataType = kCMMetadataBaseDataType_UTF8 as String
    writer.metadata = [contentIdItem]

    let videoTracks = try await asset.loadTracks(withMediaType: .video)
    guard let videoTrack = videoTracks.first else {
      throw AssemblerError.movieRemuxFailed("No video track found.")
    }

    let naturalSize = try await videoTrack.load(.naturalSize)
    let preferredTransform = try await videoTrack.load(.preferredTransform)

    let videoReaderOutput = AVAssetReaderTrackOutput(
      track: videoTrack,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    )
    videoReaderOutput.alwaysCopiesSampleData = false
    guard reader.canAdd(videoReaderOutput) else {
      throw AssemblerError.movieRemuxFailed("Cannot add video reader output.")
    }
    reader.add(videoReaderOutput)

    let videoWriterInput = AVAssetWriterInput(
      mediaType: .video,
      outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.hevc,
        AVVideoWidthKey: abs(naturalSize.width),
        AVVideoHeightKey: abs(naturalSize.height)
      ]
    )
    videoWriterInput.expectsMediaDataInRealTime = false
    videoWriterInput.transform = preferredTransform
    guard writer.canAdd(videoWriterInput) else {
      throw AssemblerError.movieRemuxFailed("Cannot add video writer input.")
    }
    writer.add(videoWriterInput)

    // Audio track (optional)
    var audioReaderOutput: AVAssetReaderTrackOutput?
    var audioWriterInput: AVAssetWriterInput?
    let audioTracks = try await asset.loadTracks(withMediaType: .audio)
    if let audioTrack = audioTracks.first {
      let aOutput = AVAssetReaderTrackOutput(track: audioTrack, outputSettings: nil)
      aOutput.alwaysCopiesSampleData = false
      let aInput = AVAssetWriterInput(mediaType: .audio, outputSettings: nil)
      aInput.expectsMediaDataInRealTime = false
      if reader.canAdd(aOutput) && writer.canAdd(aInput) {
        reader.add(aOutput)
        writer.add(aInput)
        audioReaderOutput = aOutput
        audioWriterInput = aInput
      }
    }

    // Timed metadata track for `com.apple.quicktime.still-image-time`
    let metadataSpec: [String: Any] = [
      kCMMetadataFormatDescriptionMetadataSpecificationKey_Identifier as String: "mdta/com.apple.quicktime.still-image-time",
      kCMMetadataFormatDescriptionMetadataSpecificationKey_DataType as String: kCMMetadataBaseDataType_SInt8 as String
    ]
    var metadataFormatDesc: CMFormatDescription?
    CMMetadataFormatDescriptionCreateWithMetadataSpecifications(
      allocator: kCFAllocatorDefault,
      metadataType: kCMMetadataFormatType_Boxed,
      metadataSpecifications: [metadataSpec] as CFArray,
      formatDescriptionOut: &metadataFormatDesc
    )

    let metadataInput = AVAssetWriterInput(
      mediaType: .metadata,
      outputSettings: nil,
      sourceFormatHint: metadataFormatDesc
    )
    let metadataAdaptor = AVAssetWriterInputMetadataAdaptor(assetWriterInput: metadataInput)
    if writer.canAdd(metadataInput) {
      writer.add(metadataInput)
    }

    guard writer.startWriting(), reader.startReading() else {
      throw AssemblerError.movieRemuxFailed(writer.error?.localizedDescription ?? reader.error?.localizedDescription ?? "Unknown start error")
    }
    writer.startSession(atSourceTime: .zero)

    // Write the still-image-time marker at the user's chosen cover frame timestamp
    let stillItem = AVMutableMetadataItem()
    stillItem.key = "com.apple.quicktime.still-image-time" as (NSCopying & NSObjectProtocol)
    stillItem.keySpace = .quickTimeMetadata
    stillItem.value = 0 as (NSCopying & NSObjectProtocol)
    stillItem.dataType = kCMMetadataBaseDataType_SInt8 as String

    let markerRange = CMTimeRange(
      start: stillImageTime,
      duration: CMTime(value: 1, timescale: 30)
    )
    metadataAdaptor.append(AVTimedMetadataGroup(items: [stillItem], timeRange: markerRange))
    metadataInput.markAsFinished()

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      let queue = DispatchQueue(label: "com.livemoment.remux")
      let group = DispatchGroup()

      group.enter()
      videoWriterInput.requestMediaDataWhenReady(on: queue) {
        while videoWriterInput.isReadyForMoreMediaData {
          if let sample = videoReaderOutput.copyNextSampleBuffer() {
            videoWriterInput.append(sample)
          } else {
            videoWriterInput.markAsFinished()
            group.leave()
            break
          }
        }
      }

      if let aOutput = audioReaderOutput, let aInput = audioWriterInput {
        group.enter()
        aInput.requestMediaDataWhenReady(on: queue) {
          while aInput.isReadyForMoreMediaData {
            if let sample = aOutput.copyNextSampleBuffer() {
              aInput.append(sample)
            } else {
              aInput.markAsFinished()
              group.leave()
              break
            }
          }
        }
      }

      group.notify(queue: queue) {
        writer.finishWriting {
          if writer.status == .completed {
            continuation.resume()
          } else {
            let msg = writer.error?.localizedDescription ?? "Writer finished with status \(writer.status.rawValue)"
            continuation.resume(throwing: AssemblerError.movieRemuxFailed(msg))
          }
        }
      }
    }
  }

  /// Loads an AVAsset for a video PHAsset (supports local and iCloud videos).
  static func loadAVAsset(for asset: PHAsset) async throws -> AVAsset {
    let options = PHVideoRequestOptions()
    options.version = .current
    options.deliveryMode = .highQualityFormat
    options.isNetworkAccessAllowed = true

    return try await withCheckedThrowingContinuation { continuation in
      PHImageManager.default().requestAVAsset(forVideo: asset, options: options) { avAsset, _, info in
        if let avAsset = avAsset {
          continuation.resume(returning: avAsset)
        } else {
          let err = (info?[PHImageErrorKey] as? Error)
            ?? AssemblerError.movieRemuxFailed("Unable to load video asset from Photos library.")
          continuation.resume(throwing: err)
        }
      }
    }
  }

  /// Extracts evenly-spaced frames inside `[startMs, startMs + clipDurationMs]` from a video PHAsset.
  static func extractVideoFrames(
    videoAssetId: String,
    startMs: Double,
    clipDurationMs: Double,
    frameCount: Int
  ) async throws -> ExtractedFramesResult {
    let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [videoAssetId], options: nil)
    guard let asset = fetchResult.firstObject else {
      throw AssemblerError.assetNotFound
    }

    let avAsset = try await loadAVAsset(for: asset)
    let totalDuration = try await avAsset.load(.duration)
    let totalSeconds = CMTimeGetSeconds(totalDuration)
    guard totalSeconds.isFinite && totalSeconds > 0 else {
      throw AssemblerError.frameExtractionFailed
    }

    let startSec = min(max(0.0, startMs / 1000.0), max(0.0, totalSeconds - 0.2))
    let windowSec = min(max(0.5, clipDurationMs / 1000.0), totalSeconds - startSec)
    let safeCount = max(2, min(frameCount, 16))

    let generator = AVAssetImageGenerator(asset: avAsset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 320, height: 320)
    generator.requestedTimeToleranceBefore = CMTime(seconds: 0.08, preferredTimescale: 600)
    generator.requestedTimeToleranceAfter = CMTime(seconds: 0.08, preferredTimescale: 600)

    let cacheDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("LiveMomentVideoFrames/\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)

    var extracted: [ExtractedFrame] = []
    for index in 0..<safeCount {
      let progress = Double(index) / Double(safeCount - 1)
      let seconds = min(startSec + progress * windowSec, max(0.0, totalSeconds - 0.02))
      let time = CMTime(seconds: seconds, preferredTimescale: 600)

      do {
        let (cgImage, actualTime) = try await generator.image(at: time)
        let uiImage = UIImage(cgImage: cgImage)
        if let jpegData = uiImage.jpegData(compressionQuality: 0.75) {
          let frameURL = cacheDir.appendingPathComponent("vframe_\(index).jpg")
          try jpegData.write(to: frameURL)
          extracted.append(
            ExtractedFrame(
              timestampMs: CMTimeGetSeconds(actualTime) * 1000.0,
              uri: frameURL.absoluteString
            )
          )
        }
      } catch {
        continue
      }
    }

    if extracted.isEmpty {
      throw AssemblerError.frameExtractionFailed
    }

    return ExtractedFramesResult(frames: extracted, durationMs: totalSeconds * 1000.0)
  }

  /// Converts a user-selected clip of a video PHAsset into a native Live Photo saved to Photos.
  static func convertVideoToLivePhoto(
    videoAssetId: String,
    startMs: Double,
    clipDurationMs: Double,
    coverTimestampMs: Double
  ) async throws -> String {
    let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [videoAssetId], options: nil)
    guard let asset = fetchResult.firstObject else {
      throw AssemblerError.assetNotFound
    }

    let avAsset = try await loadAVAsset(for: asset)
    let totalDuration = try await avAsset.load(.duration)
    let totalSeconds = CMTimeGetSeconds(totalDuration)
    guard totalSeconds.isFinite && totalSeconds > 0 else {
      throw AssemblerError.movieRemuxFailed("Invalid video duration.")
    }

    let startSec = min(max(0.0, startMs / 1000.0), max(0.0, totalSeconds - 0.2))
    let clippedSec = min(max(0.5, clipDurationMs / 1000.0), min(6.0, totalSeconds - startSec))
    let endSec = startSec + clippedSec
    let coverSec = min(max(startSec, coverTimestampMs / 1000.0), max(startSec, endSec - 0.02))

    let clipStart = CMTime(seconds: startSec, preferredTimescale: 600)
    let clipDuration = CMTime(seconds: clippedSec, preferredTimescale: 600)
    let coverTime = CMTime(seconds: coverSec, preferredTimescale: 600)

    // 1. Extract full-resolution cover still image at coverTime
    let generator = AVAssetImageGenerator(asset: avAsset)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero

    let (coverCGImage, _) = try await generator.image(at: coverTime)
    let assetIdentifier = UUID().uuidString

    let workDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("LiveMomentVideoConvert/\(assetIdentifier)", isDirectory: true)
    try FileManager.default.createDirectory(at: workDir, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: workDir) }

    // 2. Write still image with Apple Live Photo MakerNote pairing key ("17")
    let stillURL = workDir.appendingPathComponent("cover.jpg")
    try writeStillImage(cgImage: coverCGImage, to: stillURL, assetIdentifier: assetIdentifier)

    // 3. Export trimmed video clip with QuickTime Live Photo metadata + AAC audio
    let pairedMovieURL = workDir.appendingPathComponent("paired.mov")
    try await exportTrimmedLiveMovie(
      avAsset: avAsset,
      outputURL: pairedMovieURL,
      assetIdentifier: assetIdentifier,
      timeRange: CMTimeRange(start: clipStart, duration: clipDuration),
      stillImageTime: coverTime
    )

    // 4. Save paired still + video into Photos library as a genuine Live Photo
    return try await saveLivePhotoToLibrary(stillURL: stillURL, movieURL: pairedMovieURL)
  }

  private static func exportTrimmedLiveMovie(
    avAsset: AVAsset,
    outputURL: URL,
    assetIdentifier: String,
    timeRange: CMTimeRange,
    stillImageTime: CMTime
  ) async throws {
    let reader = try AVAssetReader(asset: avAsset)
    reader.timeRange = timeRange

    let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mov)

    // QuickTime content identifier metadata linking video to cover photo
    let contentIdItem = AVMutableMetadataItem()
    contentIdItem.key = "com.apple.quicktime.content.identifier" as (NSCopying & NSObjectProtocol)
    contentIdItem.keySpace = .quickTimeMetadata
    contentIdItem.value = assetIdentifier as (NSCopying & NSObjectProtocol)
    contentIdItem.dataType = kCMMetadataBaseDataType_UTF8 as String
    writer.metadata = [contentIdItem]

    let videoTracks = try await avAsset.loadTracks(withMediaType: .video)
    guard let videoTrack = videoTracks.first else {
      throw AssemblerError.movieRemuxFailed("No video track found.")
    }

    let naturalSize = try await videoTrack.load(.naturalSize)
    let preferredTransform = try await videoTrack.load(.preferredTransform)

    // Cap dimensions smoothly at 1920px on the long edge so 4K videos convert fast and stay Live-Photo friendly
    let rawW = max(1.0, abs(naturalSize.width))
    let rawH = max(1.0, abs(naturalSize.height))
    let maxSide: CGFloat = 1920.0
    let scale = min(1.0, maxSide / max(rawW, rawH))
    let outW = max(2, Int((rawW * scale).rounded()) / 2 * 2)
    let outH = max(2, Int((rawH * scale).rounded()) / 2 * 2)

    let videoReaderOutput = AVAssetReaderTrackOutput(
      track: videoTrack,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    )
    videoReaderOutput.alwaysCopiesSampleData = false
    guard reader.canAdd(videoReaderOutput) else {
      throw AssemblerError.movieRemuxFailed("Cannot add video reader output.")
    }
    reader.add(videoReaderOutput)

    let videoWriterInput = AVAssetWriterInput(
      mediaType: .video,
      outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.hevc,
        AVVideoWidthKey: outW,
        AVVideoHeightKey: outH
      ]
    )
    videoWriterInput.expectsMediaDataInRealTime = false
    videoWriterInput.transform = preferredTransform
    guard writer.canAdd(videoWriterInput) else {
      throw AssemblerError.movieRemuxFailed("Cannot add video writer input.")
    }
    writer.add(videoWriterInput)

    // Audio track (re-encode via LPCM -> AAC so any MP4/MOV/screen recording works reliably)
    var audioReaderOutput: AVAssetReaderTrackOutput?
    var audioWriterInput: AVAssetWriterInput?
    let audioTracks = try await avAsset.loadTracks(withMediaType: .audio)
    if let audioTrack = audioTracks.first {
      let aOutput = AVAssetReaderTrackOutput(
        track: audioTrack,
        outputSettings: [
          AVFormatIDKey: kAudioFormatLinearPCM,
          AVLinearPCMBitDepthKey: 16,
          AVLinearPCMIsBigEndianKey: false,
          AVLinearPCMIsFloatKey: false,
          AVLinearPCMIsNonInterleaved: false
        ]
      )
      aOutput.alwaysCopiesSampleData = false
      let aInput = AVAssetWriterInput(
        mediaType: .audio,
        outputSettings: [
          AVFormatIDKey: kAudioFormatMPEG4AAC,
          AVNumberOfChannelsKey: 2,
          AVSampleRateKey: 44100,
          AVEncoderBitRateKey: 128000
        ]
      )
      aInput.expectsMediaDataInRealTime = false
      if reader.canAdd(aOutput) && writer.canAdd(aInput) {
        reader.add(aOutput)
        writer.add(aInput)
        audioReaderOutput = aOutput
        audioWriterInput = aInput
      }
    }

    // Timed metadata track for `com.apple.quicktime.still-image-time`
    let metadataSpec: [String: Any] = [
      kCMMetadataFormatDescriptionMetadataSpecificationKey_Identifier as String: "mdta/com.apple.quicktime.still-image-time",
      kCMMetadataFormatDescriptionMetadataSpecificationKey_DataType as String: kCMMetadataBaseDataType_SInt8 as String
    ]
    var metadataFormatDesc: CMFormatDescription?
    CMMetadataFormatDescriptionCreateWithMetadataSpecifications(
      allocator: kCFAllocatorDefault,
      metadataType: kCMMetadataFormatType_Boxed,
      metadataSpecifications: [metadataSpec] as CFArray,
      formatDescriptionOut: &metadataFormatDesc
    )

    let metadataInput = AVAssetWriterInput(
      mediaType: .metadata,
      outputSettings: nil,
      sourceFormatHint: metadataFormatDesc
    )
    let metadataAdaptor = AVAssetWriterInputMetadataAdaptor(assetWriterInput: metadataInput)
    if writer.canAdd(metadataInput) {
      writer.add(metadataInput)
    }

    guard writer.startWriting(), reader.startReading() else {
      throw AssemblerError.movieRemuxFailed(
        writer.error?.localizedDescription ?? reader.error?.localizedDescription ?? "Failed to start export."
      )
    }
    writer.startSession(atSourceTime: timeRange.start)

    // Write still-image-time marker in the source timeline
    let stillItem = AVMutableMetadataItem()
    stillItem.key = "com.apple.quicktime.still-image-time" as (NSCopying & NSObjectProtocol)
    stillItem.keySpace = .quickTimeMetadata
    stillItem.value = 0 as (NSCopying & NSObjectProtocol)
    stillItem.dataType = kCMMetadataBaseDataType_SInt8 as String

    let markerRange = CMTimeRange(
      start: stillImageTime,
      duration: CMTime(value: 1, timescale: 30)
    )
    metadataAdaptor.append(AVTimedMetadataGroup(items: [stillItem], timeRange: markerRange))
    metadataInput.markAsFinished()

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      let queue = DispatchQueue(label: "com.livemoment.videoconvert")
      let group = DispatchGroup()

      group.enter()
      videoWriterInput.requestMediaDataWhenReady(on: queue) {
        while videoWriterInput.isReadyForMoreMediaData {
          if let sample = videoReaderOutput.copyNextSampleBuffer() {
            videoWriterInput.append(sample)
          } else {
            videoWriterInput.markAsFinished()
            group.leave()
            break
          }
        }
      }

      if let aOutput = audioReaderOutput, let aInput = audioWriterInput {
        group.enter()
        aInput.requestMediaDataWhenReady(on: queue) {
          while aInput.isReadyForMoreMediaData {
            if let sample = aOutput.copyNextSampleBuffer() {
              aInput.append(sample)
            } else {
              aInput.markAsFinished()
              group.leave()
              break
            }
          }
        }
      }

      group.notify(queue: queue) {
        writer.finishWriting {
          if writer.status == .completed {
            continuation.resume()
          } else {
            let msg = writer.error?.localizedDescription ?? "Writer finished with status \(writer.status.rawValue)"
            continuation.resume(throwing: AssemblerError.movieRemuxFailed(msg))
          }
        }
      }
    }
  }

  private static func saveLivePhotoToLibrary(stillURL: URL, movieURL: URL) async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      var placeholderId: String?
      PHPhotoLibrary.shared().performChanges({
        let request = PHAssetCreationRequest.forAsset()
        request.addResource(with: .photo, fileURL: stillURL, options: nil)
        request.addResource(with: .pairedVideo, fileURL: movieURL, options: nil)
        placeholderId = request.placeholderForCreatedAsset?.localIdentifier
      }, completionHandler: { success, error in
        if let error = error {
          continuation.resume(throwing: AssemblerError.saveFailed(error.localizedDescription))
        } else if success, let id = placeholderId {
          continuation.resume(returning: id)
        } else {
          continuation.resume(throwing: AssemblerError.saveFailed("Unknown Photos save failure"))
        }
      })
    }
  }
}
