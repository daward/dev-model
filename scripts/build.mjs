import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, cpSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
mkdirSync('dist', { recursive: true });
const hash=createHash('sha256');
const inputs=['dist/model.js',...readdirSync('dist/ui',{recursive:true}).filter(f=>f.endsWith('.js')).sort().map(f=>'dist/ui/'+f),'ui/index.html','ui/style.css'];
for(const f of inputs)hash.update(f).update(readFileSync(f));
const version=hash.digest('hex').slice(0,16);
const root='dist/assets/'+version;
rmSync('dist/assets',{recursive:true,force:true});
mkdirSync(root,{recursive:true});
copyFileSync('dist/model.js',root+'/model.js');
cpSync('dist/ui',root+'/ui',{recursive:true});
copyFileSync('ui/style.css',root+'/style.css');
const html=readFileSync('ui/index.html','utf8').replace(/\.\/ui\/main\.js(?:\?[^"]*)?/,'./assets/'+version+'/ui/main.js').replace('./style.css','./assets/'+version+'/style.css');
writeFileSync('dist/index.html',html);
copyFileSync('ui/style.css','dist/style.css');

await import('./release-panic-report.mjs');

await import('./illusion-of-progress-report.mjs');

await import('./economics-of-listening-report.mjs');

await import('./when-waterfall-wins-report.mjs');
