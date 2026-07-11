import { createDeskThing } from '@deskthing/server';
import { DESKTHING_EVENTS } from '@deskthing/types';
import { getUsageData as getRealUsage } from './realUsage';
import { getUsageData as getMockUsage } from './mockUsage';
import {
  USAGE_UPDATE,
  REQUEST_USAGE,
  type UsageData,
  type ToAppData,
  type ToClientData,
} from '../src/shared/usage';

// Typed DeskThing instance: it knows what the client can send us (ToAppData)
// and what we send back to the client (ToClientData).
const DeskThing = createDeskThing<ToAppData, ToClientData>();

// How often we push a fresh snapshot to the client (ms). The client ticks the
// reset countdown locally, so this only needs to be fast enough to keep the
// tokens/cost numbers current.
const PUSH_INTERVAL_MS = 3000;

let stopLoop: (() => void) | undefined;
let warnedFallback = false;

/**
 * Read real Claude Code usage, falling back to mock data when no logs are
 * found (e.g. a fresh machine with no Claude Code activity yet).
 */
const getUsageData = async (): Promise<UsageData> => {
  const real = await getRealUsage();
  if (real) return real;

  if (!warnedFallback) {
    console.log('[claude-usage] no usage logs found — using mock data');
    warnedFallback = true;
  }
  return getMockUsage();
};

/** Pull the latest usage and send it to the client. */
const pushUsage = async () => {
  const usage = await getUsageData();
  DeskThing.send({ type: USAGE_UPDATE, payload: usage });
};

const start = async () => {
  console.log('[claude-usage] server started');

  // Send one snapshot right away so the screen isn't empty on boot...
  await pushUsage();

  // ...then keep it fresh on an interval.
  stopLoop = DeskThing.setInterval(async () => {
    await pushUsage();
  }, PUSH_INTERVAL_MS);
};

const stop = async () => {
  stopLoop?.();
  stopLoop = undefined;
  console.log('[claude-usage] server stopped');
};

// The client asks for a snapshot as soon as it mounts (covers reconnects and
// hot reloads) — answer immediately instead of waiting for the next interval.
DeskThing.on(REQUEST_USAGE, () => {
  pushUsage();
});

DeskThing.on(DESKTHING_EVENTS.START, start);
DeskThing.on(DESKTHING_EVENTS.STOP, stop);
