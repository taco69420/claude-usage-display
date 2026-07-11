import React from 'react'
import { useUsage } from './useUsage'
import { formatTokens, formatRemaining, useCountdown } from './format'

/** Limit bar color: calm below 60%, warm to 85%, hot above. */
function limitColor(percent: number): string {
  if (percent >= 85) return '#f87171' // red-400
  if (percent >= 60) return '#fbbf24' // amber-400
  return '#34d399' // emerald-400
}

const App: React.FC = () => {
  const usage = useUsage()
  const remainingMs = useCountdown(usage?.resetAt)

  if (!usage) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-neutral-950">
        <p className="animate-pulse text-2xl font-medium text-neutral-500">
          Loading usage…
        </p>
      </div>
    )
  }

  const official = usage.limitSource === 'official'
  const color = limitColor(usage.limitPercent)

  return (
    <div className="relative flex h-screen w-screen flex-col items-center justify-center bg-neutral-950 px-10 text-white">
      {/* Header */}
      <div className="absolute top-8 flex items-center gap-3">
        <span className="h-4 w-4 rounded-md bg-[#d97757]" />
        <span className="text-sm font-semibold uppercase tracking-[0.3em] text-neutral-400">
          Claude Code
        </span>
      </div>

      {/* Headline: net-new tokens (uncached input + output) this window */}
      <div className="flex flex-col items-center">
        <span className="whitespace-nowrap font-bold leading-none tabular-nums text-[8rem]">
          {formatTokens(usage.netTokens)}
        </span>
        <span className="mt-3 text-lg font-medium uppercase tracking-[0.2em] text-neutral-500">
          tokens · 5-hour window
        </span>
        <span className="mt-1 text-sm tabular-nums text-neutral-600">
          ({formatTokens(usage.totalTokens)} incl. cache)
        </span>
      </div>

      {/* 5-hour limit bar — official when available, else labeled estimated */}
      <div className="mt-12 w-[520px] max-w-[72vw]">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-sm font-medium uppercase tracking-widest text-neutral-500">
            5-hour limit
          </span>
          <span className="text-3xl font-bold tabular-nums" style={{ color }}>
            {Math.round(usage.limitPercent)}%
          </span>
        </div>

        <div className="h-3 w-full overflow-hidden rounded-full bg-neutral-800">
          <div
            className="h-full rounded-full"
            style={{
              width: `${Math.min(100, usage.limitPercent)}%`,
              backgroundColor: color,
              transition: 'width 500ms ease',
            }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between text-xs">
          <span className={official ? 'text-emerald-400' : 'text-amber-500'}>
            ● {official ? 'official' : 'estimated'}
          </span>
          <span className="tabular-nums text-neutral-500">
            resets in {formatRemaining(remainingMs)}
          </span>
        </div>
      </div>
    </div>
  )
}

export default App
