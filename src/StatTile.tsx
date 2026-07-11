import React from 'react'

interface StatTileProps {
  label: string
  value: string
  /** Small text under the value, e.g. a breakdown or unit. */
  sub?: string
  /** Optional accent color for the value (defaults to near-white). */
  color?: string
}

/** A single labeled stat in the right-hand column. Big value, quiet label. */
const StatTile: React.FC<StatTileProps> = ({ label, value, sub, color }) => (
  <div className="flex flex-col justify-center rounded-2xl bg-neutral-900 px-6 py-4 ring-1 ring-white/5">
    <span className="text-xs font-medium uppercase tracking-widest text-neutral-500">
      {label}
    </span>
    <span
      className="mt-1 text-4xl font-bold leading-none tabular-nums"
      style={{ color: color ?? '#f5f5f5' }}
    >
      {value}
    </span>
    {sub && <span className="mt-1.5 text-sm text-neutral-500 tabular-nums">{sub}</span>}
  </div>
)

export default StatTile
