import { describe, expect, it } from 'vitest'
import type { HourlyConfig } from './config'
import { decide } from './decide'

const HOUR = 3_600_000
const START = Date.parse('2026-11-13T19:00:00Z')

function configured(windowHours = 72): HourlyConfig {
  return { startAt: START, windowHours, leagueName: 'Covens' }
}

describe('decide', () => {
  it('開始時刻ちょうどから期間内', () => {
    expect(decide(START, configured())).toBe('dispatch')
  })

  it('開始の 1 ms 前は before-start', () => {
    expect(decide(START - 1, configured())).toBe('before-start')
  })

  it('終了の 1 ms 前まで期間内', () => {
    expect(decide(START + 72 * HOUR - 1, configured())).toBe('dispatch')
  })

  it('開始 + WINDOW_HOURSちょうどは window-ended', () => {
    expect(decide(START + 72 * HOUR, configured())).toBe('window-ended')
  })

  it('WINDOW_HOURS を変えると期間の長さが変わる', () => {
    expect(decide(START + 24 * HOUR, configured(24))).toBe('window-ended')
    expect(decide(START + 24 * HOUR - 1, configured(24))).toBe('dispatch')
  })

  it('古いリーグの設定が残っていても、期間が過ぎていれば何もしない', () => {
    expect(decide(Date.parse('2026-12-29T00:07:00Z'), configured())).toBe('window-ended')
  })
})
