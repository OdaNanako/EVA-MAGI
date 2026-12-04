#!/usr/bin/env bash
# 收集 XcodeGen 的能力与错误上下文，定位 spec 解码失败的真正原因。
set -uo pipefail
cd "$(dirname "$0")/.."

echo "===== xcodegen --version ====="
xcodegen --version 2>&1 | head -3

echo "===== xcodegen --help ====="
xcodegen --help 2>&1 | head -40

echo "===== xcodegen generate --help ====="
xcodegen generate --help 2>&1 | head -25

echo "===== 子命令探测 ====="
for sub in spec dump init; do
  echo "--- xcodegen $sub --help ---"
  xcodegen "$sub" --help 2>&1 | head -12
done

echo "===== 极简 spec 逐级探测 ====="
probe() {
  local name="$1"; shift
  printf '%s\n' "$1" > /tmp/magi-probe.yml
  if xcodegen generate --spec /tmp/magi-probe.yml >/tmp/magi-probe.log 2>&1; then
    echo "✅ $name"
  else
    echo "❌ $name :: $(tail -1 /tmp/magi-probe.log)"
  fi
}

probe "P1-只有name" 'name: MAGI'
probe "P2-name+targets空" 'name: MAGI
targets: {}'
probe "P3-单个target无sources" 'name: MAGI
targets:
  MAGI:
    type: application
    platform: iOS'
probe "P4-target+sources" 'name: MAGI
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources'
probe "P5-加options" 'name: MAGI
options:
  bundleIdPrefix: com.magi
  deploymentTarget:
    iOS: "16.0"
  createIntermediateGroups: true
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources'
probe "P6-加顶层settings" 'name: MAGI
settings:
  PRODUCT_BUNDLE_IDENTIFIER: com.magi.decisionsystem
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources'
probe "P7-加info" 'name: MAGI
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources
    info:
      properties:
        CFBundleDisplayName: MAGI'
probe "P8-加resources-folder" 'name: MAGI
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources
    resources:
      - path: WebApp
        type: folder'
probe "P9-加resources-assets" 'name: MAGI
targets:
  MAGI:
    type: application
    platform: iOS
    sources:
      - path: Sources
    resources:
      - path: WebApp
        type: folder
      - path: Assets.xcassets'

echo "===== 官方示例 spec（从上游仓库拉取） ====="
for url in \
  "https://raw.githubusercontent.com/yonaskolb/XcodeGen/master/Example/project.yml" \
  "https://raw.githubusercontent.com/yonaskolb/XcodeGen/main/Example/project.yml" ; do
  echo "--- $url"
  if curl -fsSL --max-time 25 "$url" -o /tmp/magi-example.yml 2>/dev/null && [ -s /tmp/magi-example.yml ]; then
    echo "已下载 ($(wc -l </tmp/magi-example.yml) 行)，测试解析："
    if xcodegen generate --spec /tmp/magi-example.yml >/tmp/magi-example.log 2>&1; then
      echo "✅ 官方示例可用"
      head -25 /tmp/magi-example.yml
      break
    else
      echo "❌ 官方示例也失败 :: $(tail -1 /tmp/magi-example.log)"
    fi
  else
    echo "下载失败"
  fi
done
