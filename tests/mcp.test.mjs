import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer} from "node:net";
import {fileURLToPath} from "node:url";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StreamableHTTPClientTransport} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";

test("HTTP 和 stdio 客户端共享网页工作区并渲染 PNG", {timeout:25000}, async t=>{
  const probe=createServer().listen(0,"127.0.0.1");await once(probe,"listening");
  const port=probe.address().port;await new Promise(r=>probe.close(r));
  const cwd=fileURLToPath(new URL("../",import.meta.url));
  const directory=await mkdtemp(join(tmpdir(),"pixel-studio-test-"));
  const env={...process.env,PORT:String(port),PIXEL_STUDIO_DATA:directory};
  const child=spawn(process.execPath,["server.mjs"],{cwd,env,stdio:["ignore","pipe","inherit"]});
  t.after(()=>child.kill());
  await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw Error("Server stopped");})]);
  const url="http://127.0.0.1:"+port;
  const client=new Client({name:"test-http",version:"1"});
  await client.connect(new StreamableHTTPClientTransport(new URL(url+"/mcp")));
  t.after(()=>client.close());
  const local=new Client({name:"test-stdio",version:"1"});
  await local.connect(new StdioClientTransport({command:process.execPath,args:[join(cwd,"mcp-stdio.mjs")],env:{PORT:String(port)}}));
  t.after(()=>local.close());
  assert.equal((await client.listTools()).tools.length,6);
  const get=async()=>JSON.parse((await local.callTool({name:"read_workspace",arguments:{}})).content[0].text);
  const initial=await get();
  const change={name:"set_color",arguments:{revision:initial.revision,key:"Y",color:"#2288AA"}};
  assert.ok(!(await client.callTool(change)).isError);
  assert.equal((await get()).character.palette.Y,"#2288AA");
  assert.ok((await local.callTool(change)).isError);
  const shared=await (await fetch(url+"/api/workspace")).json();
  assert.deepEqual(JSON.parse(await readFile(join(directory,"workspace.json"),"utf8")),shared);
  for(const [name,args] of [["set_character",{character:shared.character}],["set_motion",{motion:shared.motion}],["set_preview",{direction:"back",time:0.4,play:false}]]){
    assert.ok(!(await local.callTool({name,arguments:{...(args),revision:(await get()).revision}})).isError);
  }
  assert.equal((await get()).preview.direction,"back");
  const frame=await client.callTool({name:"render_frame",arguments:{direction:"back",time:.4}});
  assert.equal(frame.content[0].mimeType,"image/png");
  assert.equal(Buffer.from(frame.content[0].data,"base64").readUInt32BE(16),32);
});
