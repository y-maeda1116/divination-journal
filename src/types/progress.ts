// リーグ開始直後の時間単位の進捗 (content/progress/<league>.json)。
// 日次の履歴 (HistorySnapshot) は 1 日 1 ファイルを上書きするため、
// 開始直後の推移はこちらに別途記録される。
export interface ProgressEntry {
  name: string
  level: number
  experience: number
}

export interface ProgressPoint {
  fetchedAt: string
  characters: ProgressEntry[]
}

export interface LeagueProgress {
  league: string
  points: ProgressPoint[]
}
