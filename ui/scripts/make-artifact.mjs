// Build a single-page artifact: inline app.js and app.css into one HTML file
// (no <html>/<head>/<body> wrapper), next to fluidnet.wasm and fluids/*.bin.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] ?? path.join(ui, 'artifact');
fs.mkdirSync(path.join(out, 'fluids'), { recursive: true });
const js = fs.readFileSync(path.join(ui, 'dist/app.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(path.join(ui, 'dist/app.css'), 'utf8');
const html = `<title>fluidnet</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='12' fill='%23191919'/><g transform='translate(6 6) scale(.8125)'><path fill='%23d4d4d4' d='M2 4H62V11L27 25L2 13ZM2 60H62V53L27 39L2 51Z'/><path fill='%23ff5a1f' d='M8 29H49L58 32L49 35H8Z'/></g></svg>">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@125,800&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap">
<style>${css}</style>
<div id="root"></div>
<script type="module">${js}</script>
`;
fs.writeFileSync(path.join(out, 'fluidnet.html'), html);
fs.copyFileSync(path.join(ui, 'public/fluidnet.wasm'), path.join(out, 'fluidnet.wasm'));
for (const f of fs.readdirSync(path.join(ui, 'public/fluids'))) fs.copyFileSync(path.join(ui, 'public/fluids', f), path.join(out, 'fluids', f));
console.log('artifact written to', out, (html.length / 1024).toFixed(0), 'KB html');
