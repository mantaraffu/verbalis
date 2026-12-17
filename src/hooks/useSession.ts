import { useSyncExternalStore } from 'react';
import { sessionEngine } from '@/lib/session/SessionEngine';

export function useSession() {
  return useSyncExternalStore(
    sessionEngine.subscribe,
    sessionEngine.getSnapshot,
    sessionEngine.getSnapshot
  );
}

export { sessionEngine };
