#!/usr/bin/env bash
# 在 macOS 上构建 iOS IPA。
#
# 用法：
#   ./build-ipa.sh
#       → 生成未签名 IPA：ios/build/MAGI-unsigned.ipa
#         可用 AltStore / Sideloadly / 爱思助手 等工具侧载安装
#
#   ./build-ipa.sh "Apple Development: Zhang San (ABCDE12345)"
#       → 生成已签名 IPA：ios/build/MAGI-signed.ipa
#
#   ./build-ipa.sh "Apple Development: Zhang San (ABCDE12345)" "com.magi.decisionsystem"
#       → 同时把 Bundle ID 改成指定的（须与你的描述文件一致）
#
# 前置条件：brew install xcodegen
# 签名所需：ios/build/embedded.mobileprovision（你的描述文件，文件名固定）
set -euo pipefail
cd "$(dirname "$0")"

IDENTITY="${1:-}"
BUNDLE_ID="${2:-}"
DEFAULT_BUNDLE_ID="com.magi.decisionsystem"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "缺少 XcodeGen，请先执行：brew install xcodegen" >&2
  exit 1
fi

echo "==> 生成 Xcode 工程"
xcodegen generate --spec project.yml

echo "==> 编译 App（不签名）"
xcodebuild \
  -project MAGI.xcodeproj \
  -scheme MAGI \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  -derivedDataPath build/derived \
  build

APP="build/derived/Build/Products/Release-iphoneos/MAGI.app"
if [ ! -d "$APP" ]; then
  echo "构建失败：找不到 $APP" >&2
  exit 1
fi

echo "==> 准备 Payload"
rm -rf build/ipa
mkdir -p build/ipa/Payload
cp -R "$APP" build/ipa/Payload/

if [ -n "$IDENTITY" ]; then
  echo "==> 使用签名身份：$IDENTITY"
  if [ -n "$BUNDLE_ID" ] && [ "$BUNDLE_ID" != "$DEFAULT_BUNDLE_ID" ]; then
    /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $BUNDLE_ID" "$APP/Info.plist"
    echo "    Bundle ID 已改为 $BUNDLE_ID"
  fi
  if [ -f "build/embedded.mobileprovision" ]; then
    cp "build/embedded.mobileprovision" "$APP/embedded.mobileprovision"
    echo "    已嵌入描述文件"
  else
    echo "    警告：未找到 ios/build/embedded.mobileprovision，"
    echo "         未嵌入描述文件的 App 通常无法安装到真机。"
  fi
  codesign --force --sign "$IDENTITY" --timestamp=none "$APP"
  if codesign --verify --deep --strict "$APP"; then
    echo "    签名校验通过"
  else
    echo "    签名校验未通过：请确认证书与描述文件匹配且未过期" >&2
  fi
  (cd build/ipa && zip -qry ../MAGI-signed.ipa Payload)
  echo ""
  echo "已生成已签名安装包：$(pwd)/build/MAGI-signed.ipa"
  echo "安装方式：AirDrop 到 iPhone 后用「企业签名/开发者」方式打开；"
  echo "        或用 Apple Configurator / AltStore / Sideloadly 安装。"
else
  (cd build/ipa && zip -qry ../MAGI-unsigned.ipa Payload)
  echo ""
  echo "已生成未签名安装包：$(pwd)/build/MAGI-unsigned.ipa"
  echo "安装方式：先用你的证书签名（同上带签名身份参数重跑），"
  echo "        或用 Sideloadly / AltStore 导入后由其自动签名。"
fi
