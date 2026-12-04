#!/usr/bin/env ruby
# frozen_string_literal: true

require 'fileutils'
require 'xcodeproj'

IOS_DIR = File.expand_path('..', __dir__)
PROJ_PATH = File.join(IOS_DIR, 'Eldermere.xcodeproj')

FileUtils.rm_rf(PROJ_PATH)
project = Xcodeproj::Project.new(PROJ_PATH)

project.root_object.attributes['LastUpgradeCheck'] = '1620'

project.build_configurations.each do |config|
  config.build_settings['ALWAYS_SEARCH_USER_PATHS'] = 'NO'
  config.build_settings['CLANG_ENABLE_MODULES'] = 'YES'
  config.build_settings['ENABLE_STRICT_OBJC_MSGSEND'] = 'YES'
  config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  config.build_settings['SWIFT_VERSION'] = '5.0'
  config.build_settings['ENABLE_USER_SCRIPT_SANDBOXING'] = 'NO'
  config.build_settings['TARGETED_DEVICE_FAMILY'] = '1,2'
end

app_target = project.new_target(:application, 'Eldermere', :ios, '16.0')
test_target = project.new_target(:unit_test_bundle, 'EldermereTests', :ios, '16.0')
test_target.add_dependency(app_target)

app_target.build_configurations.each do |config|
  config.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.taylorlehman.chronicles.eldermere'
  config.build_settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  config.build_settings['INFOPLIST_FILE'] = 'Eldermere/Info.plist'
  config.build_settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  config.build_settings['ASSETCATALOG_COMPILER_APPICON_NAME'] = 'AppIcon'
  config.build_settings['CODE_SIGN_STYLE'] = 'Automatic'
  config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  config.build_settings['SWIFT_VERSION'] = '5.0'
  config.build_settings['TARGETED_DEVICE_FAMILY'] = '1,2'
  config.build_settings['MARKETING_VERSION'] = '1.0.0'
  config.build_settings['CURRENT_PROJECT_VERSION'] = '1'
  config.build_settings['SUPPORTS_MACCATALYST'] = 'NO'
  config.build_settings['SUPPORTS_MAC_DESIGNED_FOR_IPHONE_IPAD'] = 'NO'
  config.build_settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks']
end

test_target.build_configurations.each do |config|
  config.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.taylorlehman.chronicles.eldermere.tests'
  config.build_settings['PRODUCT_NAME'] = '$(TARGET_NAME)'
  config.build_settings['GENERATE_INFOPLIST_FILE'] = 'YES'
  config.build_settings['CODE_SIGN_STYLE'] = 'Automatic'
  config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '16.0'
  config.build_settings['SWIFT_VERSION'] = '5.0'
  config.build_settings['TARGETED_DEVICE_FAMILY'] = '1,2'
  config.build_settings['TEST_HOST'] = '$(BUILT_PRODUCTS_DIR)/Eldermere.app/$(BUNDLE_EXECUTABLE_FOLDER_PATH)/Eldermere'
  config.build_settings['BUNDLE_LOADER'] = '$(TEST_HOST)'
  config.build_settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@loader_path/Frameworks']
end

main_group = project.main_group
app_group = main_group.new_group('Eldermere', 'Eldermere')
support_group = app_group.new_group('Support', 'Support')
ui_group = app_group.new_group('UI', 'UI')
web_group = app_group.new_group('Web', 'Web')
resources_group = app_group.new_group('Resources', 'Resources')
shared_media_group = main_group.new_group('SharedMedia')
tests_group = main_group.new_group('EldermereTests', 'EldermereTests')

# Swift sources for Eldermere app target
app_source_files = [
  [app_group, 'AppDelegate.swift'],
  [app_group, 'SceneDelegate.swift'],
  [app_group, 'EldermereViewController.swift'],
  [support_group, 'WebBridgeSupport.swift'],
  [support_group, 'SizzleIntroSupport.swift'],
  [support_group, 'AssetPathResolver.swift'],
  [support_group, 'HapticEngine.swift'],
  [support_group, 'EldermereAudioEngine.swift'],
  [support_group, 'EldermereSfxSynth.swift'],
  [ui_group, 'EldermereColors.swift'],
  [ui_group, 'LoadingOverlayView.swift'],
  [ui_group, 'SizzleOverlayView.swift'],
  [ui_group, 'StateClearedOverlayView.swift'],
  [web_group, 'EldermereAssetSchemeHandler.swift'],
]

app_source_files.each do |group, filename|
  file_ref = group.new_file(filename)
  app_target.add_file_references([file_ref])
end

# Info.plist (not compiled or copied into resources directly)
app_group.new_file('Info.plist')

# Resources for Eldermere app target
assets_ref = resources_group.new_file('Assets.xcassets')
launch_ref = resources_group.new_file('LaunchScreen.storyboard')

www_ref = resources_group.new_reference('www')
www_ref.last_known_file_type = 'folder'

sizzle_portrait_ref = shared_media_group.new_reference('../android/app/src/main/res/raw/eldermere_sizzle.mp4', :project)
sizzle_landscape_ref = shared_media_group.new_reference('../android/app/src/main/res/raw/eldermere_sizzle_land.mp4', :project)

app_target.add_resources([
  assets_ref,
  launch_ref,
  www_ref,
  sizzle_portrait_ref,
  sizzle_landscape_ref,
])

# Test sources for EldermereTests target
test_source_files = %w[
  WebBridgeSupportTests.swift
  SizzleIntroSupportTests.swift
  AssetPathResolverTests.swift
  EldermereAudioEngineTests.swift
]

test_source_files.each do |filename|
  file_ref = tests_group.new_file(filename)
  test_target.add_file_references([file_ref])
end

project.save

scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app_target)
scheme.add_test_target(test_target)
scheme.set_launch_target(app_target)
scheme.save_as(PROJ_PATH, 'Eldermere', true)

puts "[generate_xcodeproj] Generated #{PROJ_PATH}"
