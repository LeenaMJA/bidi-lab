// Independent of the demo site. Package only toolbar assets and local code.
import { copyFile, mkdir } from 'node:fs/promises';
const out = 'outputs/extension/';
await mkdir(out, { recursive: true });
for (const file of ['popup.html', 'popup.css', 'manifest.json', 'icon16.png', 'icon32.png', 'icon48.png', 'icon128.png'])
  await copyFile('extension/' + file, out + file);
for (const file of ['popup.js', 'scan.js', 'direction.js'])
  await copyFile(new URL(file, import.meta.url), out + file);
for (const file of ['logo.svg', 'display.css']) await copyFile('public/' + file, out + file);
for (const [family, subset, name] of [
  ['inter', 'latin', 'inter'], ['newsreader', 'latin', 'newsreader'], ['noto-sans-arabic', 'arabic', 'arabic'],
]) {
  const base = 'node_modules/@fontsource-variable/' + family;
  await copyFile(base + '/LICENSE', out + name + '-LICENSE.txt');
  for (const style of family === 'newsreader' ? ['normal', 'italic'] : ['normal']) {
    await copyFile(base + '/files/' + family + '-' + subset + '-wght-' + style + '.woff2',
      out + name + (style === 'normal' ? '' : '-italic') + '.woff2');
  }
}
