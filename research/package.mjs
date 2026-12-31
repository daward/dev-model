import {mkdirSync,cpSync,rmSync,writeFileSync,readFileSync,existsSync,mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const dest=resolve('.research-package');
rmSync(dest,{recursive:true,force:true});mkdirSync(dest,{recursive:true});
for(const path of ['dist/model.js','dist/ui/configuration.js','dist/ui/parameter-definitions.js','dist/ui/activity.js','research/tools.mjs','research/mcp.mjs','research/worker.mjs','research/bounded.mjs','research/http.mjs']){
 const dir=path.slice(0,path.lastIndexOf('/'));mkdirSync(join(dest,dir),{recursive:true});cpSync(path,join(dest,path));
}
cpSync('dist/model',join(dest,'dist/model'),{recursive:true});
const p=JSON.parse(readFileSync('package.json','utf8'));writeFileSync(join(dest,'package.json'),JSON.stringify({private:true,type:'module',version:p.version,dependencies:p.dependencies}));
if(existsSync('package-lock.json')){
 // Preserve the original lockfile and let npm reconcile the reduced manifest.
 cpSync('package-lock.json',join(dest,'package-lock.json'));
}
const npmArgs=['install','--prefix',dest,'--omit=dev','--ignore-scripts','--no-audit','--no-fund','--workspaces=false'];
// npm scripts provide npm_execpath; use Node directly, avoiding Windows .cmd spawning.
if(process.env.npm_execpath)execFileSync(process.execPath,[process.env.npm_execpath,...npmArgs],{cwd:dest,stdio:'inherit'});
else if(process.platform==='win32')throw Error('Run npm run package:research on Windows');
else execFileSync('npm',npmArgs,{cwd:dest,stdio:'inherit'});
// Test in an isolated directory outside the repo: parent node_modules must not mask missing dependencies.
const isolated=mkdtempSync(join(tmpdir(),'ca-mcp-package-'));
try{
 if(!existsSync(join(dest,'node_modules','@modelcontextprotocol','sdk','package.json')))throw Error('MCP SDK missing in deployment artifact');
 cpSync(dest,isolated,{recursive:true});
 execFileSync(process.execPath,['--input-type=module','-e',`import {handler} from './research/http.mjs'; const token='a'.repeat(64); process.env.MCP_ACCESS_TOKEN=token; const r=await handler({rawPath:'/mcp/'+token,headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},requestContext:{http:{method:'POST'}},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})}); if(r.statusCode!==200||!JSON.parse(r.body).result?.tools?.some(t=>t.name==='research_json'&&t.inputSchema?.properties?.request_json?.type==='string'))throw Error('Artifact MCP smoke test failed'); console.log('Isolated Lambda artifact smoke test passed');`],{cwd:isolated,stdio:'inherit'});
}finally{rmSync(isolated,{recursive:true,force:true});}

