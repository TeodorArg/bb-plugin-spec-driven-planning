import { useState } from 'react';
import { useBbNavigate, useRpc } from '@get-bb/plugin-sdk/app';
import type { rpcContract } from './server';
import { projectText } from './locales/projects';

export type SetupStatus = {
 root: string; backlogReady: boolean; openspecReady: boolean; instructionsReady: boolean;
 portableWritesReady?: boolean; toolsReady: boolean; canInstall: boolean; blockers: string[]; running: boolean;
 projectOperations?: boolean; completed?: boolean; error?: string;
};

export function ProjectSetup({status, refresh, showRussian = false}: {status: SetupStatus; refresh: () => Promise<void>; showRussian?:boolean}) {
 const text = projectText(showRussian);
 const rpc = useRpc<typeof rpcContract>();
 const navigate = useBbNavigate();
 const [starting, setStarting] = useState(false);
 const [error, setError] = useState('');
 const busy = starting || status.running;
 async function install() {
  if (busy || !status.canInstall) return;
  setStarting(true);
  setError('');
  try {
   await rpc.call('setup_install', {root:status.root});
   await refresh();
  } catch (e) { setError(String(e)); }
  finally { setStarting(false); }
 }
 return <section className="setup-panel" aria-label={text.setupHeading}>
  <h2>{text.setupHeading}</h2>
  {status.root ? <>
   <p>{text.boardFolder} <code>{status.root}</code></p>
   {status.projectOperations && <p>{text.adapter}</p>}
   <ul className="setup-checks">
    {([
     [text.backlog, status.backlogReady],
     [text.openspec, status.openspecReady],
     ...(status.projectOperations ? [] : [
      [text.tools, status.toolsReady],
      [text.boardEditing, !!status.portableWritesReady],
      [text.agentInstructions, status.instructionsReady],
     ] as const),
    ] as const).map(([label, ready]) => <li key={label}><span>{label}</span><strong>{ready ? text.ready : label === text.boardEditing && status.completed ? text.filesystemOnly : text.missing}</strong></li>)}
   </ul>
   {status.canInstall && <p>{text.installDetails}</p>}
   {status.blockers.map(reason => <p key={reason}>{reason}</p>)}
   {(status.error || error) && <p className="error" role="alert">{error || status.error}</p>}
   {busy && <p role="status">{text.running}</p>}
   {status.completed && !busy && !status.error && <p role="status">{text.completed}</p>}
   {(status.canInstall || busy) && <button disabled={busy} onClick={() => void install()}>{text.install}</button>}
  </> : <p>{text.chooseProject}</p>}
  <button disabled={busy} onClick={() => navigate.experimental_toSettings()}>{text.settings}</button>
 </section>;
}
