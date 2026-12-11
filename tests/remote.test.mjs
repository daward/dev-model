import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handle,handler} from '../research/http.mjs';
import {bounded} from '../research/bounded.mjs';
const token='a'.repeat(64),url='https://example.test/mcp/'+token;
const rpc=(method,params={},id=1)=>({jsonrpc:'2.0',id,method,params});
const req=(body,path=url,headers={})=>new Request(path,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...headers},body:JSON.stringify(body)});
test('stateless remote MCP initialize, list and call',async()=>{
 const opts={accessToken:token};
 const init=await handle(req(rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}})),opts);assert.equal(init.status,200);assert.equal((await init.json()).result.serverInfo.name,'continuous-alignment-research');
 const list=await handle(req(rpc('tools/list')),opts);assert.equal(list.status,200);assert.deepEqual((await list.json()).result.tools.map(t=>t.name).sort(),['describe_model','research_json']);
 const call=await handle(req(rpc('tools/call',{name:'research_json',arguments:{request_json:JSON.stringify({operation:'run_experiment',arguments:{size:20,runs:1,people:5,environment:{CG:.7,density:0},scenarios:[{name:'CA',capability:'CA'}]}})}})),opts);
 assert.equal(call.status,200);const out=(await call.json()).result;assert.notEqual(out.isError,true);assert.equal(JSON.parse(out.content[0].text).results[0].completed,1);
});
test('access and request limits',async()=>{
 const o={accessToken:token};assert.equal((await handle(req(rpc('tools/list'),'https://example.test/mcp/wrong'),o)).status,404);
 assert.equal((await handle(req(rpc('tools/list'),url,{origin:'https://evil.test'}),o)).status,403);
 assert.equal((await handle(req({x:'x'.repeat(40000)}),o)).status,413);
 assert.equal((await handle(req([rpc('tools/list'),rpc('tools/list')]),o)).status,400);
 assert.equal((await handle(new Request(url),o)).status,405);
});
test('hard worker timeout interrupts synchronous code',async()=>{
 const workerUrl=new URL('data:text/javascript,while(true){}');await assert.rejects(bounded('describe_model',{}, {timeout:50,workerUrl}),/time limit/);
});
test('Lambda adapter handles stateless JSON response',async()=>{
 const old=process.env.MCP_ACCESS_TOKEN;process.env.MCP_ACCESS_TOKEN=token;
 try{const r=await handler({rawPath:'/mcp/'+token,headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},requestContext:{http:{method:'POST'}},body:JSON.stringify(rpc('tools/list'))});assert.equal(r.statusCode,200);assert.equal(JSON.parse(r.body).result.tools.length,2);}finally{if(old===undefined)delete process.env.MCP_ACCESS_TOKEN;else process.env.MCP_ACCESS_TOKEN=old;}
});

test('IAM deployment probe exercises deployed tool and cannot be reached by API Gateway',async()=>{
 const old=process.env.MCP_ACCESS_TOKEN;process.env.MCP_ACCESS_TOKEN=token;
 try{assert.deepEqual(await handler({deploymentProbe:true}),{ok:true,tools:2,completed:1});
 const r=await handler({deploymentProbe:true,requestContext:{http:{method:'POST'}},rawPath:'/mcp/wrong',body:'{}'});assert.equal(r.statusCode,404);}
 finally{if(old===undefined)delete process.env.MCP_ACCESS_TOKEN;else process.env.MCP_ACCESS_TOKEN=old;}
});

test('stable JSON entry point over remote MCP',async()=>{
 const r=await handle(req(rpc('tools/call',{name:'research_json',arguments:{request_json:JSON.stringify({operation:'run_experiment',arguments:{size:20,runs:1,people:5,environment:{CG:.7,density:0,decay_external_I:0,decay_external_F:0,decay_internal_I:0,decay_internal_F:0},scenarios:[{name:'review',review_cost:2}]}})}})),{accessToken:token});
 const out=(await r.json()).result;assert.notEqual(out.isError,true);assert.equal(JSON.parse(out.content[0].text).results[0].config.fDB,2);
});
