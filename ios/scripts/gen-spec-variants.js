'use strict';

/**
 * 生成 XcodeGen spec 变体。
 * 不同 XcodeGen 版本对 spec 的解码存在差异，构建流程会依次尝试这些变体，
 * 取第一个能成功生成工程的组合。
 * 用法：python3 scripts/gen-spec-variants.py <输出目录>
 */
const fs = require('node:fs');
const path = require('node:path');

const outDir = process.argv[2] || '/tmp/specs';
const basePath = path.join(__dirname, '..', 'project.yml');
const base = fs.readFileSync(basePath, 'utf8');

const resourcesBlock = /    resources:\n(?:      - .*\n|        .*\n)+/;

const variants = {
  'v0-base': base,

  // 去掉 folder 类型的资源引用
  'v1-no-folder-type': base.replace(/\n\s*type: folder/g, ''),

  // 只保留 WebApp 资源，不带 type，也不动 Assets
  'v2-webapp-only': base.replace(resourcesBlock, '    resources:\n      - path: WebApp\n'),

  // 去掉整个资源段（WebApp 改由构建后拷贝）
  'v3-no-resources': base.replace(resourcesBlock, ''),

  // Assets.xcassets 放到 sources
  'v4-assets-in-sources': base
    .replace('    sources:\n      - path: Sources\n', '    sources:\n      - path: Sources\n      - path: Assets.xcassets\n')
    .replace('      - path: Assets.xcassets\n    settings:', '    settings:'),

  // 最小可用 spec：去掉 targets.settings.configs 与部分 info
  'v5-minimal': `name: MAGI
options:
  bundleIdPrefix: com.magi
  deploymentTarget:
    iOS: "16.0"
  createIntermediateGroups: true
settings:
  base:
    PRODUCT_BUNDLE_IDENTIFIER: com.magi.decisionsystem
    MARKETING_VERSION: "1.0.0"
    CURRENT_PROJECT_VERSION: 1
    IPHONEOS_DEPLOYMENT_TARGET: "16.0"
    SWIFT_VERSION: 5.0
    ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources
    resources:
      - path: WebApp
        type: folder
      - path: Assets.xcassets
    info:
      properties:
        CFBundleDisplayName: MAGI
        CFBundleIdentifier: com.magi.decisionsystem
        CFBundleVersion: "1"
        CFBundleShortVersionString: "1.0.0"
        LSRequiresIPhoneOS: true
        UIRequiredDeviceCapabilities:
          - arm64
        UISupportedInterfaceOrientations:
          - UIInterfaceOrientationPortrait
          - UIInterfaceOrientationLandscapeLeft
          - UIInterfaceOrientationLandscapeRight
        UILaunchScreen: {}
`,

  // 无 info 段：用 Xcode 13+ 的 INFOPLIST_KEY_* 自动生成 Info.plist
  'v7-infoplist-keys': base
    .replace(/    info:\n(?:      path: Info\.plist\n)?      properties:\n(?:        .*\n|          .*\n)+/, '')
    .replace('  ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon\n',
      '  ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon\n'
      + '  GENERATE_INFOPLIST_FILE: YES\n'
      + '  INFOPLIST_KEY_CFBundleDisplayName: MAGI\n'
      + '  INFOPLIST_KEY_LSRequiresIPhoneOS: YES\n'
      + '  INFOPLIST_KEY_UILaunchScreen_Generation: YES\n'
      + '  INFOPLIST_KEY_UIViewControllerBasedStatusBarAppearance: NO\n'
      + '  INFOPLIST_KEY_UISupportedInterfaceOrientations: "UIInterfaceOrientationPortrait UIInterfaceOrientationLandscapeLeft UIInterfaceOrientationLandscapeRight"\n'),

  // 顶层 settings 用 config 形式（configs: Debug/Release）
  'v6-config-settings': base.replace(
    /^settings:\n(?:  .*\n)+/m,
    'settings:\n  configs:\n    Debug:\n      PRODUCT_BUNDLE_IDENTIFIER: com.magi.decisionsystem\n    Release:\n      PRODUCT_BUNDLE_IDENTIFIER: com.magi.decisionsystem\n'
  ),
};

fs.mkdirSync(outDir, { recursive: true });
Object.keys(variants).forEach((name) => {
  const file = name.startsWith('v') && /^v\d/.test(name) ? `.spec-${name}.yml` : `${name}.yml`;
  fs.writeFileSync(path.join(outDir, file), variants[name], 'utf8');
});
console.log(`已生成 ${Object.keys(variants).length} 份 spec 变体 → ${outDir}`);
