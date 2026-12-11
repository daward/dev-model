import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {createServer} from './mcp.mjs';
import {bounded} from './bounded.mjs';
import {timingSafeEqual} from 'node:crypto';
const json=(status,message)=>new Response(JSON.stringify({error:message}),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const MAX_BODY=32768;
function matches(a,b){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
export async function handle(request,{accessToken=process.env.MCP_ACCESS_TOKEN,execute=bounded}={}){
 const path=new URL(request.url).pathname;
 // A private pilot uses an unguessable path token. It is a bearer credential, not OAuth.
 if(!accessToken||accessToken.length<32)return json(503,'Server access is not configured.');
 if(!matches(path,'/mcp/'+accessToken))return json(404,'Not found');
 if(request.headers.has('origin'))return json(403,'Browser-origin requests are not supported.');
 if(request.method==='GET'||request.method==='DELETE')return new Response(null,{status:405,headers:{allow:'POST'}});
 if(request.method!=='POST')return json(405,'Method not allowed');
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))return json(415,'Expected application/json');
 if(Number(request.headers.get('content-length')??0)>MAX_BODY)return json(413,'Request too large');
 let bytes=0,parts=[];const reader=request.body?.getReader();
 if(reader){try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BODY){await reader.cancel();return json(413,'Request too large');}parts.push(Buffer.from(value));}}catch{return json(400,'Invalid request body');}}
 let body;try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{return json(400,'Invalid JSON');}
 if(!body||typeof body!=='object'||Array.isArray(body))return json(400,'One JSON-RPC message per request is supported.');
 const server=createServer(execute),transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
 try{await server.connect(transport);const response=await transport.handleRequest(request,{parsedBody:body});const data=await response.arrayBuffer();return new Response(data.byteLength?data:null,{status:response.status,headers:response.headers});}
 finally{await server.close();}
}
export async function handler(event){
 // Direct IAM-authorized deployment probe only. API Gateway always supplies requestContext.
 if(event.deploymentProbe===true&&!event.requestContext){
  const token=process.env.MCP_ACCESS_TOKEN;
  if(!token||token.length<32)throw Error('Access token not configured');
  const call=async(method,params={})=>{
   const r=await handle(new Request('https://mcp.invalid/mcp/'+token,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));
   if(r.status!==200)throw Error('Probe HTTP '+r.status);
   const j=await r.json();if(j.error||j.result?.isError)throw Error('Probe MCP failure');return j.result;
  };
  const list=await call('tools/list');
  const run=await call('tools/call',{name:'research_json',arguments:{request_json:JSON.stringify({operation:'run_experiment',arguments:{size:20,people:5,runs:1,environment:{CG:.7,density:0,decay_external_I:0,decay_external_F:0,decay_internal_I:0,decay_internal_F:0},scenarios:[{name:'CA',capability:'CA',review_cost:2}]}})}});
  const config=JSON.parse(run.content[0].text).results[0].config;if(config.fDB!==2)throw Error('Probe review cost mismatch');
  return {ok:true,tools:list.tools.length,completed:JSON.parse(run.content[0].text).results[0].completed};
 }
 const headers=new Headers(event.headers??{}),method=event.requestContext?.http?.method??'POST';
 const raw=event.body??'',body=event.isBase64Encoded?Buffer.from(raw,'base64'):Buffer.from(raw);
 if(body.length>MAX_BODY)return {statusCode:413,headers:{'content-type':'application/json'},body:'{"error":"Request too large"}'};
 const url='https://mcp.invalid'+(event.rawPath??'/');
 // Diagnostic metadata only: never log URLs, credentials, raw bodies or tool arguments.
 let rpc;try{rpc=JSON.parse(body.toString('utf8'));}catch{}
 const safeMethod=typeof rpc?.method==='string'&&/^(initialize|ping|tools\/(list|call)|resources\/(list|templates\/list|read|subscribe|unsubscribe)|prompts\/(list|get)|notifications\/[a-zA-Z]+|logging\/setLevel|completion\/complete)$/.test(rpc.method)?rpc.method:undefined;
 const safeVersion=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:undefined;
 const safeHeader=(name)=>{const value=headers.get(name);return value?{json:value.includes('application/json'),sse:value.includes('text/event-stream'),other:!value.includes('application/json')&&!value.includes('text/event-stream')}:undefined;};
 console.info('MCP request',JSON.stringify({method,accept:safeHeader('accept'),contentType:safeHeader('content-type'),originPresent:headers.has('origin'),protocolVersion:safeVersion(headers.get('mcp-protocol-version')),sessionPresent:headers.has('mcp-session-id'),rpcMethod:safeMethod,rpcId:typeof rpc?.id==='number'?rpc.id:undefined,requestedVersion:safeVersion(rpc?.params?.protocolVersion)}));
 try{
  const response=await handle(new Request(url,{method,headers,body:method==='POST'?body:undefined}));
  const responseBody=await response.text();
  let result;try{result=JSON.parse(responseBody);}catch{}
  console.info('MCP response',JSON.stringify({status:response.status,contentType:response.headers.get('content-type'),protocolVersion:safeVersion(result?.result?.protocolVersion),rpcErrorCode:result?.error?.code,toolCount:Array.isArray(result?.result?.tools)?result.result.tools.length:undefined,toolError:result?.result?.isError===true}));
  return {statusCode:response.status,headers:Object.fromEntries(response.headers),body:responseBody};
 }catch(e){console.error('MCP handler exception',JSON.stringify({name:e instanceof Error?e.name:'Unknown',frames:e instanceof Error?e.stack?.split('\n').slice(1).filter(line=>line.includes('/var/task/')).slice(0,8):undefined}));throw e;}
}
