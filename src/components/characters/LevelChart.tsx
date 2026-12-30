import { useEffect, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { loadHistory, loadLeagueProgress } from '../../utils/contentLoader'
import { buildLevelSeries } from '../../utils/history'
import type { LevelPoint } from '../../utils/history'
import type { LeagueProgress } from '../../types/progress'
import { buildStartSeries } from '../../utils/progress'
import type { StartPoint } from '../../utils/progress'
import LeagueStartChart from './LeagueStartChart'

interface LevelChartProps {
  name: string
}

type LoadState = 'loading' | 'error' | 'ready'

interface ChartState {
  status: LoadState
  // 日次の履歴 (content/history) からの点
  points: LevelPoint[]
  // リーグ開始直後の時間単位の進捗 (content/progress) からの点
  startPoints: StartPoint[]
}

// LevelChart は履歴スナップショットからキャラのレベル推移を折れ線で描く。
// 時間単位の進捗が記録されているキャラでは、切り替えで「開始直後」のグラフも出す。
// recharts を抱えているため CharacterDetail から React.lazy で遅延読み込みされ、
// main bundle に入らない。
export default function LevelChart({ name }: LevelChartProps) {
  const [state, setState] = useState<ChartState>({
    status: 'loading',
    points: [],
    startPoints: [],
  })
  const [showStart, setShowStart] = useState(true)

  useEffect(() => {
    let cancelled = false

    const load = async (): Promise<ChartState> => {
      const [snapshots, progress] = await Promise.all([
        loadHistory(),
        // 時間単位の進捗は補助データ。読めなくても日次のグラフは出す
        loadLeagueProgress().catch(() => [] as LeagueProgress[]),
      ])
      return {
        status: 'ready',
        points: buildLevelSeries(snapshots, name),
        startPoints: buildStartSeries(progress, name),
      }
    }

    load()
      .then((next) => {
        if (!cancelled) {
          setState(next)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ status: 'error', points: [], startPoints: [] })
        }
      })

    return () => {
      cancelled = true
    }
  }, [name])

  if (state.status === 'loading') {
    return <p className="text-sm text-text-muted">Loading level history...</p>
  }
  if (state.status === 'error') {
    return <p className="text-sm text-text-muted">Level history is unavailable.</p>
  }
  const hasDaily = state.points.length > 0
  const hasStart = state.startPoints.length > 0
  if (!hasDaily && !hasStart) {
    return <p className="text-sm text-text-muted">No level history recorded yet.</p>
  }

  return (
    <div>
      {hasDaily && (
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={state.points} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
              <CartesianGrid stroke="#2a2a35" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={(date: string) => date.slice(5)}
                tick={{ fill: '#8a8a9b', fontSize: 12 }}
                tickLine={false}
                axisLine={{ stroke: '#2a2a35' }}
              />
              <YAxis
                domain={['dataMin - 2', 'dataMax + 2']}
                tick={{ fill: '#8a8a9b', fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                contentStyle={{
                  background: '#1a1a24',
                  border: '1px solid #2a2a35',
                  borderRadius: 8,
                }}
                labelStyle={{ color: '#b8b8c8' }}
              />
              <Line
                type="monotone"
                dataKey="level"
                stroke="#af6025"
                strokeWidth={2}
                // 点が 1-2 個の間は線が描けないためドットを出し、増えたら消す
                dot={state.points.length <= 2}
                activeDot={{ r: 4, fill: '#af6025', stroke: '#12121a', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasStart && (
        <div className="mt-4">
          <label className="flex items-center gap-2 text-sm text-text-muted">
            <input
              type="checkbox"
              checked={showStart}
              onChange={(event) => setShowStart(event.target.checked)}
            />
            League start (hourly)
          </label>
          {showStart && (
            <div className="mt-3" data-testid="league-start-section">
              <LeagueStartChart points={state.startPoints} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
