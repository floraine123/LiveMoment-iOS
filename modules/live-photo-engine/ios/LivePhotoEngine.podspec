Pod::Spec.new do |s|
  s.name           = 'LivePhotoEngine'
  s.version        = '1.0.0'
  s.summary        = 'Native iOS Live Photo capture, playback, and cover frame editing'
  s.description    = 'AVFoundation + Photos + PhotosUI native Expo module for iPhone Pro Max Live Photos'
  s.author         = 'LiveMoment'
  s.homepage       = 'https://github.com/livemoment/live-photo-engine'
  s.platforms      = { :ios => '16.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'AVFoundation', 'Photos', 'PhotosUI', 'ImageIO', 'CoreMedia', 'UniformTypeIdentifiers'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
