import AVFoundation
import ExpoModulesCore
import UIKit

final class LiveCameraView: ExpoView {
  let onCameraReady = EventDispatcher()
  let onLivePhotoCapturing = EventDispatcher()
  let onPhotoCaptured = EventDispatcher()
  let onFocusPoint = EventDispatcher()
  let onError = EventDispatcher()

  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "com.livemoment.camera.session")
  private let photoOutput = AVCapturePhotoOutput()
  private var videoDeviceInput: AVCaptureDeviceInput?
  private var audioDeviceInput: AVCaptureDeviceInput?
  private var previewLayer: AVCaptureVideoPreviewLayer!

  // Active capture processors retained until capture completes
  private var inProgressProcessors: [Int64: LivePhotoCaptureProcessor] = [:]

  // Configurable state
  private var currentFacing: String = "back"
  private var currentZoom: Double = 1.0
  private var currentFlashMode: String = "off"
  private var currentLivePhotoEnabled: Bool = true
  private var currentIsActive: Bool = true
  private var isConfigured: Bool = false

  // Maps logical 1.0x zoom to hardware zoom factor on virtual triple/dual-wide cameras
  private var wideAngleHardwareFactor: CGFloat = 1.0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .black

    previewLayer = AVCaptureVideoPreviewLayer(session: session)
    previewLayer.videoGravity = .resizeAspectFill
    layer.addSublayer(previewLayer)

    let tapGesture = UITapGestureRecognizer(target: self, action: #selector(handleTapToFocus(_:)))
    addGestureRecognizer(tapGesture)

    sessionQueue.async { [weak self] in
      self?.configureSessionIfNeeded()
      self?.startSessionIfActive()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    previewLayer.frame = bounds
  }

  deinit {
    sessionQueue.async { [session] in
      if session.isRunning {
        session.stopRunning()
      }
    }
  }

  // MARK: - Prop Setters

  func setFacing(_ facing: String) {
    guard facing != currentFacing else { return }
    currentFacing = facing
    sessionQueue.async { [weak self] in
      self?.switchCameraDevice()
    }
  }

  func setZoom(_ zoom: Double) {
    currentZoom = zoom
    sessionQueue.async { [weak self] in
      self?.applyZoom(zoom)
    }
  }

  func setFlashMode(_ flashMode: String) {
    currentFlashMode = flashMode
  }

  func setLivePhotoEnabled(_ enabled: Bool) {
    currentLivePhotoEnabled = enabled
  }

  func setIsActive(_ active: Bool) {
    currentIsActive = active
    sessionQueue.async { [weak self] in
      guard let self = self else { return }
      if active {
        self.configureSessionIfNeeded()
        if !self.session.isRunning {
          self.session.startRunning()
        }
      } else {
        if self.session.isRunning {
          self.session.stopRunning()
        }
      }
    }
  }

  // MARK: - Session Configuration

  private func bestCameraDevice(for position: AVCaptureDevice.Position) -> AVCaptureDevice? {
    if position == .back {
      let deviceTypes: [AVCaptureDevice.DeviceType] = [
        .builtInTripleCamera,
        .builtInDualWideCamera,
        .builtInDualCamera,
        .builtInWideAngleCamera
      ]
      let discovery = AVCaptureDevice.DiscoverySession(
        deviceTypes: deviceTypes,
        mediaType: .video,
        position: .back
      )
      return discovery.devices.first
    } else {
      return AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front)
    }
  }

  private func updateWideAngleFactor(for device: AVCaptureDevice) {
    if device.position == .back,
       (device.deviceType == .builtInTripleCamera || device.deviceType == .builtInDualWideCamera),
       let firstSwitchOver = device.virtualDeviceSwitchOverVideoZoomFactors.first {
      wideAngleHardwareFactor = CGFloat(truncating: firstSwitchOver)
    } else {
      wideAngleHardwareFactor = 1.0
    }
  }

  private func configureSessionIfNeeded() {
    guard !isConfigured else { return }
    guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else { return }

    session.beginConfiguration()
    session.sessionPreset = .photo

    let position: AVCaptureDevice.Position = currentFacing == "front" ? .front : .back
    guard let videoDevice = bestCameraDevice(for: position) else {
      session.commitConfiguration()
      DispatchQueue.main.async {
        self.onError(["message": "No camera device available."])
      }
      return
    }

    do {
      let videoInput = try AVCaptureDeviceInput(device: videoDevice)
      if session.canAddInput(videoInput) {
        session.addInput(videoInput)
        videoDeviceInput = videoInput
        updateWideAngleFactor(for: videoDevice)
      }
    } catch {
      session.commitConfiguration()
      DispatchQueue.main.async {
        self.onError(["message": "Failed to create video input: \(error.localizedDescription)"])
      }
      return
    }

    // Add microphone input for Live Photo ambient sound if authorized
    if AVCaptureDevice.authorizationStatus(for: .audio) == .authorized,
       let audioDevice = AVCaptureDevice.default(for: .audio) {
      if let audioInput = try? AVCaptureDeviceInput(device: audioDevice),
         session.canAddInput(audioInput) {
        session.addInput(audioInput)
        audioDeviceInput = audioInput
      }
    }

    if session.canAddOutput(photoOutput) {
      session.addOutput(photoOutput)
      photoOutput.isLivePhotoCaptureEnabled = photoOutput.isLivePhotoCaptureSupported
      photoOutput.maxPhotoQualityPrioritization = .quality
    }

    session.commitConfiguration()
    isConfigured = true

    applyZoom(currentZoom)

    let supportsLive = photoOutput.isLivePhotoCaptureSupported
    let hasUltraWide = videoDevice.deviceType == .builtInTripleCamera ||
      videoDevice.deviceType == .builtInDualWideCamera
    let hasTelephoto = videoDevice.deviceType == .builtInTripleCamera

    DispatchQueue.main.async {
      self.onCameraReady([
        "isLivePhotoSupported": supportsLive,
        "hasUltraWide": hasUltraWide,
        "hasTelephoto": hasTelephoto
      ])
    }
  }

  private func startSessionIfActive() {
    guard isConfigured && currentIsActive && !session.isRunning else { return }
    session.startRunning()
  }

  private func switchCameraDevice() {
    guard isConfigured else { return }
    let targetPosition: AVCaptureDevice.Position = currentFacing == "front" ? .front : .back
    guard let newDevice = bestCameraDevice(for: targetPosition) else { return }

    do {
      let newInput = try AVCaptureDeviceInput(device: newDevice)
      session.beginConfiguration()
      if let existing = videoDeviceInput {
        session.removeInput(existing)
      }
      if session.canAddInput(newInput) {
        session.addInput(newInput)
        videoDeviceInput = newInput
        updateWideAngleFactor(for: newDevice)
      } else if let existing = videoDeviceInput {
        session.addInput(existing)
      }
      photoOutput.isLivePhotoCaptureEnabled = photoOutput.isLivePhotoCaptureSupported
      session.commitConfiguration()

      currentZoom = 1.0
      applyZoom(1.0)
    } catch {
      DispatchQueue.main.async {
        self.onError(["message": "Failed to switch camera: \(error.localizedDescription)"])
      }
    }
  }

  private func applyZoom(_ logicalZoom: Double) {
    guard let device = videoDeviceInput?.device else { return }
    let hardwareFactor = CGFloat(logicalZoom) * wideAngleHardwareFactor
    let clamped = min(
      max(hardwareFactor, device.minAvailableVideoZoomFactor),
      min(device.maxAvailableVideoZoomFactor, 15.0)
    )
    do {
      try device.lockForConfiguration()
      device.ramp(toVideoZoomFactor: clamped, withRate: 12.0)
      device.unlockForConfiguration()
    } catch {
      // Ignore transient lock failures
    }
  }

  // MARK: - Tap to Focus

  @objc private func handleTapToFocus(_ gesture: UITapGestureRecognizer) {
    let pointInView = gesture.location(in: self)
    let devicePoint = previewLayer.captureDevicePointConverted(fromLayerPoint: pointInView)

    DispatchQueue.main.async {
      self.onFocusPoint([
        "x": pointInView.x,
        "y": pointInView.y
      ])
    }

    sessionQueue.async { [weak self] in
      guard let device = self?.videoDeviceInput?.device else { return }
      do {
        try device.lockForConfiguration()
        if device.isFocusPointOfInterestSupported && device.isFocusModeSupported(.autoFocus) {
          device.focusPointOfInterest = devicePoint
          device.focusMode = .autoFocus
        }
        if device.isExposurePointOfInterestSupported && device.isExposureModeSupported(.autoExpose) {
          device.exposurePointOfInterest = devicePoint
          device.exposureMode = .autoExpose
        }
        device.isSubjectAreaChangeMonitoringEnabled = true
        device.unlockForConfiguration()
      } catch {
        // Ignore focus lock error
      }
    }
  }

  // MARK: - Capture Live Photo

  func capturePhoto(completion: @escaping (Result<CapturedLivePhotoResult, Error>) -> Void) {
    sessionQueue.async { [weak self] in
      guard let self = self else { return }
      guard self.isConfigured, self.session.isRunning else {
        let err = NSError(
          domain: "LivePhotoEngine",
          code: -10,
          userInfo: [NSLocalizedDescriptionKey: "Camera session is not running."]
        )
        DispatchQueue.main.async { completion(.failure(err)) }
        return
      }

      let photoSettings: AVCapturePhotoSettings
      if self.photoOutput.availablePhotoCodecTypes.contains(.hevc) {
        photoSettings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.hevc])
      } else {
        photoSettings = AVCapturePhotoSettings()
      }

      // Flash configuration
      if self.videoDeviceInput?.device.isFlashAvailable == true {
        switch self.currentFlashMode {
        case "on": photoSettings.flashMode = .on
        case "auto": photoSettings.flashMode = .auto
        default: photoSettings.flashMode = .off
        }
      }

      photoSettings.photoQualityPrioritization = .quality

      // Enable Live Photo movie capture when toggled on and supported
      if self.currentLivePhotoEnabled && self.photoOutput.isLivePhotoCaptureEnabled {
        let liveMovieURL = FileManager.default.temporaryDirectory
          .appendingPathComponent("\(UUID().uuidString).mov")
        photoSettings.livePhotoMovieFileURL = liveMovieURL
      }

      let uniqueID = photoSettings.uniqueID
      let processor = LivePhotoCaptureProcessor(
        willCaptureLivePhoto: { [weak self] isCapturing in
          self?.onLivePhotoCapturing(["isCapturing": isCapturing])
        },
        completion: { [weak self] result in
          self?.sessionQueue.async {
            self?.inProgressProcessors.removeValue(forKey: uniqueID)
          }
          switch result {
          case .success(let captured):
            self?.onPhotoCaptured([
              "assetId": captured.assetId,
              "photoUri": captured.photoUri,
              "isLivePhoto": captured.isLivePhoto,
              "createdAt": captured.createdAt
            ])
            completion(.success(captured))
          case .failure(let error):
            self?.onError(["message": error.localizedDescription])
            completion(.failure(error))
          }
        }
      )

      self.inProgressProcessors[uniqueID] = processor
      self.photoOutput.capturePhoto(with: photoSettings, delegate: processor)
    }
  }
}
