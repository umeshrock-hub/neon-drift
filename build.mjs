// Builds the production game: minifies src/game.js and inlines it into one index.html
// (one small file = fastest possible load). Output: ./index.html and ./dist/index.html
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { minify } from 'terser';

const html = readFileSync('src/index.html', 'utf8');
const js = readFileSync('src/game.js', 'utf8');

const { code } = await minify(js, { compress: { passes: 2 }, mangle: true, format: { comments: false } });

const tag = '<script src="game.js"></script>';
if (!html.includes(tag)) throw new Error('game.js script tag not found in src/index.html');
const page = html
  .replace(/<!--[\s\S]*?-->\n?/g, '')
  .replace(tag, () => '<script>' + code + '</script>');

mkdirSync('dist', { recursive: true });
writeFileSync('index.html', page);
writeFileSync('dist/index.html', page);

// site/ = exactly the public files, for Netlify (or any static host)
mkdirSync('site', { recursive: true });
writeFileSync('site/index.html', page);
for (const f of ['privacy.html', 'terms.html', 'support.html', 'pages.css']) copyFileSync(f, 'site/' + f);

const kb = n => (n / 1024).toFixed(1) + ' KB';
console.log('source JS:', kb(Buffer.byteLength(js)), '-> minified:', kb(Buffer.byteLength(code)));
console.log('index.html:', kb(Buffer.byteLength(page)));
