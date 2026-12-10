require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))
# Yttrium (WalletConnect Pay uniffi bindings) is resolved in one of two ways:
# - React Native >= 0.87: Swift Package Manager via `spm_dependency`, at yttrium_spm_version.
# - Older React Native: the YttriumWrapper pod, frozen at yttrium_pod_version
#   (the last version published to CocoaPods trunk).
# Set WC_YTTRIUM_USE_COCOAPODS=1 to force the pod.
yttrium_spm_version = "0.10.61"
yttrium_pod_version = "0.10.59"
yttrium_spm_min_rn = Gem::Version.new("0.87.0")

react_native_version = lambda do
  root = defined?(Pod::Config) ? Pod::Config.instance.installation_root.to_s : Dir.pwd
  pkg = `node -p "require.resolve('react-native/package.json', { paths: ['#{root}'] })" 2>/dev/null`.strip
  return nil if pkg.empty? || !File.exist?(pkg)
  Gem::Version.new(JSON.parse(File.read(pkg))["version"].split("-").first)
rescue StandardError
  nil
end.call

folly_compiler_flags = '-DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -Wno-comma -Wno-shorten-64-to-32'

Pod::Spec.new do |s|
  s.name         = "react-native-compat"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => "13.0", :visionos => "1.0" }
  s.source       = { :git => "https://github.com/walletconnect/walletconnect-monorepo.git", :tag => "#{s.version}" }

  s.source_files = "ios/**/*.{h,m,mm,swift}"
  s.swift_version = "5.0"

  # Yttrium - WalletConnect Pay uniffi bindings
  rn_version = react_native_version
  use_spm = respond_to?(:spm_dependency, true) &&
            ENV["WC_YTTRIUM_USE_COCOAPODS"] != "1" &&
            !rn_version.nil? && rn_version >= yttrium_spm_min_rn
  if use_spm
    spm_dependency(s,
      url: "https://github.com/reown-com/yttrium.git",
      requirement: { kind: "exactVersion", version: yttrium_spm_version },
      products: ["Yttrium"]
    )
    # RN 0.87/0.88 build static spm_dependency pods into the shared products dir
    # but rewrite the app's modulemap reference using the pod name instead of the
    # module name (fixed in RN 0.89). Keep a copy where the app looks for it.
    if rn_version < Gem::Version.new("0.89.0")
      s.script_phases = [{
        name: "[WC] Copy modulemap for Swift package build",
        execution_position: :after_compile,
        input_files: ["${PODS_CONFIGURATION_BUILD_DIR}/react_native_compat.modulemap"],
        output_files: ["${PODS_CONFIGURATION_BUILD_DIR}/react-native-compat/react_native_compat.modulemap"],
        script: <<~'SH'
          SRC="${PODS_CONFIGURATION_BUILD_DIR}/react_native_compat.modulemap"
          if [ -f "$SRC" ]; then
            mkdir -p "${PODS_CONFIGURATION_BUILD_DIR}/react-native-compat"
            cp "$SRC" "${PODS_CONFIGURATION_BUILD_DIR}/react-native-compat/react_native_compat.modulemap"
          fi
        SH
      }]
    end
  else
    s.dependency "YttriumWrapper", yttrium_pod_version
  end

  # Use install_modules_dependencies helper to install the dependencies if React Native version >=0.71.0.
  # See https://github.com/facebook/react-native/blob/febf6b7f33fdb4904669f99d795eba4c0f95d7bf/scripts/cocoapods/new_architecture.rb#L79.
  if respond_to?(:install_modules_dependencies, true)
    install_modules_dependencies(s)
  else
  s.dependency "React-Core"

  # Don't install the dependencies when we run `pod install` in the old architecture.
  if ENV['RCT_NEW_ARCH_ENABLED'] == '1' then
    s.compiler_flags = folly_compiler_flags + " -DRCT_NEW_ARCH_ENABLED=1"
    s.pod_target_xcconfig    = {
        "HEADER_SEARCH_PATHS" => "\"$(PODS_ROOT)/boost\"",
        "OTHER_CPLUSPLUSFLAGS" => "-DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1",
        "CLANG_CXX_LANGUAGE_STANDARD" => "c++17"
    }
    s.dependency "React-Codegen"
    s.dependency "RCT-Folly"
    s.dependency "RCTRequired"
    s.dependency "RCTTypeSafety"
    s.dependency "ReactCommon/turbomodule/core"
   end
  end
end
