require 'json'
manifest = JSON.parse(File.read(File.join(__dir__, 'vendor/manifest.json')))
Pod::Spec.new do |s|
  s.name = 'NyoraMobileEngine'
  s.version = '1.0.0'
  s.summary = 'Expo bridge for the canonical on-device Nyora engine'
  s.homepage = 'https://github.com/Hasan72341/Nyora'
  s.author = 'Nyora'
  s.license = { :type => 'Private' }
  s.platform = :ios, manifest.fetch('runtime').fetch('iosDeploymentTarget')
  s.source = { :git => 'https://github.com/Hasan72341/Nyora.git', :commit => manifest.fetch('provenance').fetch('compilerCommit') }
  s.static_framework = true
  s.swift_version = '5.9'
  s.dependency 'ExpoModulesCore'
  s.source_files = 'ios/**/*.swift'
  # CocoaPods lists the pod tree without descending through directory symlinks.
  # The two direct entries in ios/ follow the resolver's atomic vendor selection.
  s.vendored_frameworks = 'ios/NyoraEngine.xcframework'
  s.resource_bundles = { 'NyoraMobileEngineMetadata' => ['ios/manifest.json'] }
  s.frameworks = 'WebKit', 'UIKit'
end
