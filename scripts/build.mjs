import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, cpSync, rmSync } from 'node:fs';
import {execFileSync} from 'node:child_process';
import { createHash } from 'node:crypto';
import {engineFiles,engineHash} from './engine-provenance.mjs';
import {readEvidence,names as results} from './report-evidence.mjs';
import {reportTitles} from '../ui/reports/report-titles.js';
mkdirSync('dist', { recursive: true });
const hash=createHash('sha256');
const inputs=[...engineFiles(),...readdirSync('dist/ui',{recursive:true}).filter(f=>f.endsWith('.js')).sort().map(f=>'dist/ui/'+f),'ui/index.html','ui/style.css'];
for(const f of inputs)hash.update(f).update(readFileSync(f));
const version=hash.digest('hex').slice(0,16);
const root='dist/assets/'+version;
rmSync('dist/assets',{recursive:true,force:true});
mkdirSync(root,{recursive:true});
copyFileSync('dist/model.js',root+'/model.js');
cpSync('dist/model',root+'/model',{recursive:true});
cpSync('dist/ui',root+'/ui',{recursive:true});
copyFileSync('ui/style.css',root+'/style.css');
const modelVersion=JSON.parse(readFileSync('package.json','utf8')).version;
const sourceCommit=process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const provenance={modelVersion,sourceCommit,engineHash:engineHash(),generatedAt:new Date().toISOString()};
const html=readFileSync('ui/index.html','utf8').replace(/\.\/ui\/main\.js(?:\?[^"]*)?/,'./assets/'+version+'/ui/main.js').replace('./style.css','./assets/'+version+'/style.css').replaceAll('__MODEL_VERSION__','v'+modelVersion).replaceAll('__SOURCE_COMMIT__',sourceCommit);

if(process.argv.includes('--regenerate')||process.argv.includes('--save-results'))throw Error('Use npm run validate:full, then npm run refresh:reports. Presentation builds never generate experiments.');
// Reports are archived evidence, not simulations of the newest engine. Preserve their original provenance.
const {manifest:saved,data}=readEvidence('report-results',{current:false});
const reportIndexSource=data['economics-of-batching'].provenance;
const reportVersions=[...new Set(results.filter(n=>n!=='default-experiment').map(n=>(saved.sources?.[n]??saved).modelVersion))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
const reportVersion='Report evidence: '+(reportVersions.length>1?'mixed model versions ':'model ')+reportVersions.map(v=>'v'+v).join(', ')+' · Live playground: v'+modelVersion;
const stamp=s=>s.replaceAll('__MODEL_VERSION__',reportVersion).replaceAll('__SOURCE_COMMIT__',sourceCommit).replaceAll('<a href="https://github.com/daward/dev-model/commit/__EXPERIMENT_COMMIT__">Experiment revision</a>',saved.sourceCommit?'<a href="https://github.com/daward/dev-model/commit/'+saved.sourceCommit+'">Experiment revision</a>':'Local evidence source '+saved.localSourceHash.slice(0,12)).replaceAll('__GENERATED_DATE__',reportIndexSource.generatedAt.slice(0,10));
if(saved.modelVersion===modelVersion&&saved.engineHash!==provenance.engineHash)throw Error('Saved results do not match compiled engine of the same version.');
mkdirSync('dist/reports',{recursive:true});
for(const name of results){
 const dest=(name==='default-experiment'?root:'dist/reports')+'/'+name+'.json';
 const source=saved.sources?.[name]??saved;
 writeFileSync(dest,JSON.stringify(name==='default-experiment'?{...data[name],provenance:{modelVersion:source.modelVersion,sourceCommit:source.sourceCommit,engineHash:source.engineHash}}:data[name]));
}
console.log('Reused checked-in results from '+(saved.sourceCommit??saved.localSourceHash).slice(0,12)+'; zero simulations.');
writeFileSync('dist/playground.html',html);
mkdirSync('dist/playground',{recursive:true});
copyFileSync('ui/playground-redirect.html','dist/playground/index.html');
writeFileSync('dist/index.html',stamp(readFileSync('ui/home.html','utf8').replace('./style.css','./assets/'+version+'/style.css')));
copyFileSync('ui/style.css','dist/style.css');


mkdirSync('dist/reports',{recursive:true});
cpSync('ui/reports','dist/reports',{recursive:true});
let reportIndex=stamp(readFileSync('ui/reports/index.html','utf8'));
for(const [name,titles] of Object.entries(reportTitles))reportIndex=reportIndex.replaceAll('__SLIDES_'+name+'__',String(titles.length));
writeFileSync('dist/reports/index.html',reportIndex);
// Keep the original generation date and source revision on reused experiments.
for(const name of results.filter(n=>n!=='default-experiment'&&n!=='release-panic-audit')){
 const d=JSON.parse(readFileSync('dist/reports/'+name+'.json','utf8'));
 const p=d.provenance;
 const viewer={'release-panic':'viewer.js','illusion-of-progress':'progress-viewer.js','economics-of-listening':'listening-viewer.js','when-waterfall-wins':'waterfall-viewer.js','economics-of-batching':'batching-viewer.js'}[name];
 const js='dist/reports/'+viewer;
 const viewerSource=readFileSync(js,'utf8');
 writeFileSync(js,p.sourceCommit?viewerSource.replaceAll('https://github.com/daward/dev-model/blob/main/scripts/','https://github.com/daward/dev-model/blob/'+p.sourceCommit+'/scripts/'):viewerSource.replace(/<a href="https:\/\/github\.com\/daward\/dev-model\/blob\/main\/scripts\/([^"]+)">([^<]+)<\/a>/g,'$2 (local: scripts/$1)'));
 const detection=name==='economics-of-listening';
 const evidenceCount=detection&&p.modelVersion==='0.30.0'?'720 simulations (576 baseline + 144 supplemental)':p.simulations+' simulations';
 const supplementalSource=name==='release-panic'&&d.permissiveProvenance?' · Permissive control v'+d.permissiveProvenance.modelVersion+' (<a href="https://github.com/daward/dev-model/commit/'+d.permissiveProvenance.sourceCommit+'">source '+d.permissiveProvenance.sourceCommit.slice(0,7)+'</a>)':detection&&!d.effectiveness?' · <a href="https://github.com/daward/dev-model/commit/779a16c6af4e7e70154a3574896f048d24ad2c4b">Supplemental evidence source 779a16c</a>':'';
 const reproduction=detection&&!d.effectiveness?'https://github.com/daward/dev-model/blob/9edb55ce1db1729c27ffe9214775ee6f7498f0bd/ui/reports/detection-reproduction.md':p.reproduction;
 const footer='<footer class="report-provenance">Model v'+p.modelVersion+' · '+(['0.30.0','0.31.0','0.31.1','0.31.2'].includes(p.modelVersion)?'Scheduled detection · On-demand: economic prioritization':name==='economics-of-listening'?'On-demand: repeated economic timing':'Scheduled detection · On-demand: repeated economic timing')+' · '+(['release-panic','when-waterfall-wins'].includes(name)?'Strict release and permissive controls':'Strict release')+' · '+evidenceCount+' · '+(detection?'Baseline generated ':'Generated ')+p.generatedAt.slice(0,10)+' UTC · '+(p.sourceCommit?'<a href="https://github.com/daward/dev-model/commit/'+p.sourceCommit+'">Experiment source '+p.sourceCommit.slice(0,7)+'</a>':'Local evidence source '+p.localSourceHash.slice(0,12))+supplementalSource+' · <a href="https://github.com/daward/dev-model/commit/'+sourceCommit+'">Website revision '+sourceCommit.slice(0,7)+'</a> · '+(p.sourceCommit?'<a href="'+reproduction+'">Reproduce</a>':'Reproduce: '+reproduction)+'</footer>';
 const html='dist/reports/'+name+'.html';writeFileSync(html,readFileSync(html,'utf8').replace('</main>',footer+'</main>'));
}


