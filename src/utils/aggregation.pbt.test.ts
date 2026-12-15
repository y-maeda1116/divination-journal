// プロパティベーステスト。別途の検証で確かめた性質を、実装そのものに対して
// ランダム入力で確かめる(リーグ集計・レベル bin・履歴とプレイ量)。
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { buildLeagueViews } from './leagues'
import { levelHistogram } from './stats'
import { buildDailyActivity } from './activity'
import { buildLevelSeries } from './history'
import type { Character } from '../types/character'
import type { League } from '../types/league'
import type { HistorySnapshot } from '../types/history'

const NUM_RUNS = 300

function character(league: string, level: number, name = 'c'): Character {
  return {
    name,
    league,
    class: 'Necromancer',
    ascendancy: '',
    level,
    experience: 0,
    fetchedAt: '2026-08-17T00:00:00Z',
  }
}

function league(id: string, startAt: string | null): League {
  return { id, realm: 'pc', url: '', startAt, endAt: null, characters: [] }
}

// ---- リーグ集計 ----------------------------------------------------------

// 少ない種類から選んで重複(同じリーグに複数キャラ)を必ず起こす。
// 常設(Standard/Hardcore)・空文字・大小違い・localeCompare で順序が紛らわしい名前を混ぜる。
const leagueIdArb = fc.constantFrom('Standard', 'Hardcore', '', 'Settlers', 'settlers', 'Äpfel', 'Apfel', 'a', 'B', '10', '9')

// leagues JSON の id は一意(同じ id が複数あると後勝ちで入力順に依るため、生成しない)
const leaguesArb = fc.uniqueArray(
  fc.record({
    id: leagueIdArb,
    startAt: fc.constantFrom<string | null>(null, '2026-01-01T00:00:00Z'),
  }),
  { maxLength: 8, selector: (x) => x.id },
).map((xs) => xs.map((x) => league(x.id, x.startAt)))

const charactersArb = fc
  .array(fc.record({ league: leagueIdArb, level: fc.integer({ min: 1, max: 100 }) }), { maxLength: 40 })
  .map((xs) => xs.map((x, i) => character(x.league, x.level, `n${i}`)))

describe('buildLeagueViews (PBT)', () => {
  it('リーグごとのキャラ数を足すと全キャラ数になる(空リスト含む)', () => {
    fc.assert(
      fc.property(leaguesArb, charactersArb, (leagues, chars) => {
        const views = buildLeagueViews(leagues, chars)
        expect(views.reduce((s, v) => s + v.characterCount, 0)).toBe(chars.length)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('id は重複せず、leagues と characters に出る id の和集合と一致し、件数は素朴な数え上げと一致する', () => {
    fc.assert(
      fc.property(leaguesArb, charactersArb, (leagues, chars) => {
        const views = buildLeagueViews(leagues, chars)
        const ids = views.map((v) => v.id)
        expect(new Set(ids).size).toBe(ids.length)
        expect(new Set(ids)).toEqual(new Set([...leagues.map((l) => l.id), ...chars.map((c) => c.league)]))
        for (const v of views) {
          expect(v.characterCount).toBe(chars.filter((c) => c.league === v.id).length)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('並び順: 常設が先、キャラ数降順、同数は id 昇順。入力順に依らない', () => {
    fc.assert(
      fc.property(leaguesArb, charactersArb, (leagues, chars) => {
        const views = buildLeagueViews(leagues, chars)
        for (let i = 1; i < views.length; i++) {
          const a = views[i - 1]
          const b = views[i]
          const cmp =
            Number(b.isPermanent) - Number(a.isPermanent) ||
            b.characterCount - a.characterCount ||
            a.id.localeCompare(b.id)
          expect(cmp).toBeLessThanOrEqual(0)
        }
        const rev = buildLeagueViews([...leagues].reverse(), [...chars].reverse())
        expect(rev.map((v) => [v.id, v.characterCount, v.isPermanent])).toEqual(
          views.map((v) => [v.id, v.characterCount, v.isPermanent]),
        )
      }),
      { numRuns: NUM_RUNS },
    )
  })
})

// ---- レベル bin ----------------------------------------------------------

// 境界(9/10, 99/100, 0, 負, 100 超)を多めに混ぜる。
const levelArb = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(-5, -1, 0, 1, 9, 10, 11, 19, 20, 89, 90, 99, 100, 101, 110, 1000) },
  { weight: 2, arbitrary: fc.integer({ min: 1, max: 100 }) },
  { weight: 1, arbitrary: fc.integer({ min: -1000, max: 1000 }) },
)

// 素朴なモデル: 100 以上は最後(10)、それ以外は floor(level/10) を 0 以上に切り上げ
function modelBin(level: number): number {
  if (level >= 100) return 10
  return Math.max(0, Math.floor(level / 10))
}

describe('levelHistogram (PBT)', () => {
  it('bin は常に 11 個、合計は全キャラ数', () => {
    fc.assert(
      fc.property(fc.array(levelArb, { maxLength: 50 }), (levels) => {
        const bins = levelHistogram(levels.map((l, i) => character('Standard', l, `n${i}`)))
        expect(bins).toHaveLength(11)
        expect(bins.reduce((s, b) => s + b.count, 0)).toBe(levels.length)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('1 キャラは必ずモデルどおりの 1 つの bin に入る(0〜10 の範囲内)', () => {
    fc.assert(
      fc.property(levelArb, (level) => {
        const bins = levelHistogram([character('Standard', level)])
        const idx = bins.findIndex((b) => b.count === 1)
        expect(idx).toBeGreaterThanOrEqual(0)
        expect(idx).toBeLessThanOrEqual(10)
        expect(idx).toBe(modelBin(level))
        expect(bins.filter((b) => b.count !== 0)).toHaveLength(1)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('各 bin の件数は素朴な数え上げと一致する', () => {
    fc.assert(
      fc.property(fc.array(levelArb, { maxLength: 50 }), (levels) => {
        const bins = levelHistogram(levels.map((l, i) => character('Standard', l, `n${i}`)))
        bins.forEach((b, i) => {
          expect(b.count).toBe(levels.filter((l) => modelBin(l) === i).length)
        })
      }),
      { numRuns: NUM_RUNS },
    )
  })
})

// ---- 履歴・日ごとのプレイ量 ------------------------------------------------

// 日付は暦(UTC の日数から作る)で生成する。月末・年末・うるう日・年またぎを含む基準日を混ぜる。
// 実装は日付を文字列として比べるだけで Date を使わない。タイムゾーンに依らないことを
// TZ を変えた実行でも確かめる。
const baseDayArb = fc.oneof(
  fc.constantFrom(
    Date.UTC(2026, 0, 31), // 月末
    Date.UTC(2026, 11, 31), // 年末
    Date.UTC(2028, 1, 28), // うるう日の前
    Date.UTC(2026, 2, 28), // 夏時間の切り替え付近
    Date.UTC(2026, 9, 24), // 夏時間の終わり付近
  ),
  fc.integer({ min: Date.UTC(2025, 0, 1), max: Date.UTC(2030, 0, 1) }).map((t) => t - (t % 86400000)),
)

function ymd(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
}

// 暦の上で k 日後(UTC 暦で足す)
function addDays(baseMs: number, k: number): string {
  const d = new Date(baseMs)
  d.setUTCDate(d.getUTCDate() + k)
  return ymd(d.getTime())
}

// 隣り合う日の間隔(1 が多く、取得漏れで 2〜3 が混ざる)
const gapsArb = (n: number) => fc.array(fc.oneof({ weight: 3, arbitrary: fc.constant(1) }, fc.integer({ min: 1, max: 3 })), { minLength: n, maxLength: n })

const NAMES = ['a', 'b', 'c', 'd']

interface Timeline {
  dates: string[]
  // names ごとの日別レベル(undefined = その日はいない)
  levels: Map<string, (number | undefined)[]>
}

function snapshotsOf(t: Timeline): HistorySnapshot[] {
  return t.dates.map((date, i) => ({
    date,
    fetchedAt: `${date}T00:00:00Z`,
    characters: [...t.levels.entries()].flatMap(([name, ls]) =>
      ls[i] === undefined ? [] : [{ name, league: 'Standard', level: ls[i] as number }],
    ),
  }))
}

const timelineArb = (opts: { monotone: boolean; alwaysPresent: boolean }): fc.Arbitrary<Timeline> =>
  fc
    .tuple(baseDayArb, fc.integer({ min: 2, max: 12 }))
    .chain(([base, n]) =>
      fc.tuple(
        gapsArb(n - 1),
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 100 }),
            fc.array(fc.integer({ min: 0, max: 8 }), { minLength: n, maxLength: n }),
            fc.array(fc.boolean(), { minLength: n, maxLength: n }),
            fc.array(fc.integer({ min: 1, max: 100 }), { minLength: n, maxLength: n }),
          ),
          { minLength: 1, maxLength: NAMES.length },
        ),
      ).map(([gaps, chars]) => {
        const dates = [addDays(base, 0)]
        let off = 0
        for (const g of gaps) {
          off += g
          dates.push(addDays(base, off))
        }
        const levels = new Map<string, (number | undefined)[]>()
        chars.forEach(([start, incs, present, free], ci) => {
          let cur = start
          const ls = incs.map((inc, i) => {
            if (opts.monotone) {
              cur += inc
              cur = Math.min(cur, 100)
            } else {
              cur = free[i] // 下がる日もある
            }
            return opts.alwaysPresent || present[i] ? cur : undefined
          })
          levels.set(NAMES[ci], ls)
        })
        return { dates, levels }
      }),
    )

// 素朴なモデル(1 日ずつ前の日と比べる)
function modelActivity(snaps: HistorySnapshot[]) {
  const sorted = [...snaps].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return sorted.map((s, i) => {
    if (i === 0) return { date: s.date, gain: 0, playedCharacters: 0 }
    let gain = 0
    let played = 0
    for (const c of s.characters) {
      const p = sorted[i - 1].characters.find((x) => x.name === c.name)
      const d = c.level - (p ? p.level : 0)
      if (d > 0) {
        gain += d
        played += 1
      }
    }
    return { date: s.date, gain, playedCharacters: played }
  })
}

function shuffled<T>(xs: T[], seed: number): T[] {
  const a = [...xs]
  let s = seed || 1
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    const j = s % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

describe('buildDailyActivity (PBT)', () => {
  it('素朴なモデルと一致する(下がる日・途中から現れるキャラ・取得漏れを含む)', () => {
    fc.assert(
      fc.property(timelineArb({ monotone: false, alwaysPresent: false }), fc.integer(), (t, seed) => {
        const snaps = snapshotsOf(t)
        expect(buildDailyActivity(shuffled(snaps, seed))).toEqual(modelActivity(snaps))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('日付は昇順・各日 1 件で、1 日目は 0、上昇量・人数は 0 以上', () => {
    fc.assert(
      fc.property(timelineArb({ monotone: false, alwaysPresent: false }), fc.integer(), (t, seed) => {
        const out = buildDailyActivity(shuffled(snapshotsOf(t), seed))
        expect(out.map((o) => o.date)).toEqual([...t.dates].sort())
        expect(out[0]).toMatchObject({ gain: 0, playedCharacters: 0 })
        for (const o of out) {
          expect(o.gain).toBeGreaterThanOrEqual(0)
          expect(o.playedCharacters).toBeGreaterThanOrEqual(0)
          expect(o.playedCharacters === 0).toBe(o.gain === 0)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('レベルが下がらず全日いるキャラの上昇量の合計は 最後 − 最初 に等しい', () => {
    fc.assert(
      fc.property(timelineArb({ monotone: true, alwaysPresent: true }), (t) => {
        const total = buildDailyActivity(snapshotsOf(t)).reduce((s, o) => s + o.gain, 0)
        let expected = 0
        for (const ls of t.levels.values()) expected += (ls[ls.length - 1] as number) - (ls[0] as number)
        expect(total).toBe(expected)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('レベルが下がる日があっても、合計は 最後 − 最初 以上', () => {
    fc.assert(
      fc.property(timelineArb({ monotone: false, alwaysPresent: true }), (t) => {
        const total = buildDailyActivity(snapshotsOf(t)).reduce((s, o) => s + o.gain, 0)
        let lower = 0
        for (const ls of t.levels.values()) lower += (ls[ls.length - 1] as number) - (ls[0] as number)
        expect(total).toBeGreaterThanOrEqual(lower)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('途中の 1 日が取得漏れでも、上昇量の合計は変わらない(その日の分は次の取得日に計上)', () => {
    fc.assert(
      fc.property(
        timelineArb({ monotone: true, alwaysPresent: true }).filter((t) => t.dates.length >= 3),
        fc.nat(),
        (t, k) => {
          const snaps = snapshotsOf(t)
          const skip = 1 + (k % (snaps.length - 2)) // 最初と最後以外
          const without = snaps.filter((_, i) => i !== skip)
          const sum = (xs: HistorySnapshot[]) => buildDailyActivity(xs).reduce((s, o) => s + o.gain, 0)
          expect(sum(without)).toBe(sum(snaps))
          // 抜けた日の分は、次の取得日にまとめて入る
          const a = buildDailyActivity(snaps)
          const b = buildDailyActivity(without)
          expect(b[skip].gain).toBe(a[skip].gain + a[skip + 1].gain)
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })

  it('前日にいないキャラは 0 から始まったとみなす', () => {
    const snaps: HistorySnapshot[] = [
      { date: '2026-12-31', fetchedAt: '', characters: [{ name: 'a', league: 'S', level: 10 }] },
      {
        date: '2027-01-01',
        fetchedAt: '',
        characters: [
          { name: 'a', league: 'S', level: 10 },
          { name: 'new', league: 'S', level: 13 },
        ],
      },
    ]
    expect(buildDailyActivity(snaps)[1]).toEqual({ date: '2027-01-01', gain: 13, playedCharacters: 1 })
  })
})

describe('buildLevelSeries (PBT)', () => {
  it('日付昇順で、そのキャラがいる日の点だけが並び、入力順に依らず、入力を書き換えない', () => {
    fc.assert(
      fc.property(timelineArb({ monotone: false, alwaysPresent: false }), fc.integer(), (t, seed) => {
        const snaps = shuffled(snapshotsOf(t), seed)
        const before = JSON.stringify(snaps)
        for (const name of [...NAMES, 'nobody']) {
          const series = buildLevelSeries(snaps, name)
          const ls = t.levels.get(name)
          const expected = t.dates.flatMap((date, i) => (ls && ls[i] !== undefined ? [{ date, level: ls[i] as number }] : []))
          expect(series).toEqual(expected)
        }
        expect(JSON.stringify(snaps)).toBe(before)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
