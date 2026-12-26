import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join,relative } from 'node:path';

// Every compiled runtime module must participate in cache and evidence identity.
export function engineFiles(dist = 'dist') {
 return [join(dist,'model.js'),...readdirSync(join(dist,'model'),{recursive:true})
  .filter(f=>f.endsWith('.js')).sort().map(f=>join(dist,'model',f))];
}
export function engineHash(dist = 'dist') {
 const hash=createHash('sha256');
 for(const f of engineFiles(dist))hash.update(relative(dist,f).replaceAll('\\','/')).update('\0').update(readFileSync(f)).update('\0');
 return hash.digest('hex');
}
