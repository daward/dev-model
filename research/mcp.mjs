import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {tools,invoke} from './tools.mjs';
export function createServer(execute=invoke){
 const server=new McpServer({name:'continuous-alignment-research',version:'0.1.0'});
 for(const [name,t] of Object.entries(tools).filter(([name])=>name==='describe_model'||name==='research_json'))server.registerTool(name,{description:t.description,inputSchema:t.schema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}},async args=>{
  try{const value=await execute(name,args);return {content:[{type:'text',text:JSON.stringify(value)}]};}
  catch(e){return {isError:true,content:[{type:'text',text:e instanceof Error?e.message:'Research tool failed'}]};}
 });
 return server;
}

