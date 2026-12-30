import { describe, expect, it } from 'vitest'
import { MAX_WINDOW_HOURS, parseConfig } from './config'

const valid = {
  LEAGUE_START_AT: '2026-11-13T19:00:00Z',
  LEAGUE_NAME: 'Covens',
  WINDOW_HOURS: '72',
}

describe('parseConfig', () => {
  it('有効な設定を epoch ms と整数に変換して返す', () => {
    expect(parseConfig(valid)).toEqual({
      ok: true,
      config: { startAt: Date.parse('2026-11-13T19:00:00Z'), windowHours: 72, leagueName: 'Covens' },
    })
  })

  it('前後の空白は無視する', () => {
    expect(parseConfig({ ...valid, LEAGUE_START_AT: ' 2026-11-13T19:00:00Z ', LEAGUE_NAME: ' Covens ' })).toEqual(
      parseConfig(valid),
    )
  })

  it('LEAGUE_START_AT が空なら not-configured (何も起動しない初期状態)', () => {
    const result = parseConfig({ ...valid, LEAGUE_START_AT: '  ' })
    expect(result).toEqual({ ok: false, reason: 'not-configured', detail: 'LEAGUE_START_AT' })
  })

  it.each([
    ['日付だけ', '2026-11-13'],
    ['ゾーンなし', '2026-11-13T19:00:00'],
    ['オフセット付き', '2026-11-14T04:00:00+09:00'],
    ['小数秒あり', '2026-11-13T19:00:00.000Z'],
    ['存在しない日', '2026-02-30T00:00:00Z'],
    ['月が範囲外', '2026-13-01T00:00:00Z'],
    ['時刻が範囲外', '2026-11-13T25:00:00Z'],
    ['不定形', 'soon'],
  ])('LEAGUE_START_AT が %s なら invalid-config', (_, value) => {
    const result = parseConfig({ ...valid, LEAGUE_START_AT: value })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe('invalid-config')
      expect(result.detail).toContain('LEAGUE_START_AT')
    }
  })

  it.each(['0', '-1', '1.5', '72h', '', `${MAX_WINDOW_HOURS + 1}`])(
    'WINDOW_HOURS が %j なら invalid-config',
    (value) => {
      const result = parseConfig({ ...valid, WINDOW_HOURS: value })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toBe('invalid-config')
        expect(result.detail).toContain('WINDOW_HOURS')
      }
    },
  )

  it.each(['1', `${MAX_WINDOW_HOURS}`])('WINDOW_HOURS が %j なら有効', (value) => {
    const result = parseConfig({ ...valid, WINDOW_HOURS: value })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.config.windowHours).toBe(Number(value))
    }
  })

  it('LEAGUE_NAME が空なら invalid-config', () => {
    const result = parseConfig({ ...valid, LEAGUE_NAME: '' })
    expect(result).toEqual({ ok: false, reason: 'invalid-config', detail: 'LEAGUE_NAME' })
  })
})
