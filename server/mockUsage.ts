import type { UsageData } from '../src/shared/usage';
import { SESSION_WINDOW_MS } from '../src/shared/usage';

/**
 * ---------------------------------------------------------------------------
 * MOCK DATA SOURCE — fallback only.
 * ---------------------------------------------------------------------------
 * Used when no real Claude Code usage logs are found (see server/index.ts and
 * server/realUsage.ts) — e.g. a fresh machine with no Claude Code activity.
 * Returns plausible, slowly-evolving numbers so the UI still renders.
 * ---------------------------------------------------------------------------
 */

// Pretend the current 5-hour window started 1h20m ago.
const SESSION_STARTED_AT = Date.now() - 80 * 60 * 1000;

const COST_PER_MILLION_TOKENS = 9.0;

// Mutable counters so successive calls drift upward like a live session.
let netTokens = 420_000;

export async function getUsageData(): Promise<UsageData> {
  const now = Date.now();

  netTokens += Math.round(200 + Math.random() * 1200);

  const resetAt = SESSION_STARTED_AT + SESSION_WINDOW_MS;
  const elapsed = now - SESSION_STARTED_AT;
  const limitPercent = Math.min(100, Math.round((elapsed / SESSION_WINDOW_MS) * 100));

  const inputTokens = Math.round(netTokens * 0.6);
  const outputTokens = netTokens - inputTokens;
  const cacheTokens = netTokens * 14; // cache reads dwarf net tokens in practice
  const totalTokens = netTokens + cacheTokens;
  const costWindow = (totalTokens / 1_000_000) * COST_PER_MILLION_TOKENS;

  return {
    netTokens,
    totalTokens,
    inputTokens,
    outputTokens,
    costWindow,
    limitPercent,
    limitSource: 'estimated',
    resetAt,
    updatedAt: now,
    model: 'Opus 4.8',
  };
}
