import { errorMessages } from './locales/errors.ts';
import { execFile } from 'node:child_process';
import { accessSync, constants, lstatSync, statSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { hasAgentGuidance, installAgentGuidance } from './agent-guidance';
import { managedCli, portableBoardRegistered, portableWriteAccess, registerPortableBoard } from './portable-writes.ts';

const run = promisify(execFile);
function executable(file: string) {
  try {
    accessSync(file, constants.X_OK);
    return lstatSync(file).isFile();
  } catch { return false; }
}

export function createOnboarding(installer: () => Promise<string>, changed: () => void, stateDir?:string) {
  const running = new Map<string,Promise<void>>();
  const errors = new Map<string, string>();
  function status(root: string, trusted: boolean, showRussian=false) {
    const blockers: string[] = [];
    let backlogReady = false, openspecReady = false, toolsReady = false, instructionsReady = false;
    if (root) {
      try {
        if (!statSync(root).isDirectory()) throw new Error(errorMessages(showRussian).directory);
        backlogReady = lstatSync(path.join(root, 'backlog/config.yml'), {throwIfNoEntry:false})?.isFile() ?? false;
        openspecReady = ['changes','specs'].every(name => lstatSync(path.join(root,'openspec',name), {throwIfNoEntry:false})?.isDirectory());
        const runtime = path.join(root, '.local-runtime/backlog-kanban');
        toolsReady = ['backlog','openspec'].every(name => executable(path.join(runtime,'bin',name))) &&
          !!statSync(path.join(runtime,'openspec/node_modules/@fission-ai/openspec/bin/openspec.js'), {throwIfNoEntry:false})?.isFile();
        instructionsReady = hasAgentGuidance(root);
        if (!['darwin','linux'].includes(process.platform)) blockers.push(errorMessages(showRussian).platform);
      } catch (error) { blockers.push((error as Error).message); }
    }
    const portableWritesReady = !trusted && portableWriteAccess(root,stateDir);
    const completed = backlogReady && openspecReady && toolsReady && instructionsReady && (trusted || !stateDir || portableBoardRegistered(root,stateDir));
    return {root,backlogReady,openspecReady,toolsReady,instructionsReady,portableWritesReady,canInstall:!!root && !trusted && !completed && !blockers.length,
      projectOperations:trusted,blockers,completed,running:running.has(root),...(errors.has(root) ? {error:errors.get(root)!} : {})};
  }
  function start(root: string, trusted: boolean, projectNames: string[] = [], showRussian=false) {
    const current = status(root,trusted,showRussian);
    if (current.running || current.completed) return current;
    if (!current.canInstall) throw Error(current.blockers.join(' ') || errorMessages(showRussian).installRoot);
    errors.delete(root);
    const job = (async () => {
      try {
        const script = await installer();
        await run('/bin/bash', [script,root,...projectNames], {cwd:path.dirname(script), timeout:20*60*1000, maxBuffer:8*1024*1024,
          env:{...process.env,BB_KANBAN_MANAGED_CLI:stateDir ? managedCli(stateDir) : ''}});
        installAgentGuidance(root);
        if (stateDir) await registerPortableBoard(root,stateDir);
      } catch (error) {
        const failure = error as Error & {stderr?:string};
        errors.set(root, (failure.stderr?.trim() || failure.message).slice(-2000));
      } finally { running.delete(root); changed(); }
    })();
    running.set(root,job);
    return status(root,trusted,showRussian);
  }
  return {status,start,wait:(root:string)=>running.get(root),isRunning:()=>running.size > 0};
}
