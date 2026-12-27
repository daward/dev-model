// Small, human/agent-readable inventory; no simulations and no raw telemetry output.
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {unpackResult} from './compact-report-results.mjs';
const dir=process.argv[2]??'report-results';
const manifest=JSON.parse(readFileSync(join(dir,'manifest.json'),'utf8'));
console.log('Model '+manifest.modelVersion+' · source '+(manifest.sourceCommit??manifest.localSourceHash).slice(0,12));
let bytes=0;
for(const name of Object.keys(manifest.files)){
 const path=join(dir,name),size=statSync(path).size;
 const d=unpackResult(JSON.parse(readFileSync(path,'utf8')));
 bytes+=size;
 const count=d.provenance?.simulations??d.rows?.length;
 console.log(name+' · '+size.toLocaleString('en-US')+' bytes · '+(count??'unknown')+' simulations');
}
console.log('Total results: '+bytes.toLocaleString('en-US')+' bytes (excluding manifest).');
