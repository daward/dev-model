import {mkdirSync,cpSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const dest='.research-package';
rmSync(dest,{recursive:true,force:true});mkdirSync(dest,{recursive:true});
for(const path of ['dist/model.js','dist/ui/configuration.js','dist/ui/activity.js','research/tools.mjs','research/mcp.mjs','research/worker.mjs','research/bounded.mjs','research/http.mjs']){
 const dir=path.slice(0,path.lastIndexOf('/'));mkdirSync(dest+'/'+dir,{recursive:true});cpSync(path,dest+'/'+path);
}
const p=JSON.parse(readFileSync('package.json','utf8'));writeFileSync(dest+'/package.json',JSON.stringify({private:true,type:'module',dependencies:p.dependencies}));
execFileSync('npm',['install','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{cwd:dest,stdio:'inherit'});
