import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/server.js.map', import.meta.url);
const map = JSON.parse(readFileSync(file, 'utf8'));
// BB 0.51 names its generated Zod locale module after the absolute build directory.
map.sources = map.sources.map(source => source.replace(
  /^bb-zod-locale-stub:.*[/\\]node_modules[/\\]zod[/\\]/,
  'bb-zod-locale-stub:zod/',
));
writeFileSync(file, JSON.stringify(map) + '\n');
