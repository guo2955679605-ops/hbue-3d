import fs from 'fs';
import path from 'path';
import * as esbuild from 'esbuild';

const root = process.cwd();
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });

const jsRes = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
});

const cssRes = await esbuild.build({
  entryPoints: [path.join(root, 'src/style.css')],
  bundle: true,
  minify: true,
  write: false,
});

const jsCode = jsRes.outputFiles[0].text;
const cssCode = cssRes.outputFiles[0].text;
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');

html = html.replace('<link rel="stylesheet" href="/src/style.css" />', () => `<style>${cssCode}</style>`);
html = html.replace('<script type="module" src="/src/main.js"></script>', () => `<script>${jsCode}</script>`);

const outPath = path.join(root, 'dist/index.html');
fs.writeFileSync(outPath, html, 'utf-8');

const docsDir = path.join(root, 'docs');
fs.mkdirSync(docsDir, { recursive: true });
fs.writeFileSync(path.join(docsDir, 'index.html'), html, 'utf-8');
fs.writeFileSync(path.join(docsDir, '.nojekyll'), '', 'utf-8');

const bgmSrc = path.join(root, 'assets/bgm.mp3');
if (fs.existsSync(bgmSrc)) {
  fs.copyFileSync(bgmSrc, path.join(root, 'dist/bgm.mp3'));
  fs.copyFileSync(bgmSrc, path.join(docsDir, 'bgm.mp3'));
}

console.log(`Built ${outPath} & docs/index.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
