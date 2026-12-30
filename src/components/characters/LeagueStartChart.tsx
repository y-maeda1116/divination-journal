import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatExperience, hasExperience } from '../../utils/progress'
import type { StartPoint } from '../../utils/progress'

interface LeagueStartChartProps {
  points: StartPoint[]
}

const HOUR_MS = 3_600_000

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

// 取得時刻を見ている人のローカル時刻で "MM-DD HH:mm" にする
function formatTime(epochMs: number): string {
  const date = new Date(epochMs)
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// LeagueStartChart はリーグ開始直後の時間単位の進捗を描く。横軸は時刻。
// 経験値は 1 つも取れていなければ線を出さない。
export default function LeagueStartChart({ points }: LeagueStartChartProps) {
  const showExperience = hasExperience(points)

  return (
    <div className="h-60" data-testid="league-start-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="#2a2a35" vertical={false} />
          <XAxis
            dataKey="time"
            type="number"
            scale="time"
            // 最初と最後の点が端に張り付かないよう、前後 30 分ずつ余白を取る
            domain={[(min: number) => min - HOUR_MS / 2, (max: number) => max + HOUR_MS / 2]}
            tickFormatter={formatTime}
            tick={{ fill: '#8a8a9b', fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: '#2a2a35' }}
          />
          <YAxis
            yAxisId="level"
            // 開始直後は低レベルから始まるため、下限を 0 未満に広げない
            domain={[(min: number) => Math.max(0, min - 2), (max: number) => max + 2]}
            allowDecimals={false}
            tick={{ fill: '#8a8a9b', fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          {showExperience && (
            <YAxis
              yAxisId="experience"
              orientation="right"
              tickFormatter={formatExperience}
              tick={{ fill: '#8a8a9b', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
          )}
          <Tooltip
            contentStyle={{
              background: '#1a1a24',
              border: '1px solid #2a2a35',
              borderRadius: 8,
            }}
            labelStyle={{ color: '#b8b8c8' }}
            labelFormatter={(label) => formatTime(Number(label))}
            formatter={(value, name) => (name === 'XP' ? [`${formatExperience(Number(value))} XP`, name] : [value, name])}
          />
          <Line
            yAxisId="level"
            type="monotone"
            dataKey="level"
            name="Level"
            stroke="#af6025"
            strokeWidth={2}
            // 点が 1-2 個の間は線が描けないためドットを出す
            dot={points.length <= 2}
            activeDot={{ r: 4, fill: '#af6025', stroke: '#12121a', strokeWidth: 2 }}
          />
          {showExperience && (
            <Line
              yAxisId="experience"
              type="monotone"
              dataKey="experience"
              name="XP"
              stroke="#4f9cf0"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
              activeDot={{ r: 3, fill: '#4f9cf0', stroke: '#12121a', strokeWidth: 2 }}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
