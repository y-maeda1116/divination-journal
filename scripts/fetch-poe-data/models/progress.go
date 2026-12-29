package models

// ProgressEntry はリーグ開始直後の進捗点に含める 1 キャラ分のデータ。
// Experience は旧 character-window API が 0 を返すことがあり、その場合は 0 のまま入る。
type ProgressEntry struct {
	Name       string `json:"name"`
	Level      int    `json:"level"`
	Experience int64  `json:"experience"`
}

// ProgressPoint は 1 回の取得時点における、対象リーグのキャラのレベルと経験値。
type ProgressPoint struct {
	FetchedAt  string          `json:"fetchedAt"`
	Characters []ProgressEntry `json:"characters"`
}

// LeagueProgress は 1 リーグ分の進捗点の時系列 (progress/<league>.json)。
// 日次の履歴 (HistorySnapshot) は 1 日 1 ファイルを上書きするため、リーグ開始直後の
// 時間単位の推移はこちらに別途残す。
type LeagueProgress struct {
	League string          `json:"league"`
	Points []ProgressPoint `json:"points"`
}
