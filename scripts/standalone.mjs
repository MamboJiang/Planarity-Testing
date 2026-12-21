// Optional packaging for sharing a single offline file. Opening browser/index.html
// directly needs no build or Node installation.
import { readFileSync, writeFileSync } from 'node:fs';
const read = file => readFileSync(new URL('../browser/' + file, import.meta.url), 'utf8');
const template = read('index.html');
const page = template
  .replace(/<link rel="stylesheet" href="(.+?\.css)">/g, (_, file) => '<style>\n' + read(file) + '</style>')
  .replace(/  <script defer src="(.+?\.js)"><\/script>\n/g, '')
  .replace('</body>', () => {
    const scripts = [...template.matchAll(/<script defer src="(.+?\.js)"><\/script>/g)];
    return '<!--\n' + read('NOTICE-planarity.txt') + '\n-->\n' +
      scripts.map(([, file]) => '<script>\n' + read(file) + '</script>').join('\n') + '\n</body>';
  });
writeFileSync(process.argv[2] || 'Planarity-Inspector.html', page);
