import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { UsageData, LimitSource } from '../src/shared/usage';
import { SESSION_WINDOW_MS } from '../src/shared/usage';

/**
 * ---------------------------------------------------------------------------
 * REAL DATA SOURCE — reads Claude Code's own usage logs.
 * ---------------------------------------------------------------------------
 * Claude Code writes one JSONL file per session under
 *   ~/.claude/projects/<slugified-cwd>/<session-uuid>.jsonl
 *
 * Each `assistant` line carries `message.usage` with the token breakdown and
 * `message.model`. The schema (verified against real logs) looks like:
 *
 *   {
 *     "type": "assistant",
 *     "timestamp": "2026-07-11T00:54:38.786Z",
 *     "requestId": "req_...",
 *     "message": {
 *       "id": "msg_...",                       // dedup key (streaming repeats lines)
 *       "model": "claude-opus-4-8",
 *       "usage": {
 *         "input_tokens": 4202,
 *         "output_tokens": 195,
 *         "cache_read_input_tokens": 15771,
 *         "cache_creation_input_tokens": 3977,
 *         "cache_creation": {
 *           "ephemeral_5m_input_tokens": 0,
 *           "ephemeral_1h_input_tokens": 3977
 *         }
 *       }
 *     }
 *   }
 *
 * We aggregate across ALL projects (usage limits are account-wide), dedup by
 * `message.id`, and compute, for the current 5-hour window:
 *   - netTokens    : uncached input + output — the intuitive "new work" number
 *   - totalTokens  : netTokens + cache read/write — shown as subtext
 *   - cost         : priced per model
 *
 * The 5-hour limit PERCENTAGE is the number Anthropic actually meters against,
 * which token math can't know (we don't have your plan's real token cap). So:
 *   - If Claude Code's official `rate_limits.five_hour` is available (captured
 *     to a file by our statusline hook — see server/statusline/), we use its
 *     `used_percentage` and `resets_at` directly. limitSource = 'official'.
 *   - Otherwise we fall back to a token-based estimate against a rough budget,
 *     clearly flagged limitSource = 'estimated'.
 *
 * When a new 5-hour window opens, older entries fall outside it and drop out of
 * the tally automatically, so the numbers reset each window with no bookkeeping.
 *
 * Returns null when no usage logs exist, so the caller can fall back to mock
 * data (see server/index.ts and server/mockUsage.ts).
 * ---------------------------------------------------------------------------
 */

const PROJECTS_DIR = join(homedir(), '.claude', 'projects');

/**
 * File written by our statusline hook (server/statusline/statusline.cjs),
 * containing Claude Code's official `rate_limits`. Present only once you've used
 * Claude Code with the hook active (Pro/Max, after the first API response).
 */
const RATE_LIMIT_FILE = join(homedir(), '.claude', 'claude-usage-display', 'rate-limits.json');

/**
 * Rough net-token budget for one 5-hour window, used ONLY for the estimated
 * fallback percentage when official rate-limit data isn't available yet. This
 * is a guess (we can't read your plan's real cap) — the official number
 * supersedes it the moment the statusline hook has run. Tune to taste.
 */
const ESTIMATED_5H_NET_TOKEN_BUDGET = 2_000_000;

/**
 * Pricing per 1M tokens (USD). Cache read ≈ 0.1x input, cache write (5m) =
 * 1.25x input, cache write (1h) = 2x input — the standard Anthropic ratios.
 * `getPricing()` derives the cache rates so only base input/output live here.
 */
const BASE_PRICES: Record<string, { input: number; output: number }> = {
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-opus-4-7': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-sonnet-5': { input: 3, output: 15 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-4-5': { input: 1, output: 5 },
};

// Used for any model id we don't have an explicit price for.
const FALLBACK_BASE = { input: 5, output: 25 };

function getPricing(model: string) {
  const base = BASE_PRICES[model] ?? FALLBACK_BASE;
  return {
    input: base.input,
    output: base.output,
    cacheRead: base.input * 0.1,
    cacheWrite5m: base.input * 1.25,
    cacheWrite1h: base.input * 2,
  };
}

/** Friendly label for the header, e.g. "claude-opus-4-8" -> "Opus 4.8". */
function friendlyModel(model: string): string {
  const m = model.match(/claude-(opus|sonnet|haiku|fable)-(\d+)-?(\d+)?/i);
  if (!m) return model;
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  const version = m[3] ? `${m[2]}.${m[3]}` : m[2];
  return `${family} ${version}`;
}

interface UsageLine {
  ts: number; // epoch ms
  model: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
}

/** Read and dedup every assistant usage line across all project logs. */
function readUsageLines(): UsageLine[] {
  let projectDirs: string[];
  try {
    projectDirs = readdirSync(PROJECTS_DIR);
  } catch {
    return []; // ~/.claude/projects doesn't exist -> no data
  }

  const seenMessageIds = new Set<string>();
  const lines: UsageLine[] = [];

  for (const dir of projectDirs) {
    const dirPath = join(PROJECTS_DIR, dir);
    let files: string[];
    try {
      if (!statSync(dirPath).isDirectory()) continue;
      files = readdirSync(dirPath).filter((f) => f.endsWith('.jsonl'));
    } catch {
      continue;
    }

    for (const file of files) {
      let raw: string;
      try {
        raw = readFileSync(join(dirPath, file), 'utf8');
      } catch {
        continue;
      }

      for (const line of raw.split('\n')) {
        if (!line) continue;
        let entry: any;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }

        if (entry?.type !== 'assistant') continue;
        const msg = entry.message;
        const usage = msg?.usage;
        if (!usage) continue;
        if (msg.model === '<synthetic>') continue; // no real inference/cost

        // Streaming writes the same message across several lines — count once.
        const id = msg.id;
        if (id) {
          if (seenMessageIds.has(id)) continue;
          seenMessageIds.add(id);
        }

        const ts = Date.parse(entry.timestamp);
        if (Number.isNaN(ts)) continue;

        const cacheCreation = usage.cache_creation ?? {};
        lines.push({
          ts,
          model: msg.model ?? 'unknown',
          input: usage.input_tokens ?? 0,
          output: usage.output_tokens ?? 0,
          cacheRead: usage.cache_read_input_tokens ?? 0,
          cacheWrite5m: cacheCreation.ephemeral_5m_input_tokens ?? 0,
          cacheWrite1h: cacheCreation.ephemeral_1h_input_tokens ?? 0,
        });
      }
    }
  }

  return lines;
}

/**
 * Find the start of the current 5-hour usage window. Claude Code's limit
 * resets 5 hours after the first message of a window; a gap of >= 5 hours
 * starts a fresh window. We walk the sorted timestamps and keep the start of
 * the window that the most recent activity belongs to.
 */
function currentWindowStart(sortedTs: number[]): number {
  let windowStart = sortedTs[0];
  for (const ts of sortedTs) {
    if (ts - windowStart >= SESSION_WINDOW_MS) windowStart = ts;
  }
  return windowStart;
}

interface OfficialLimit {
  usedPercent: number;
  resetAt: number; // epoch ms
}

/**
 * Read the official 5-hour limit captured by our statusline hook, if present
 * and not stale. Returns null when the file is missing, malformed, lacks the
 * `five_hour` window, or its reset time has already passed.
 */
function readOfficialFiveHourLimit(now: number): OfficialLimit | null {
  let raw: string;
  try {
    raw = readFileSync(RATE_LIMIT_FILE, 'utf8');
  } catch {
    return null; // hook not set up / hasn't run yet
  }

  let data: any;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }

  const fh = data?.five_hour;
  if (!fh || typeof fh.used_percentage !== 'number' || typeof fh.resets_at !== 'number') {
    return null;
  }

  const resetAt = fh.resets_at * 1000; // Claude Code reports epoch seconds
  if (resetAt <= now) return null; // window already elapsed -> stale

  return {
    usedPercent: Math.max(0, Math.min(100, fh.used_percentage)),
    resetAt,
  };
}

export async function getUsageData(): Promise<UsageData | null> {
  const lines = readUsageLines();
  if (lines.length === 0) return null;

  const now = Date.now();

  // --- Determine the current 5-hour window & limit % -----------------------
  // Prefer Claude Code's official rate-limit data (what Anthropic actually
  // meters). It also gives us the authoritative reset time, from which we
  // derive the window start so the token tally lines up with the real window.
  const official = readOfficialFiveHourLimit(now);

  let windowStart: number;
  let resetAt: number;
  let limitPercent: number;
  let limitSource: LimitSource;

  if (official) {
    resetAt = official.resetAt;
    windowStart = resetAt - SESSION_WINDOW_MS;
    limitPercent = official.usedPercent;
    limitSource = 'official';
  } else {
    // Fall back to the timestamp-gap heuristic for the window, and estimate the
    // percentage against a rough token budget (clearly flagged as estimated).
    const sortedTs = lines.map((l) => l.ts).sort((a, b) => a - b);
    const gapStart = currentWindowStart(sortedTs);
    const windowEnd = gapStart + SESSION_WINDOW_MS;
    const windowActive = now < windowEnd;
    windowStart = gapStart;
    resetAt = windowActive ? windowEnd : now;
    limitSource = 'estimated';
    limitPercent = 0; // filled in after the tally below (needs netTokens)
  }

  // --- Token + cost tally for the current window ---------------------------
  // Sum only entries inside [windowStart, now]. netTokens is the intuitive
  // "new work" figure (uncached input + output); totalTokens adds cache
  // read/write on top. Entries before windowStart are excluded — that's the
  // automatic per-window reset.
  let inputTokens = 0; // net (uncached) input
  let outputTokens = 0;
  let cacheTokens = 0;
  let cost = 0;

  for (const l of lines) {
    if (l.ts < windowStart) continue;
    const p = getPricing(l.model);
    inputTokens += l.input;
    outputTokens += l.output;
    cacheTokens += l.cacheRead + l.cacheWrite5m + l.cacheWrite1h;
    cost +=
      (l.input * p.input +
        l.cacheRead * p.cacheRead +
        l.cacheWrite5m * p.cacheWrite5m +
        l.cacheWrite1h * p.cacheWrite1h +
        l.output * p.output) /
      1_000_000;
  }

  const netTokens = inputTokens + outputTokens;
  const totalTokens = netTokens + cacheTokens;

  // Estimated percentage (only when official data wasn't available).
  if (limitSource === 'estimated') {
    limitPercent = Math.min(100, Math.round((netTokens / ESTIMATED_5H_NET_TOKEN_BUDGET) * 100));
  }

  // Most recent model in use → header label.
  const latest = lines.reduce((a, b) => (b.ts > a.ts ? b : a));

  return {
    netTokens,
    totalTokens,
    inputTokens,
    outputTokens,
    costWindow: cost,
    limitPercent,
    limitSource,
    resetAt,
    updatedAt: now,
    model: friendlyModel(latest.model),
  };
}
