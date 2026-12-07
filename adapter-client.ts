import { Worker } from 'node:worker_threads';

type Caller = (...args: any[]) => Promise<any>;
type Method = 'readBoard' | 'findTask' | 'updateTask' | 'createTask' | 'handoff' | 'runCheck' | 'cli'
  | 'saveRecord' | 'createRecord' | 'prepareArticle' | 'verifiedSource';
type Metadata = {ROOT:string; MODULES:Record<string,string>; ARTICLE_MODULES?:string[]};
type Adapter = Metadata & Record<Method, Caller> & {formatCliResult?: Caller; dispose(): Promise<void>};
type Pending = {resolve(value: any): void; reject(error: Error): void};
type Reply = {id:number; value?:unknown; error?:{message:string; name:string; stack?:string; code?:string}};

export async function openAdapter(entry:string, workerPath:string): Promise<Adapter> {
  const pending = new Map<number, Pending>();
  const worker = new Worker(workerPath, {workerData:{entry}});
  let sequence = 0;
  let stopped = false;
  let terminating = false;
  let onExit!: () => void;
  const exited = new Promise<void>(resolve => { onExit = resolve; });
  function finish() {
    if (stopped && !pending.size && !terminating) {
      terminating = true;
      void worker.terminate().catch(() => {});
    }
  }
  function failed(error: Error) {
    stopped = true;
    for (const call of pending.values()) call.reject(error);
    pending.clear();
    finish();
  }
  const ready = new Promise<Metadata & {methods:(Method|'formatCliResult')[]} >((resolve,reject) => {
    pending.set(0,{resolve,reject});
  });
  worker.on('message', ({id, value, error}: Reply) => {
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (error) call.reject(Object.assign(new Error(error.message), error));
    else call.resolve(value);
    finish();
  });
  worker.on('error', failed);
  worker.once('exit', code => {
    terminating = true;
    failed(new Error('The planning adapter worker exited (' + code + ').'));
    onExit();
  });
  const {methods,...metadata} = await ready.catch(async error => {
    stopped = true;
    finish();
    await exited;
    throw error;
  });
  function call(method:string, args:any[]) {
    if (stopped) return Promise.reject(new Error('This planning adapter is closed.'));
    return new Promise<any>((resolve,reject) => {
      const id = ++sequence;
      pending.set(id,{resolve,reject});
      try { worker.postMessage({id,method,args}); }
      catch (error) { pending.delete(id); reject(error); }
    });
  }
  const operations = Object.fromEntries(methods.map(method => [method, (...args:any[]) => call(method,args)]));
  return {...metadata, ...operations, dispose() { stopped = true; finish(); return exited; }} as Adapter;
}
