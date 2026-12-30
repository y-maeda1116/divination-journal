import { describe, expect, it } from 'vitest'
import type { LeagueProgress } from '../types/progress'
import { buildStartSeries, formatExperience, hasExperience } from './progress'
import type { StartPoint } from './progress'

function progress(
  league: string,
  points: { fetchedAt: string; characters: { name: string; level: number; experience: number }[] }[],
): LeagueProgress {
  return { league, points }
}

const covens = progress('Covens', [
  { fetchedAt: '2026-11-13T21:12:40Z', characters: [{ name: 'Roze', level: 8, experience: 321234567 }] },
  { fetchedAt: '2026-11-13T19:12:40Z', characters: [{ name: 'Roze', level: 1, experience: 0 }] },
  { fetchedAt: '2026-11-13T20:12:40Z', characters: [{ name: 'Roze', level: 4, experience: 0 }, { name: 'Other', level: 30, experience: 0 }] },
])

describe('buildStartSeries', () => {
  it('該当キャラの点を時刻昇順で返す', () => {
    expect(buildStartSeries([covens], 'Roze')).toEqual([
      { time: Date.parse('2026-11-13T19:12:40Z'), level: 1, experience: 0 },
      { time: Date.parse('2026-11-13T20:12:40Z'), level: 4, experience: 0 },
      { time: Date.parse('2026-11-13T21:12:40Z'), level: 8, experience: 321234567 },
    ])
  })

  it('複数のリーグにまたがっていても時刻で並べる', () => {
    const standard = progress('Standard', [
      { fetchedAt: '2026-11-10T19:12:40Z', characters: [{ name: 'Roze', level: 90, experience: 0 }] },
    ])

    const series = buildStartSeries([covens, standard], 'Roze')

    expect(series.map((p) => p.level)).toEqual([90, 1, 4, 8])
  })

  it('その時点にキャラがいなければ点を作らない', () => {
    expect(buildStartSeries([covens], 'Other').map((p) => p.level)).toEqual([30])
    expect(buildStartSeries([covens], 'Nobody')).toEqual([])
  })

  it('fetchedAt を解釈できない点は無視する', () => {
    const broken = progress('Covens', [
      { fetchedAt: 'soon', characters: [{ name: 'Roze', level: 99, experience: 0 }] },
      { fetchedAt: '2026-11-13T19:12:40Z', characters: [{ name: 'Roze', level: 1, experience: 0 }] },
    ])

    expect(buildStartSeries([broken], 'Roze').map((p) => p.level)).toEqual([1])
  })

  it('進捗ファイルが無ければ空配列', () => {
    expect(buildStartSeries([], 'Roze')).toEqual([])
  })

  it('points や characters が欠けたファイルは空として扱い、落ちない', () => {
    // 古い形式や壊れたファイルをそのまま読み込んでしまった場合を再現する
    const malformed = [{ league: 'Covens' }, { league: 'Covens', points: [{ fetchedAt: 'x' }] }] as unknown as LeagueProgress[]

    expect(buildStartSeries(malformed, 'Roze')).toEqual([])
  })
})

describe('hasExperience', () => {
  it('0 より大きい経験値が 1 つでもあれば true', () => {
    expect(hasExperience([{ time: 1, level: 1, experience: 0 }, { time: 2, level: 2, experience: 10 }])).toBe(true)
  })

  it('すべて 0 (または欠落・負) なら false', () => {
    expect(hasExperience([{ time: 1, level: 1, experience: 0 }])).toBe(false)
    expect(hasExperience([{ time: 1, level: 1, experience: 0 }, { time: 2, level: 2, experience: -1 }])).toBe(false)
    expect(hasExperience([{ time: 1, level: 1, experience: undefined } as unknown as StartPoint])).toBe(false)
    expect(hasExperience([])).toBe(false)
  })
})

describe('formatExperience', () => {
  it('経験値を M (百万) 単位で丸めて表示する', () => {
    expect(formatExperience(0)).toBe('0M')
    expect(formatExperience(1_500_000)).toBe('2M')
    expect(formatExperience(321_234_567)).toBe('321M')
  })
})
