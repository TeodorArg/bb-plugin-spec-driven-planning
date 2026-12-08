import path from 'node:path';
import type { BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import { host as en } from './locales/en/host.ts';
import { host as ru } from './locales/ru/host.ts';

const connectionsKey = 'projectConnections';
const labelsKey = 'settingsLabelsRussian';
const navigationKey = 'navigationSources';

export async function defineBoardSettings(bb: BbPluginApi, canReload = () => true) {
  // BB fixes native field labels when the plugin loads. Remember the language for
  // the language checkbox itself, whose value is only available after definition.
  const previousLanguage = await bb.storage.kv.get<boolean>(labelsKey) === true;
  const language = bb.settings.define({
    showRussian: {type:'boolean', default:false, label:(previousLanguage ? ru : en).language},
  });
  const {showRussian} = await language.get();
  let currentLocale = showRussian;
  const text = showRussian ? ru : en;
  const native = bb.settings.define({
    planningRoot: {
      type:'string', default:'', label:text.root, description:text.rootHelp,
      experimental_schema:z.string().refine(value=>!value || path.isAbsolute(value),text.pathError),
    },
    projectOperations: {type:'boolean',default:false,label:text.operations,description:text.operationsHelp},
  });

  // Keep the old descriptor for one load so the SDK can read its persisted value.
  // From the next load onward, the project picker owns these rows in plugin storage.
  const migrate = (await bb.storage.kv.get<string>(connectionsKey)) === undefined;
  if (migrate) {
    const legacy = bb.settings.define({
      additionalSources: {type:'string', default:'', label:text.previous},
    });
    const {additionalSources} = await legacy.get();
    await bb.storage.kv.set(connectionsKey, additionalSources);
  }
  let disposed = false;
  let reloadRequested = false;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  function refreshIfNeeded() {
    if (!reloadRequested || !canReload() || disposed || scheduled) return;
    scheduled = setTimeout(() => {
      scheduled = undefined;
      if (!disposed && canReload()) void bb.sdk.plugins.reload({pluginId:bb.pluginId}).catch(error=>bb.log.error(String(error)));
    }, 0);
  }
  function refreshLabels() {
    reloadRequested = true;
    refreshIfNeeded();
  }
  if (previousLanguage !== showRussian) await bb.storage.kv.set(labelsKey,showRussian);
  if (migrate || previousLanguage !== showRussian) {
    // The candidate has to finish binding before it can request its own reload.
    bb.background.service('refresh-settings-form', {start() { refreshLabels(); }});
  }
  language.onChange((next, previous) => {
    if (next.showRussian === previous.showRussian) return;
    currentLocale = next.showRussian;
    void bb.storage.kv.set(labelsKey,next.showRussian).then(refreshLabels).catch(error=>bb.log.error(String(error)));
  });
  bb.onDispose(() => { disposed = true; clearTimeout(scheduled); });
  return {
    native,
    text: () => currentLocale ? ru : en,
    refreshIfNeeded,
    async get() {
      const [settings, locale, additionalSources, navigationSources] = await Promise.all([
        native.get(), language.get(), bb.storage.kv.get<string>(connectionsKey), bb.storage.kv.get<string[]>(navigationKey),
      ]);
      return {...settings,...locale,additionalSources:additionalSources ?? '',navigationSources:navigationSources ?? []};
    },
    async experimental_set({additionalSources,navigationSources}:{additionalSources:string;navigationSources?:string[]}) {
      const previousNavigation=await bb.storage.kv.get<string[]>(navigationKey) ?? [];
      await bb.storage.kv.set(connectionsKey,additionalSources);
      if (navigationSources) await bb.storage.kv.set(navigationKey,navigationSources);
      bb.realtime.publish('sources-changed',{});
      bb.realtime.publish('planning-changed',{});
      if (navigationSources && JSON.stringify(previousNavigation)!==JSON.stringify(navigationSources)) refreshLabels();
    },
  };
}
