import type { ScheduledController } from '@cloudflare/workers-types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from './index'
import type { Env } from './env'

// 2026-11-13T19:07:00Z (リーグ開始 7 分後)
const IN_WINDOW = Date.parse('2026-11-13T19:07:00Z')

const env: Env = {
  GITHUB_DISPATCH_TOKEN: 'test-token',
  GITHUB_REPOSITORY: 'y-maeda1116/divination-journal',
  WORKFLOW_ID: 'fetch-data.yml',
  LEAGUE_START_AT: '2026-11-13T19:00:00Z',
  LEAGUE_NAME: 'Covens',
  WINDOW_HOURS: '72',
}

function controllerAt(scheduledTime: number): ScheduledController {
  return { scheduledTime } as ScheduledController
}

function stubFetch(status: number) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('scheduled', () => {
  it('期間内なら fetch-data.yml を hourly=true で起動する', async () => {
    const fetchMock = stubFetch(204)

    await worker.scheduled(controllerAt(IN_WINDOW), env)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(
      'https://api.github.com/repos/y-maeda1116/divination-journal/actions/workflows/fetch-data.yml/dispatches',
    )
    expect(JSON.parse(String(init?.body))).toEqual({
      ref: 'main',
      inputs: { hourly: 'true', league: 'Covens' },
    })
  })

  it.each([
    ['開始前', { ...env }, Date.parse('2026-11-13T18:07:00Z')],
    ['期間終了後', { ...env }, Date.parse('2026-11-16T19:07:00Z')],
    ['LEAGUE_START_AT 未設定 (初期状態)', { ...env, LEAGUE_START_AT: '' }, IN_WINDOW],
  ])('%s は何も起動せず正常終了する', async (_, envOverride, scheduledTime) => {
    const fetchMock = stubFetch(204)

    await expect(worker.scheduled(controllerAt(scheduledTime), envOverride)).resolves.toBeUndefined()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['LEAGUE_START_AT の形式が不正', { ...env, LEAGUE_START_AT: '2026-11-13' }],
    ['LEAGUE_NAME 未設定', { ...env, LEAGUE_NAME: '' }],
    ['WINDOW_HOURS が不正', { ...env, WINDOW_HOURS: '0' }],
    ['GITHUB_REPOSITORY が owner/repo でない', { ...env, GITHUB_REPOSITORY: 'a/b/c' }],
    ['GITHUB_REPOSITORY にスラッシュがない', { ...env, GITHUB_REPOSITORY: 'divination-journal' }],
  ])('%s は期間外でも設定エラーとして失敗する', async (_, envOverride) => {
    const fetchMock = stubFetch(204)

    // 期間外の時刻で試す: 設定ミスはリーグ開始前に気付けるようにするため
    await expect(
      worker.scheduled(controllerAt(Date.parse('2026-12-29T00:07:00Z')), envOverride),
    ).rejects.toThrow('Invalid configuration')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('GitHub が拒否した場合は例外を投げる (Cron 実行が失敗扱いになる)', async () => {
    stubFetch(401)

    await expect(worker.scheduled(controllerAt(IN_WINDOW), env)).rejects.toThrow('401')
  })
})
