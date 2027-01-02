#!/usr/bin/env bash
# 毎時実行 (fetch-data.yml の hourly=true) が取得を続行してよいかを判定する。
# content/history/*.json の fetchedAt (前回の取得時刻) を見て、直近の取得から
# MIN_INTERVAL_MINUTES 未満なら "skip=true" を、それ以外は "skip=false" を返す。
# 手動実行や毎日の schedule との二重取得を防ぐためのものなので、判定に迷ったら
# 続行 (skip=false) 寄りにする (履歴が無い・fetchedAt が読めない場合は続行)。
#
# 前回の取得時刻はキャラクターのファイルではなく日次の履歴から読む。--league で
# 絞った実行では該当リーグのキャラのファイルだけが書き換わるため (リーグ開始直後の
# キャラを作る前は 1 件も書き換わらない)、キャラクターのファイルでは前回の取得を
# 反映できないことがある。日次の履歴は --league に関係なく毎回書き換わる。
#
# 使い方: hourly-guard.sh <content ディレクトリ> [MIN_INTERVAL_MINUTES=50]
# 出力:   1 行目に "Last fetch: ... "、2 行目に "skip=true" または "skip=false"
set -euo pipefail

content_dir="${1:?usage: hourly-guard.sh <content directory> [MIN_INTERVAL_MINUTES]}"
min_interval_minutes="${2:-50}"

shopt -s nullglob
history_files=("$content_dir"/history/*.json)

if [ "${#history_files[@]}" -eq 0 ]; then
  echo "Last fetch: none (0 minutes ago)"
  echo "skip=false"
  exit 0
fi

# fetchedAt は "YYYY-MM-DDTHH:MM:SSZ" (UTC)。形式が違う値は無視する。
result=$(jq -s --argjson min "$min_interval_minutes" '
  map(.fetchedAt // empty | select(test("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$")))
  | max as $last
  | (if $last == null then 0 else ($last | fromdateiso8601) end) as $at
  | { last: $last, age: ((now | floor) - $at), skip: ($last != null and ((now | floor) - $at < $min * 60)) }
' -c "${history_files[@]}")

echo "Last fetch: $(jq -r '.last // "none"' <<< "$result") ($(( $(jq -r .age <<< "$result") / 60 )) minutes ago)"
jq -r '"skip=\(.skip)"' <<< "$result"
