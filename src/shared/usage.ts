/**
 * Shared contract between the server (server/) and the client (src/).
 *
 * Both sides import from this single file so the message names and the
 * data shape can never drift apart.
 */

/** Message the server pushes to the client with a fresh usage snapshot. */
export const USAGE_UPDATE = 'usage-update';

/** Message the client sends on mount to ask for an immediate snapshot. */
export const REQUEST_USAGE = 'request-usage';

/** Length of a Claude Code rolling usage window, in milliseconds (5 hours). */
export const SESSION_WINDOW_MS = 5 * 60 * 60 * 1000;

/** Where the 5-hour limit percentage came from. */
export type LimitSource = 'official' | 'estimated';

/**
 * A single snapshot of Claude Code usage for the current 5-hour window,
 * aggregated across all projects on this machine. Everything the dashboard
 * renders comes from this object.
 */
export interface UsageData {
  /** Net-new tokens (uncached input + output) this window — the headline. */
  netTokens: number;
  /** Same window including cache read/write tokens — shown as subtext. */
  totalTokens: number;
  /** Net-new (uncached) input tokens this window. */
  inputTokens: number;
  /** Output tokens this window. */
  outputTokens: number;
  /** Estimated spend this window, in USD. */
  costWindow: number;
  /** 5-hour limit consumed, 0-100. */
  limitPercent: number;
  /**
   * Where `limitPercent` came from: `official` = Claude Code's own
   * `rate_limits.five_hour.used_percentage` (what Anthropic meters against),
   * captured via the statusline hook; `estimated` = our token-based guess.
   */
  limitSource: LimitSource;
  /** Epoch ms when the current 5-hour limit resets. */
  resetAt: number;
  /** Epoch ms this snapshot was produced. */
  updatedAt: number;
  /** Model label to show, e.g. "Opus 4.8". */
  model: string;
}

/** Server -> Client messages. */
export type ToClientData = { type: typeof USAGE_UPDATE; request?: string; payload: UsageData };

/** Client -> Server messages. */
export type ToAppData = { type: typeof REQUEST_USAGE; request?: string; payload?: undefined };
