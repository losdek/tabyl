#!/usr/bin/env bash
set -euo pipefail

mobile_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
web_dir="$mobile_dir/../web"
sdk_path=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
adb_path=${sdk_path:+$sdk_path/platform-tools/}adb
port=3210

if [[ -z ${ANDROID_SERIAL:-} ]]; then
  emulator=$("$adb_path" devices | awk '$1 ~ /^emulator-/ && $2 == "device" { print $1 }')
  if [[ -z $emulator || $emulator == *$'\n'* ]]; then
    echo "Start an Android emulator, or select a running emulator with ANDROID_SERIAL." >&2
    exit 1
  fi
  export ANDROID_SERIAL=$emulator
fi
if [[ $ANDROID_SERIAL != emulator-* ]]; then
  echo "The Android QA app uses the emulator's host address. Select an emulator with ANDROID_SERIAL." >&2
  exit 1
fi
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
  echo "Port $port is already in use." >&2
  exit 1
fi

qa_dir=$(mktemp -d "${TMPDIR:-/tmp}/tabyl-android-qa.XXXXXX")
backend_pid=
cleanup() {
  if [[ -n $backend_pid ]]; then
    kill "$backend_pid" 2>/dev/null || true
    wait "$backend_pid" 2>/dev/null || true
  fi
  rm -rf -- "$qa_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

export TABYL_DB_DIR="$qa_dir/db"
export TABYL_STORAGE_DIR="$qa_dir/photos"
export TABYL_ORIGIN="http://10.0.2.2:$port"
export FREEDOM_MERCHANT_ID=
export FREEDOM_SECRET=

(
  cd "$web_dir"
  npm run build
)
(
  cd "$web_dir"
  export TABYL_E2E=1
  export TABYL_ADMIN_PHONES=+996700999999
  exec ./node_modules/.bin/next start --hostname 127.0.0.1 --port "$port"
) >"$qa_dir/backend.log" 2>&1 &
backend_pid=$!

ready=false
for attempt in {1..90}; do
  if ! kill -0 "$backend_pid" 2>/dev/null; then
    break
  fi
  if curl -fsS --max-time 2 "http://127.0.0.1:$port/api/v1/meta" >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
if [[ $ready != true ]]; then
  cat "$qa_dir/backend.log" >&2
  echo "The local Android QA backend did not start." >&2
  exit 1
fi

cd "$mobile_dir"
if [[ ${1:-} == --startup ]]; then
  shift
  ./gradlew --no-scan :androidApp:assembleBenchmark "$@"
  package=kg.tabyl.benchmark
  activity="$package/kg.tabyl.app.MainActivity"
  "$adb_path" install -r androidApp/build/outputs/apk/benchmark/androidApp-benchmark.apk
  "$adb_path" shell am start -W -n "$activity" >/dev/null
  "$adb_path" shell am broadcast -a androidx.profileinstaller.action.INSTALL_PROFILE \
    -n "$package/androidx.profileinstaller.ProfileInstallReceiver"
  "$adb_path" shell cmd package compile -m speed-profile -f "$package"
  if ! "$adb_path" shell dumpsys package dexopt | awk -v package="$package" '
    $1 ~ /^\[/ { benchmark = ($1 == "[" package "]") }
    benchmark && /status=speed-profile/ { compiled = 1 }
    END { exit !compiled }
  '; then
    echo "Android did not apply speed-profile compilation to $package." >&2
    exit 1
  fi

  times=()
  for sample in {1..5}; do
    launch=$("$adb_path" shell am start -S -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$activity")
    time=$(awk '/LaunchState: COLD/ { cold = 1 } /TotalTime:/ { elapsed = $2 } END { if (cold && elapsed > 0) print elapsed }' <<< "$launch")
    if [[ ! $time =~ ^[0-9]+$ ]]; then
      printf 'Expected a cold launch\n%s\n' "$launch" >&2
      exit 1
    fi
    times+=("$time")
    printf 'Cold launch %d: %s ms\n' "$sample" "$time"
    sleep 2
  done
  median=$(printf '%s\n' "${times[@]}" | sort -n | sed -n '3p')
  printf 'Median time to first display: %s ms (target < 1000 ms)\n' "$median"
  (( median < 1000 ))
  exit
fi
./gradlew --no-scan :androidApp:connectedQaAndroidTest "$@"
