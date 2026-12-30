import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HistorySnapshot } from '../../types/history'
import type { LeagueProgress } from '../../types/progress'
import LevelChart from './LevelChart'
import { loadHistory, loadLeagueProgress } from '../../utils/contentLoader'

// LevelChart は contentLoader 経由で実データを読むため、テストでは固定データを返す。
vi.mock('../../utils/contentLoader', () => ({
  loadHistory: vi.fn(() => Promise.resolve(snapshots)),
  loadLeagueProgress: vi.fn(() => Promise.resolve(progress)),
}))

// recharts が jsdom に無い ResizeObserver を使うための polyfill
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const snapshots: HistorySnapshot[] = [
  {
    date: '2026-11-13',
    fetchedAt: '2026-11-13T01:10:13Z',
    characters: [{ name: 'Roze', league: 'Covens', level: 20 }],
  },
]

const progress: LeagueProgress[] = [
  {
    league: 'Covens',
    points: [
      { fetchedAt: '2026-11-13T19:12:40Z', characters: [{ name: 'Roze', level: 1, experience: 0 }] },
      { fetchedAt: '2026-11-13T20:12:40Z', characters: [{ name: 'Roze', level: 4, experience: 0 }] },
      { fetchedAt: '2026-11-13T21:12:40Z', characters: [{ name: 'Roze', level: 8, experience: 0 }] },
    ],
  },
]

afterEach(() => {
  cleanup()
  vi.mocked(loadHistory).mockReset()
  vi.mocked(loadHistory).mockImplementation(() => Promise.resolve(snapshots))
  vi.mocked(loadLeagueProgress).mockReset()
  vi.mocked(loadLeagueProgress).mockImplementation(() => Promise.resolve(progress))
})

describe('LevelChart', () => {
  it('時間単位の進捗があるキャラでは切り替え付きで開始直後のグラフを出す', async () => {
    render(<LevelChart name="Roze" />)

    const toggle = await screen.findByRole('checkbox', { name: 'League start (hourly)' })
    expect(toggle).toBeTruthy()
    expect(screen.getByTestId('league-start-section')).toBeTruthy()
  })

  it('切り替えを外すと開始直後のグラフが消え、戻すと再び出る', async () => {
    render(<LevelChart name="Roze" />)
    const toggle = await screen.findByRole('checkbox', { name: 'League start (hourly)' })

    fireEvent.click(toggle)
    expect(screen.queryByTestId('league-start-section')).toBeNull()

    fireEvent.click(toggle)
    expect(screen.getByTestId('league-start-section')).toBeTruthy()
  })

  it('時間単位の進捗が無いキャラでは切り替えを出さず、日次のグラフだけを描く', async () => {
    vi.mocked(loadLeagueProgress).mockResolvedValueOnce([])
    render(<LevelChart name="Roze" />)

    await waitFor(() => {
      expect(screen.queryByText('Loading level history...')).toBeNull()
    })

    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByText('No level history recorded yet.')).toBeNull()
  })

  it('日次の履歴が無くても時間単位の進捗があれば「記録なし」と出さない', async () => {
    vi.mocked(loadHistory).mockResolvedValueOnce([])
    render(<LevelChart name="Roze" />)

    expect(await screen.findByRole('checkbox', { name: 'League start (hourly)' })).toBeTruthy()
    expect(screen.queryByText('No level history recorded yet.')).toBeNull()
  })

  it('どちらも無ければ「記録なし」を出す', async () => {
    vi.mocked(loadHistory).mockResolvedValueOnce([])
    vi.mocked(loadLeagueProgress).mockResolvedValueOnce([])
    render(<LevelChart name="Roze" />)

    expect(await screen.findByText('No level history recorded yet.')).toBeTruthy()
  })

  it('進捗の読み込みに失敗しても日次のグラフは出す (切り替えだけ出さない)', async () => {
    vi.mocked(loadLeagueProgress).mockRejectedValueOnce(new Error('boom'))
    render(<LevelChart name="Roze" />)

    await waitFor(() => {
      expect(screen.queryByText('Loading level history...')).toBeNull()
    })

    expect(screen.queryByText('Level history is unavailable.')).toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('日次の履歴の読み込みに失敗したときは履歴が利用できない旨を出す', async () => {
    vi.mocked(loadHistory).mockRejectedValueOnce(new Error('boom'))
    render(<LevelChart name="Roze" />)

    expect(await screen.findByText('Level history is unavailable.')).toBeTruthy()
  })
})
