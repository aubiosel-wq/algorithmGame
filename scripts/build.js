import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { worlds } from '../game/curriculum.js';

const root = new URL('../', import.meta.url);
const load = (path, encoding) => readFile(new URL(path, root), encoding);
const modules = ['curriculum', 'engine', 'icons', 'app'];
const media = [...worlds.map((world) => world.art + '.jpg'), 'scout.png'];

const [shell, css, sources, files] = await Promise.all([
  load('index.html', 'utf8'),
  load('styles.css', 'utf8'),
  Promise.all(modules.map((name) => load('game/' + name + '.js', 'utf8'))),
  Promise.all(media.map(async (name) => {
    const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const base64 = await load('assets/' + name, 'base64');
    return [name, 'data:' + type + ';base64,' + base64];
  })),
]);

const art = Object.fromEntries(files);
const source = [
  '"use strict";',
  'const embeddedArt = ' + JSON.stringify(art) + ';',
  'const asset = (name) => embeddedArt[name];',
  ...sources.map((module) => module.replace(/^import\s+[\s\S]*?;\n/gm, '').replace(/^export\s+/gm, '')),
].join('\n\n');

new Script(source, { filename: 'algo-odyssey.js' });

const page = shell
  .replace('href="assets/scout.png"', 'href="' + art['scout.png'] + '"')
  .replace(/  <link rel="preload"[^\n]*\n/, '')
  .replace('  <link rel="stylesheet" href="styles.css">', () => '  <style>\n' + css + '\n  </style>')
  .replace('  <script src="game/app.js" type="module"></script>\n', '')
  .replace('</body>', () => '  <script>\n' + source.replace(/<\/script/gi, '<\\/script') + '\n  </script>\n</body>');

await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/algo-odyssey.html', root), page);
console.log('Built dist/algo-odyssey.html');
