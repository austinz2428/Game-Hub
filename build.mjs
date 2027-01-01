// Builds the hub and its four games into dist/. With --dev the games keep their testing hooks and it goes to .test-site/.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const dev = process.argv.includes('--dev'), out = dev ? '.test-site' : 'dist';
rmSync(out, { recursive: true, force: true });

// Two people can only play soccer together when both have the same rules of play, so each copy knows which ones it has
const rules = createHash('sha256'); for (const dir of ['games/football/js', 'shared']) for (const f of readdirSync(dir).sort()) rules.update(readFileSync(`${dir}/${f}`));
const BUILD = JSON.stringify(rules.digest('hex').slice(0, 12));

const asText = { // import css from './x.css?text': styles for inside the account window's shadow root
  name: 'as-text',
  setup: (b) => {
    b.onResolve({ filter: /\.css\?text$/ }, ({ path: p, resolveDir }) => ({ path: path.join(resolveDir, p.slice(0, -5)), namespace: 'text' }));
    b.onLoad({ filter: /./, namespace: 'text' }, async ({ path: p }) => ({ contents: await readFile(p, 'utf8'), loader: 'text' }));
  },
};
const bundle = (entry, dir, more = {}) => build({
  entryPoints: [entry], outdir: `${out}${dir}`, entryNames: 'main', assetNames: 'assets/[name]-[hash]', publicPath: '.',
  bundle: true, format: 'esm', target: ['chrome111', 'firefox115', 'safari16.4'], minify: !dev, legalComments: 'none', logLevel: 'warning',
  loader: { '.bin': 'file', '.webp': 'file', '.woff2': 'file', '.woff': 'file' }, define: { DEV: String(dev), BUILD }, plugins: [asText], ...more,
});
const copy = (from, to, names) => { mkdirSync(`${out}${to}`, { recursive: true }); for (const n of names) cpSync(`${from}/${n}`, `${out}${to}/${n}`, { recursive: true }); };

await Promise.all([
  bundle('', '/', { entryPoints: { main: 'site/main.js', settings: 'site/settings.js' }, entryNames: '[name]', chunkNames: 'assets/[name]-[hash]', splitting: true, publicPath: '/' }),
  bundle('games/pool/main.js', '/play/pool'),
  bundle('games/waves/js/main.js', '/play/waves'),
  bundle('games/football/js/main.js', '/play/football'),
  bundle('games/chess/src/main.js', '/play/chess'),
  bundle('games/chess/src/worker.js', '/play/chess', { entryNames: 'worker', format: 'iife' }),
]);
copy('site', '', ['index.html', '404.html', '_headers', 'photo', 'account', 'vendor']);
cpSync('assets/logo.svg', `${out}/favicon.svg`);
// The picture that goes with a shared link needs the site's full address, so it is only there once SITE is filled in
const [, address] = /^SITE = "([^"]+?)\/?"/m.exec(readFileSync('wrangler.toml', 'utf8')) || [];
if (address) {
  cpSync('assets/social-preview.jpg', `${out}/social-preview.jpg`);
  const page = readFileSync(`${out}/index.html`, 'utf8');
  writeFileSync(`${out}/index.html`, page.replace('</title>', `</title>\n<meta property="og:title" content="Game Hub">\n<meta property="og:url" content="${address}/">\n<meta property="og:image" content="${address}/social-preview.jpg">\n<meta name="twitter:card" content="summary_large_image">`));
}
copy('games/pool', '/play/pool', ['index.html', 'style.css', 'fonts', 'vendor', 'assets', 'LICENSE']);
copy('games/waves', '/play/waves', ['index.html', 'styles.css', 'favicon.svg', 'fonts', 'assets']);
copy('games/football', '/play/football', ['index.html', 'styles.css', 'favicon.svg', 'fonts', 'assets']);
copy('games/chess', '/play/chess', ['index.html']);
