import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {createMcp} from "./src/mcp.mjs";
const url="http://127.0.0.1:"+(process.env.PORT||4173)+"/api/workspace";
async function access(change){
  let reply;
  try{reply=await fetch(url,change?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(change)}:{});}
  catch{throw new Error("请先启动像素角色工坊：npm.cmd start");}
  const result=await reply.json();
  if(!reply.ok)throw new Error(result.error);
  return result;
}
await createMcp({read:()=>access(),update:access}).connect(new StdioServerTransport());
