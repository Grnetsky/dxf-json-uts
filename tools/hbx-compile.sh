#!/bin/sh
# Copies src/ into an HBuilderX uni-app x project (utils/dxf-json) and compiles
# it with the real UTS compiler.
#
# Usage: HBX_PROJECT=/path/to/uni-app-x-project tools/hbx-compile.sh [android|ios|web|all]
# The project must be imported in HBuilderX, and HBuilderX must be running.
set -e

ROOT=$(cd "$(dirname "$0")/.." && pwd)
CLI=${HBX_CLI:-/Applications/HBuilderX.app/Contents/MacOS/cli}
PROJECT=${HBX_PROJECT:?set HBX_PROJECT to the uni-app x project path}
TARGET=${1:-all}

rm -rf "$PROJECT/utils/dxf-json"
mkdir -p "$PROJECT/utils"
cp -R "$ROOT/src" "$PROJECT/utils/dxf-json"
# HBuilderX's "unchanged, skip compile" check misses changes in imported
# files: drop the cached standalone module so every run really compiles
rm -rf "$PROJECT"/unpackage/dist/dev/app-*/uni_modules/standalone-uts-index-* \
  "$PROJECT"/unpackage/cache/vapor/uts_standard_*/app-*/uts/unpackage/dist/dev/app-*/uni_modules/standalone-uts-index-*
# self-test page (register pages/dxf-test/dxf-test in the project's pages.json once)
mkdir -p "$PROJECT/pages/dxf-test"
cp "$ROOT/example/pages/dxf-test/dxf-test.uvue" "$ROOT/example/pages/dxf-test/golden.uts" "$PROJECT/pages/dxf-test/"
mkdir -p "$PROJECT/static/dxf-golden"
cp "$ROOT/example/static/dxf-golden/golden.json" "$PROJECT/static/dxf-golden/golden.json"

status=0
for platform in android ios; do
  if [ "$TARGET" != all ] && [ "$TARGET" != "$platform" ]; then continue; fi
  log="$ROOT/.verify/hbx-$platform.log"
  mkdir -p "$ROOT/.verify"
  "$CLI" compile "app-$platform" --project "$PROJECT" --file utils/dxf-json/index.uts >"$log" 2>&1 || true
  # the self-test's golden runner too (it imports the library)
  "$CLI" compile "app-$platform" --project "$PROJECT" --file pages/dxf-test/golden.uts >>"$log" 2>&1 || true
  # strip ANSI colors and zero-width characters
  perl -pi -e 's/\e\[[0-9;]*m//g; s/[\x{200b}-\x{200d}\x{2060}]//g' -CSD "$log"
  if grep -qE '没有安装Xcode|不支持uts插件编译' "$log"; then
    echo "app-$platform: NOT VERIFIED (toolchain missing, see $log)"
    grep -E '没有安装|不支持' "$log" | head -3
    status=2
  elif grep -qiE 'error|failed|编译失败|失败' "$log"; then
    echo "app-$platform: FAILED (see $log)"
    grep -E 'error|warning|^.* at ' "$log" | head -60
    status=1
  else
    echo "app-$platform: OK"
    tail -3 "$log"
  fi
done
if [ "$TARGET" = all ] || [ "$TARGET" = web ]; then
  log="$ROOT/.verify/hbx-web.log"
  "$CLI" publish web --project "$PROJECT" >"$log" 2>&1 || true
  perl -pi -e 's/\e\[[0-9;]*m//g; s/[\x{200b}-\x{200d}\x{2060}]//g' -CSD "$log"
  if grep -qiE 'error|失败' "$log"; then
    echo "web: FAILED (see $log)"
    grep -iE 'error|warn|at ' "$log" | head -60
    status=1
  else
    echo "web: OK"
    tail -3 "$log"
  fi
fi
exit $status
