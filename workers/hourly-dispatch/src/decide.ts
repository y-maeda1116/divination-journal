import type { HourlyConfig } from './config'

const HOUR_MS = 3_600_000

export type Decision = 'dispatch' | 'before-start' | 'window-ended'

// scheduledTime は Cron の予定時刻 (epoch ms)。実行時刻ではないため、Cron が
// 遅れて届いても同じ予定時刻なら判定は同じになる。
// 期間は「開始時刻以上・開始 + WINDOW_HOURS 未満」。
export function decide(scheduledTime: number, config: HourlyConfig): Decision {
  const { startAt, windowHours } = config
  if (scheduledTime < startAt) {
    return 'before-start'
  }
  if (scheduledTime >= startAt + windowHours * HOUR_MS) {
    return 'window-ended'
  }

  return 'dispatch'
}
