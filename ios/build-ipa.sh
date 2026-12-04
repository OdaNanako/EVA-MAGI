#!/usr/bin/env bash
# 在 macOS 上生成未签名 IPA。签名请用你自己的证书与工具完成。
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "缺少 XcodeGen，请先执行：brew install xcodegen" >&2
  exit 1
fi

xcodegen generate --spec project.yml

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

rm -rf build/ipa
mkdir -p build/ipa/Payload
cp -R "$APP" build/ipa/Payload/
cd build/ipa
zip -qry ../MAGI-unsigned.ipa Payload
echo "已生成未签名安装包：$(pwd)/../MAGI-unsigned.ipa"
