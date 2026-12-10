package expo.modules.livephotoengine

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android placeholder module keeping cross-platform autolinking clean.
 * Motion Photos (CameraX + MediaMuxer) can be wired into these functions when targeting Android.
 */
class LivePhotoEngineModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LivePhotoEngine")

    AsyncFunction("getPermissionStatuses") {
      mapOf(
        "camera" to "undetermined",
        "microphone" to "undetermined",
        "photos" to "undetermined"
      )
    }

    AsyncFunction("requestPermissions") {
      mapOf(
        "camera" to "denied",
        "microphone" to "denied",
        "photos" to "denied"
      )
    }

    AsyncFunction("fetchLivePhotos") { _: Int, _: Boolean ->
      emptyList<Map<String, Any>>()
    }

    AsyncFunction("toggleFavorite") { _: String ->
      false
    }

    AsyncFunction("deleteAsset") { _: String ->
      false
    }

    AsyncFunction("extractFrames") { _: String, _: Int ->
      mapOf(
        "durationMs" to 0.0,
        "frames" to emptyList<Map<String, Any>>()
      )
    }

    AsyncFunction("updateCoverFrame") { _: String, _: Double ->
      throw UnsupportedOperationException("Live Photo cover frame editing is currently implemented for iOS.")
    }

    AsyncFunction("fetchVideos") { _: Int ->
      emptyList<Map<String, Any>>()
    }

    AsyncFunction("extractVideoFrames") { _: String, _: Double, _: Double, _: Int ->
      mapOf(
        "durationMs" to 0.0,
        "frames" to emptyList<Map<String, Any>>()
      )
    }

    AsyncFunction("convertVideoToLivePhoto") { _: String, _: Double, _: Double, _: Double ->
      throw UnsupportedOperationException("Video to Live Photo conversion is currently implemented for iOS.")
    }
  }
}
