// Rebuilds www/offline.html with app.css, offline.js and the logo inlined.
// The app may show the offline page with the portal's address as its base, so it must not load other files.
import fs from 'node:fs';
const w = new URL('../www/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, w));
let h = read('offline.html').toString();
h = h.replace(/<style>[\s\S]*?<\/style>/, () => '<style>' + read('app.css') + '</style>');
h = h.replace(/<script>[\s\S]*?<\/script>/, () => '<script>\n' + read('offline.js') + '</script>');
h = h.replace(/src="data:image\/png;base64,[^"]*"/, () => 'src="data:image/png;base64,' + read('img/logo.png').toString('base64') + '"');
fs.writeFileSync(new URL('offline.html', w), h);
console.log('www/offline.html rebuilt');
