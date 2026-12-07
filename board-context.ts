import type { BbPluginApi } from '@get-bb/plugin-sdk';

export async function linkedThreads(sdk: BbPluginApi['sdk'], tasks: {body:string}[], environmentId?: string) {
  const ids = [...new Set(tasks.flatMap(task =>
    Array.from(task.body.matchAll(/@thread:(thr_[a-z0-9_]+)/gi), match => match[1])))];
  const rows = environmentId ? await sdk.threads.list({environmentId,limit:200}) : [];
  for (let i=0; i<ids.length; i+=200) {
    rows.push(...await sdk.threads.list({threadIds:ids.slice(i,i+200),limit:200}));
  }
  return [...new Map(rows.map(({id,environmentId,status}) => [id,{id,environmentId,status}])).values()];
}

type TaskSummary = {publicId:string;title:string;status:string;body?:string};
export function formatTaskOutput(tasks: TaskSummary | TaskSummary[], argv:string[]) {
  if (argv.includes('--plain') && !argv.includes('--json')) {
    if (Array.isArray(tasks)) return tasks.map(t => `${t.publicId} [${t.status}] ${t.title}`).join('\n');
    return `# ${tasks.publicId}: ${tasks.title}\nStatus: ${tasks.status}\n${tasks.body ?? ''}`;
  }
  return JSON.stringify(tasks);
}
