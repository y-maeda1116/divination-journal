import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LeagueStartChart from './LeagueStartChart'
import type { StartPoint } from '../../utils/progress'

const HOUR = 3_600_000
const START = Date.parse('2026-11-13T19:12:40Z')

function points(experiences: number[]): StartPoint[] {
  return experiences.map((experience, i) => ({
    time: START + i * HOUR,
    level: 1 + i,
    experience,
  }))
}

// jsdom には ResizeObserver が無い上に要素の寸法も取れないため、recharts の
// ResponsiveContainer に固定サイズを即座に通知する。これで中の SVG が描かれる。
class ResizeObserverMock {
  private readonly callback: ResizeObserverCallback

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
  }

  observe(target: Element) {
    this.callback(
      [{ target, contentRect: { width: 600, height: 240 } } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }

  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

const axisCount = () => document.querySelectorAll('.recharts-yAxis').length
const lineCount = () => document.querySelectorAll('.recharts-line-curve').length

afterEach(() => {
  cleanup()
})

describe('LeagueStartChart', () => {
  it('経験値が 1 つでもあればレベルと経験値の 2 線と、経験値用の 2 本目の軸を出す', async () => {
    render(<LeagueStartChart points={points([0, 1_500_000, 321_234_567])} />)

    await waitFor(() => {
      expect(lineCount()).toBe(2)
    })
    expect(axisCount()).toBe(2)
  })

  it('経験値がすべて 0 ならレベルの線だけを出し、経験値軸は出さない', async () => {
    render(<LeagueStartChart points={points([0, 0, 0])} />)

    await waitFor(() => {
      expect(lineCount()).toBe(1)
    })
    expect(axisCount()).toBe(1)
    // レベルが 1 から始まっても軸の下限を負に広げない
    expect(screen.queryByText('-1')).toBeNull()
    expect(screen.getByText('0')).toBeTruthy()
  })
})
