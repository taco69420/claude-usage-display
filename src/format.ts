import { useEffect, useState } from 'react';

/** Compact token counts: 1_284_000 -> "1.28M", 42_500 -> "42.5K". */
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}

/** USD with two decimals, e.g. "$11.56". */
export function formatCost(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

/** Milliseconds -> "3h 41m" or "0h 42m". Clamps at zero. */
export function formatRemaining(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalMinutes = Math.floor(clamped / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

/**
 * Re-renders once a second and returns `resetAt - now` in ms, so the reset
 * countdown stays live without the server streaming every second.
 */
export function useCountdown(resetAt: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return resetAt ? resetAt - now : 0;
}
