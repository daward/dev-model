import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
for (const file of ['index.html', 'style.css']) copyFileSync('ui/' + file, 'dist/' + file);
