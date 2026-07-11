import React from 'react'

interface GaugeProps {
  /** 0-100 */
  percent: number
  size?: number
}

/** Usage color ramp: calm below 60%, warm to 85%, hot above. */
function colorFor(percent: number): string {
  if (percent >= 85) return '#f87171' // red-400
  if (percent >= 60) return '#fbbf24' // amber-400
  return '#34d399' // emerald-400
}

/**
 * A circular progress gauge. Renders as a ~270° arc with a big percentage in
 * the middle — the primary read on the screen.
 */
const Gauge: React.FC<GaugeProps> = ({ percent, size = 300 }) => {
  const clamped = Math.max(0, Math.min(100, percent))
  const stroke = 22
  const radius = (size - stroke) / 2
  const cx = size / 2
  const cy = size / 2

  // Draw a 270° arc with the gap centered at the bottom. SVG strokes start at
  // 3 o'clock and sweep clockwise, so rotating the whole circle by 135° moves
  // the start point to the lower-left; it then sweeps 270° to the lower-right.
  const arcSpan = 270
  const circumference = 2 * Math.PI * radius
  const arcLength = (arcSpan / 360) * circumference
  const dash = (clamped / 100) * arcLength

  const color = colorFor(clamped)

  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(135deg)' }}>
        {/* Track */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="#26262c"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arcLength} ${circumference}`}
        />
        {/* Value */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          style={{ transition: 'stroke-dasharray 600ms ease, stroke 600ms ease' }}
        />
      </svg>

      <div className="absolute flex flex-col items-center">
        <span
          className="font-bold leading-none tabular-nums"
          style={{ fontSize: size * 0.34, color }}
        >
          {Math.round(clamped)}
          <span className="align-top" style={{ fontSize: size * 0.12 }}>%</span>
        </span>
        <span className="mt-2 text-sm font-medium uppercase tracking-widest text-neutral-500">
          Session
        </span>
      </div>
    </div>
  )
}

export default Gauge
