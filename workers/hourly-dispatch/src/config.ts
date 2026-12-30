import type { Env } from './env'

export const MAX_WINDOW_HOURS = 720

export interface HourlyConfig {
  readonly startAt: number
  readonly windowHours: number
  readonly leagueName: string
}

export type ConfigResult =
  | { readonly ok: true; readonly config: HourlyConfig }
  | {
      readonly ok: false
      readonly reason: 'not-configured' | 'invalid-config'
      readonly detail: string
    }

type ConfigEnv = Pick<Env, 'LEAGUE_START_AT' | 'LEAGUE_NAME' | 'WINDOW_HOURS'>

// "YYYY-MM-DDTHH:MM:SSZ" のみ受け付ける。ゾーンなしの時刻は解釈が実行環境に
// 依存するため、UTC であることを明示した形式だけに限る。
const LEAGUE_START_AT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
const INTEGER_PATTERN = /^\d+$/

export function parseConfig(env: ConfigEnv): ConfigResult {
  const startAtText = env.LEAGUE_START_AT.trim()
  if (startAtText === '') {
    return { ok: false, reason: 'not-configured', detail: 'LEAGUE_START_AT' }
  }
  if (!LEAGUE_START_AT_PATTERN.test(startAtText)) {
    return invalid('LEAGUE_START_AT must be "YYYY-MM-DDTHH:MM:SSZ"')
  }
  const startAt = Date.parse(startAtText)
  // "2026-02-30" のような存在しない日付は Date.parse が NaN を返さず繰り上げる
  // ことがあるため、同じ形式に戻して一致するかで確かめる。
  const isRealDate = !Number.isNaN(startAt) && toConfigFormat(startAt) === startAtText
  if (!isRealDate) {
    return invalid('LEAGUE_START_AT is not a valid date')
  }

  const windowText = env.WINDOW_HOURS.trim()
  if (!INTEGER_PATTERN.test(windowText)) {
    return invalid('WINDOW_HOURS must be a positive integer')
  }
  const windowHours = Number(windowText)
  if (windowHours < 1 || windowHours > MAX_WINDOW_HOURS) {
    return invalid(`WINDOW_HOURS must be between 1 and ${MAX_WINDOW_HOURS}`)
  }

  const leagueName = env.LEAGUE_NAME.trim()
  if (leagueName === '') {
    return invalid('LEAGUE_NAME')
  }

  return { ok: true, config: { startAt, windowHours, leagueName } }
}

function toConfigFormat(epochMs: number): string {
  return `${new Date(epochMs).toISOString().slice(0, 19)}Z`
}

function invalid(detail: string): ConfigResult {
  return { ok: false, reason: 'invalid-config', detail }
}
