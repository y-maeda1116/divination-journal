import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// fetch-data.yml の guard ジョブから呼ばれるスクリプトと同じものを実行する
const script = join(import.meta.dirname, 'hourly-guard.sh')

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function contentWithHistory(snapshots: Record<string, unknown>[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'hourly-guard-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'history'))
  snapshots.forEach((snapshot, i) => {
    writeFileSync(join(dir, 'history', `2026-11-${String(i + 1).padStart(2, '0')}.json`), JSON.stringify(snapshot))
  })
  return dir
}

function run(dir: string, minutes = 50): string[] {
  const output = execFileSync('bash', [script, dir, String(minutes)], { encoding: 'utf8' })
  return output.trimEnd().split('\n')
}

// 秒未満の揺れで "N 分前" の切り捨て結果が変わらないよう、2 秒多めに昔にする
function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000 - 2_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

describe('hourly-guard.sh', () => {
  it('直近の取得が 50 分未満なら skip=true', () => {
    const dir = contentWithHistory([{ fetchedAt: minutesAgo(10) }, { fetchedAt: minutesAgo(600) }])

    const [summary, skip] = run(dir)

    expect(skip).toBe('skip=true')
    expect(summary).toMatch(/^Last fetch: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z \(10 minutes ago\)$/)
  })

  it('直近の取得から 50 分以上なら skip=false', () => {
    expect(run(contentWithHistory([{ fetchedAt: minutesAgo(50) }]))[1]).toBe('skip=false')
    expect(run(contentWithHistory([{ fetchedAt: minutesAgo(600) }]))[1]).toBe('skip=false')
  })

  it('fetchedAt を持たないファイルは無視し、持つファイルの最新値を使う', () => {
    const dir = contentWithHistory([{ name: 'old' }, { fetchedAt: minutesAgo(600) }])

    expect(run(dir)[1]).toBe('skip=false')
  })

  it('fetchedAt が無い・形式が違う値ばかりなら続行する (fail-open)', () => {
    const dir = contentWithHistory([
      { name: 'no-field' },
      { fetchedAt: '' },
      { fetchedAt: 'yesterday' },
      { fetchedAt: '2026-12-29T03:02:54.000Z' },
    ])

    const [summary, skip] = run(dir)

    expect(skip).toBe('skip=false')
    expect(summary).toMatch(/^Last fetch: none \(\d+ minutes ago\)$/)
  })

  it('キャラクターのファイルが更新されていなくても、履歴が新しければスキップする', () => {
    // --league で絞った実行で該当キャラがいなかった場合 (2027-01-02 の結合テストで実際に起きた)
    const dir = contentWithHistory([{ fetchedAt: minutesAgo(10) }])
    mkdirSync(join(dir, 'characters'))
    writeFileSync(join(dir, 'characters', 'old.json'), JSON.stringify({ fetchedAt: minutesAgo(600) }))

    expect(run(dir)[1]).toBe('skip=true')
  })

  it('履歴が 1 つも無ければ続行する', () => {
    const dir = contentWithHistory([])

    expect(run(dir)).toEqual(['Last fetch: none (0 minutes ago)', 'skip=false'])
  })

  it('history ディレクトリが無くても続行する', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hourly-guard-'))
    dirs.push(dir)

    expect(run(dir)[1]).toBe('skip=false')
  })

  it('閾値は引数で変えられる', () => {
    const dir = contentWithHistory([{ fetchedAt: minutesAgo(40) }])

    expect(run(dir, 60)[1]).toBe('skip=true')
    expect(run(dir, 30)[1]).toBe('skip=false')
  })
})
