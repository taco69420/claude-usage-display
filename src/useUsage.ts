import { useEffect, useState } from 'react';
import { createDeskThing } from '@deskthing/client';
import {
  USAGE_UPDATE,
  REQUEST_USAGE,
  type ToClientData,
  type ToAppData,
  type UsageData,
} from './shared/usage';

// Typed client instance: <incoming from server, outgoing to server>.
const DeskThing = createDeskThing<ToClientData, ToAppData>();

/**
 * Subscribes to usage snapshots pushed by the server and returns the latest
 * one (or null until the first arrives). Also asks the server for a snapshot
 * on mount so the screen fills in immediately.
 */
export function useUsage(): UsageData | null {
  const [usage, setUsage] = useState<UsageData | null>(null);

  useEffect(() => {
    const off = DeskThing.on(USAGE_UPDATE, (data) => {
      if (data?.payload) setUsage(data.payload);
    });

    // Nudge the server for an immediate snapshot.
    DeskThing.send({ type: REQUEST_USAGE });

    return () => {
      off();
    };
  }, []);

  return usage;
}
