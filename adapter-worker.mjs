import { parentPort, workerData } from 'node:worker_threads';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const methods = ['readBoard', 'findTask', 'updateTask', 'createTask', 'handoff', 'runCheck', 'cli',
  'saveRecord', 'createRecord', 'prepareArticle', 'verifiedSource'];
const api = await import(pathToFileURL(workerData.entry).href);
if (api.ROOT !== path.dirname(path.dirname(workerData.entry)) || !api.MODULES || typeof api.MODULES !== 'object' ||
    Array.isArray(api.MODULES) || !Object.values(api.MODULES).every(name => typeof name === 'string') ||
    methods.some(name => typeof api[name] !== 'function')) {
  throw new Error('The planning adapter does not provide the required operations for this folder.');
}
if (api.ARTICLE_MODULES !== undefined && (!Array.isArray(api.ARTICLE_MODULES) ||
    !api.ARTICLE_MODULES.every(key => typeof key === 'string' && Object.hasOwn(api.MODULES, key)))) {
  throw new Error('Invalid article modules in the planning adapter.');
}
if (typeof api.formatCliResult === 'function') methods.push('formatCliResult');
parentPort.on('message', async ({id, method, args}) => {
  try {
    if (!methods.includes(method)) throw new Error('Unsupported adapter operation.');
    const value = await api[method](...args);
    parentPort.postMessage({id, value});
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    parentPort.postMessage({id, error: {name:error.name, message:error.message, stack:error.stack, code:error.code}});
  }
});
parentPort.postMessage({id:0, value:{
  ROOT:api.ROOT, MODULES:api.MODULES, ARTICLE_MODULES:api.ARTICLE_MODULES, methods
}});
