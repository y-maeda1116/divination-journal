import type { LeagueProgress } from '../types/progress'

export interface StartPoint {
  // 取得時刻 (epoch ms)
  time: number
  level: number
  experience: number
}

// buildStartSeries は進捗ファイルの群から指定キャラの時間単位の系列を時刻昇順で
// 取り出す。その時点にキャラがいなければ点を作らない。fetchedAt を解釈できない点は
// 無視する。配列の項目が欠けたファイルも空として扱う。
export function buildStartSeries(progress: LeagueProgress[], name: string): StartPoint[] {
  return progress
    .flatMap((league) => league?.points ?? [])
    .flatMap((point) => {
      const entry = (point?.characters ?? []).find((c) => c.name === name)
      const time = Date.parse(point.fetchedAt)
      if (!entry || !Number.isFinite(time)) {
        return []
      }
      return [{ time, level: entry.level, experience: entry.experience }]
    })
    .sort((a, b) => a.time - b.time)
}

// hasExperience は経験値の系列を描けるか (1 つでも 0 より大きい点があるか) を返す。
// 旧 character-window API は経験値として 0 を返すことがある。
export function hasExperience(points: StartPoint[]): boolean {
  return points.some((p) => p.experience > 0)
}

// formatExperience は経験値を M (百万) 単位で表示用に整える。
export function formatExperience(value: number): string {
  return `${(value / 1_000_000).toFixed(0)}M`
}
