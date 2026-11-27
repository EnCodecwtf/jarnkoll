// Kopierar webbappen till www/ (används av GitHub Pages och Android-appen).
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const files = ['index.html', 'styles.css', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'privacypolicy.html', 'js'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of files) cpSync(f, 'www/' + f, { recursive: true });
console.log('www/ byggd');
