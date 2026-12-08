import { useBoardCopy } from './locales/board';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtime, useRealtimeConnectionState, useRpc } from '@get-bb/plugin-sdk/app';
import type { rpcContract } from './server';
import type { SetupStatus } from './project-setup';

type Snapshot = { setup: SetupStatus | null; board: any; error: string; workspaceKey: string };
type CachedBoard = {root: string; revision: string; board: any};

export function useBoardData(sourceRoot: string, scopeSourceId?:string) {
 const t = useBoardCopy();
 const rpc = useRpc<typeof rpcContract>();
 const connection = useRealtimeConnectionState();
 const [snapshot, setSnapshot] = useState<Snapshot>({setup:null, board:null, error:'', workspaceKey:''});
 const cache = useRef<CachedBoard | null>(null);
 const active = useRef<Promise<void> | null>(null);
 const requested = useRef(false);

 const reload = useCallback((): Promise<void> => {
  requested.current = true;
  if (active.current) return active.current;
  const refresh = async () => {
   while (requested.current) {
    requested.current = false;
    let setup: SetupStatus | null = null;
    try {
     setup = await rpc.call('setup_status', sourceRoot ? {root:sourceRoot,...(scopeSourceId ? {scopeSourceId} : {})} : null);
     let board = null;
     if (setup?.backlogReady) {
      const prior = cache.current?.root === setup.root ? cache.current : null;
      const result = await rpc.call('board_refresh', {
       ...(sourceRoot ? {root:sourceRoot} : {}),
       ...(scopeSourceId ? {scopeSourceId} : {}),
       ...(prior ? {knownRevision:prior.revision} : {}),
      });
      board = result.board ?? (result.unchanged && prior && result.revision === prior.revision ? prior.board : null);
      if (!board || board.root !== setup.root) throw Error(t.sourceChanged);
      board = {...board, confirmedAt:result.confirmedAt};
      cache.current = {root:setup.root, revision:result.revision, board};
     } else {
      cache.current = null;
     }
     setSnapshot({setup, board, error:'', workspaceKey:JSON.stringify([setup?.root,board?.projectOperations])});
    } catch (e) {
     // Revalidate access before showing anything from the prior response.
     cache.current = null;
     setSnapshot(last => ({setup, board:null, error:String(e), workspaceKey:last.workspaceKey}));
    }
   }
  };
  active.current = refresh().finally(() => { active.current = null; });
  return active.current;
 }, [rpc, sourceRoot, scopeSourceId, t]);

 const interval = snapshot.setup?.running ? 1500 : 10000;
 useEffect(() => {
  void reload();
  const timer = setInterval(() => void reload(), interval);
  return () => clearInterval(timer);
 }, [reload, interval]);
 useRealtime('planning-changed', () => void reload());
 useEffect(() => { if (connection === 'connected') void reload(); }, [connection, reload]);
 return {...snapshot, connection, reload};
}
