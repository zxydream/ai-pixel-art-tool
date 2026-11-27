import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
import engine from "../third_party/pixel-engine/pixel-engine.cjs";
import {sceneAt} from "./rig.mjs";

const revision=z.number().int().nonnegative().describe("Revision from read_workspace or last successful write.");
const direction=z.enum(["front","side","back"]);
const pair=z.tuple([z.number().int(),z.number().int()]);
const view=z.object({offset:pair.describe("Joint relative to parent, in cells"),origin:pair.describe("Joint within local bitmap"),z:z.number().int(),rows:z.array(z.string()).describe("Equal width palette-index rows. Dot is transparent.")});
const character=z.object({version:z.literal(1),name:z.string(),size:z.number().int().min(8).max(64),palette:z.record(z.string(),z.string()),paletteLabels:z.record(z.string(),z.string()).optional(),parts:z.array(z.object({id:z.string(),label:z.string(),parent:z.string().nullable(),views:z.object({front:view,side:view,back:view})}))});
const frameEdits=z.record(z.string(),z.record(z.string(),z.record(z.string(),z.string().nullable())));
const motion=z.object({version:z.literal(1),name:z.string(),duration:z.number().positive().max(30),tracks:z.record(z.string(),z.array(z.tuple([z.number(),z.number()]))).describe("Local joint ID -> ordered [seconds, clockwise degrees] pairs; front view convention."),frameEdits:frameEdits.optional().describe("Manual pixel overrides by view, zero-based frame, and x,y. Preserve these on motion edits.")});
const message=value=>({content:[{type:"text",text:JSON.stringify(value)}]});
export function createMcp(store){
  const server=new McpServer({name:"pixel-studio",version:"0.2.0"});
  server.registerTool("read_workspace",{description:"Read current character, palette, motion, revision and last requested preview pose. Use before editing.",inputSchema:{}},async()=>message(await store.read()));
  function write(name,description,schema,transform){
    server.registerTool(name,{description,inputSchema:{revision,...schema}},async input=>{
      const result=await store.update(transform(input));
      return message({revision:result.revision,character:result.character.name,motion:result.motion.name,preview:result.preview});
    });
  }
  write("set_color","Change a named palette key; all views update.",{key:z.string(),color:z.string()},v=>({...v,kind:"color"}));
  write("set_character","Create or replace the editable character from the conversation or attached reference views. Keep stable IDs, parent before child; R is the character's right.",{character},v=>({...v,kind:"character"}));
  write("set_motion","Set keyframes and play the new clip in the workspace.",{motion},v=>({...v,kind:"motion"}));
  write("set_preview","Show a direction and pose or play from a time in the local studio.",{direction,time:z.number().nonnegative(),play:z.boolean()},({revision,...preview})=>({revision,kind:"preview",preview}));
  server.registerTool("render_frame",{description:"Return a transparent PNG of the current character for visual inspection.",inputSchema:{direction,time:z.number().nonnegative()}},async({direction,time})=>{
    const s=await store.read();
    if(time>s.motion.duration)throw new Error("Time exceeds motion duration");
    const png=engine.encode_png(sceneAt(s.character,s.motion,direction,time));
    return {content:[{type:"image",mimeType:"image/png",data:Buffer.from(png).toString("base64")}]};
  });
  return server;
}
