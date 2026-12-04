#!/usr/bin/env bash
# 依次尝试多份 XcodeGen spec 变体，取第一个能成功生成工程的组合，
# 并把该组合写回 project.yml 供后续构建复用。
# 退出码 0 = 成功（工程已生成），1 = 全部失败。
set -uo pipefail
cd "$(dirname "$0")/.."

SPECS_DIR="${1:-$(pwd)}"
OLD_XG="/tmp/magi-xcodegen-old/bin/xcodegen"

node scripts/gen-spec-variants.js "$SPECS_DIR" || exit 1

try_all() {
  local bin="$1"
  local label="$2"
  for f in "$SPECS_DIR"/*.yml "$SPECS_DIR"/.spec-*.yml; do
    if "$bin" generate --spec "$f" >/tmp/magi-xg.log 2>&1; then
      echo "✅ 可用 [$label]: $(basename "$f")"
      cp "$f" project.yml
      # 变体与工程同在 ios/ 目录，XcodeGen 直接在此生成 MAGI.xcodeproj
      rm -f .spec-*.yml
      echo "工程位置: $(pwd)/MAGI.xcodeproj"
      echo "--- 工程内资源引用 ---"
      grep -o -E '(WebApp|Assets\.xcassets|AppIcon)[^"]*' MAGI.xcodeproj/project.pbxproj 2>/dev/null | sort -u | head -8 || true
      echo "--- 资源阶段条目数 ---"
      grep -c "PBXResourcesBuildPhase" MAGI.xcodeproj/project.pbxproj 2>/dev/null || echo 0
      return 0
    fi
    echo "❌ 失败 [$label]: $(basename "$f") :: $(tail -1 /tmp/magi-xg.log)"
  done
  return 1
}

echo "=== XcodeGen $(xcodegen --version 2>/dev/null || echo unknown) ==="
if try_all "$(command -v xcodegen)" "current"; then
  echo "已采用当前版本的可用 spec"
  exit 0
fi

echo "=== 尝试 XcodeGen 2.44.1 ==="
if [ ! -x "$OLD_XG" ]; then
  curl -sSL -o /tmp/magi-xg.zip https://github.com/yonaskolb/XcodeGen/releases/download/2.44.1/xcodegen.zip || true
  unzip -q -o /tmp/magi-xg.zip -d /tmp/magi-xcodegen-old 2>/dev/null || true
fi
if [ -x "$OLD_XG" ] && try_all "$OLD_XG" "2.44.1"; then
  echo "已采用 XcodeGen 2.44.1 的可用 spec"
  exit 0
fi

echo "::error::所有 spec 变体与 XcodeGen 版本组合均失败"
exit 1
