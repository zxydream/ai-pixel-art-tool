import http from "node:http";
import {readFile} from "node:fs/promises";
import {generate} from "./src/model.mjs";
import {StreamableHTTPServerTransport} from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {openWorkspace,defaultDirectory} from "./src/workspace.mjs";
import {createMcp} from "./src/mcp.mjs";
const store=openWorkspace(process.env.PIXEL_STUDIO_DATA||defaultDirectory);
const port=Number(process.env.PORT||4173);
const routes=new Map(Object.entries({
  "/":"public/index.html","/style.css":"public/style.css","/app.mjs":"public/app.mjs",
  "/rig.mjs":"src/rig.mjs","/retouch.mjs":"public/retouch.mjs","/pixel-engine.js":"third_party/pixel-engine/pixel-engine.cjs",
  "/example/character":"examples/scout.character.json","/example/motion":"examples/wave.motion.json"
}));
const contentTypes={html:"text/html",css:"text/css",mjs:"text/javascript",js:"text/javascript",cjs:"text/javascript",json:"application/json"};
const server=http.createServer(async(req,res)=>{
  const send=(status,value,type="application/json")=>{
    res.writeHead(status,{"Content-Type":type+"; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    res.end(type==="application/json" && !Buffer.isBuffer(value)?JSON.stringify(value):value);
  };
  try{
    if(req.headers.host!=="127.0.0.1:"+port && req.headers.host!=="localhost:"+port) return send(403,{error:"请通过本机地址访问"});
    const path=req.url.split("?")[0];
    if(req.headers.origin && req.headers.origin!=="http://"+req.headers.host) return send(403,{error:"请求来源不正确"});
    if(path==="/mcp"){
      if(req.method!=="POST"){res.setHeader("Allow","POST");return send(405,{error:"Use stateless MCP POST"});}
      const mcp=createMcp(store);
      const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
      res.on("close",()=>{mcp.close().catch(()=>{});});
      await mcp.connect(transport);
      return await transport.handleRequest(req,res);
    }
    if(path==="/api/workspace" && req.method==="GET"){
      const state=store.read();
      if(req.headers["if-none-match"]==='"'+state.revision+'"'){res.writeHead(304);return res.end();}
      res.setHeader("ETag",'"'+state.revision+'"');
      return send(200,state);
    }
    if(req.method==="GET"&&routes.has(path)){
      const file=routes.get(path);
      return send(200,await readFile(new URL(file,import.meta.url)),contentTypes[file.split(".").at(-1)]);
    }
    if(req.method==="POST"&&["/api/character","/api/motion","/api/workspace"].includes(path)){
      if((req.headers.origin && req.headers.origin!=="http://"+req.headers.host) || req.headers["content-type"]?.split(";")[0]!=="application/json") return send(403,{error:"请求来源或格式不正确"});
      let bytes=0; const chunks=[];
      for await(const chunk of req){bytes+=chunk.length;if(bytes>14*1024*1024)return send(413,{error:"请求过大"});chunks.push(chunk);}
      const input=JSON.parse(Buffer.concat(chunks).toString());
      const result=path==="/api/workspace"?store.update(input):await generate(path.split("/").at(-1),input,{key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL});
      return send(200,result);
    }
    return send(404,{error:"未找到资源"});
  }catch(err){return send(400,{error:err.message});}
});
server.on("error",err=>{console.error(err.message);process.exitCode=1;});
server.listen(port,"127.0.0.1",()=>console.log("像素角色工坊 http://127.0.0.1:"+port));
