import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import engine from "../third_party/pixel-engine/pixel-engine.cjs";
import {sceneAt,validateCharacter,validateMotion} from "../src/rig.mjs";
import {generate} from "../src/model.mjs";
const load=async name=>JSON.parse(await readFile(new URL("../examples/"+name,import.meta.url)));
const c=await load("scout.character.json"),m=await load("wave.motion.json");
const render=(dir,t,actor=c,clip=m)=>engine.rasterize(sceneAt(actor,clip,dir,t));
test("示例三视图和挥手动作能渲染，保存后逐像素一致",()=>{
  validateCharacter(c);validateMotion(m,c);
  const views=["front","side","back"].map(v=>render(v,0));
  assert.notDeepEqual(views[0],views[1]);assert.notDeepEqual(views[0],views[2]);assert.notDeepEqual(views[1],views[2]);
  assert.notDeepEqual(render("front",0),render("front",.45));
  assert.deepEqual(render("front",.45,JSON.parse(JSON.stringify(c)),JSON.parse(JSON.stringify(m))),render("front",.45));
  const png=engine.encode_png(sceneAt(c,m,"front",0));
  assert.equal(Buffer.from(png).readUInt32BE(16),32);
});
test("换色保留动作和右腕带位置",()=>{
  const revised=structuredClone(c);revised.palette.Y="#FFAABB";
  assert.deepEqual(sceneAt(c,m,"front",.45).pixels,sceneAt(revised,m,"front",.45).pixels);
  assert.notDeepEqual(render("front",.45),render("front",.45,revised));
  const band=c.parts.find(p=>p.id==="band.R");assert.equal(band.parent,"hand.R");
});
test("拒绝失效引用、未知色号和无序关键帧",()=>{
  assert.throws(()=>validateMotion({...m,tracks:{ghost:[[0,1]]}},c));
  assert.throws(()=>validateMotion({...m,tracks:{"arm.R":[[1,0],[0,10]]}},c));
  const bad=structuredClone(c);bad.parts[0].views.front.rows=["!"];assert.throws(()=>validateCharacter(bad));
});
const config={key:"test",model:"test"};
function fake(result,inspect){return async(url,opts)=>{
  inspect(JSON.parse(opts.body));return new Response(JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]}));
};}
test("模型动作请求使用部件信息，模拟响应须经过校验",async()=>{
  assert.deepEqual(await generate("motion",{character:c,prompt:"挥手"},config,fake(m,body=>assert.ok(!JSON.stringify(body).includes("inlineData")))),m);
  await assert.rejects(generate("motion",{character:c,prompt:"挥手"},config,fake({...m,tracks:{ghost:[[0,1]]}},()=>{})));
  await assert.rejects(generate("motion",{},{}),/GEMINI_API_KEY/);
});
test("角色请求传递三张带方向标签的图并验证结果",async()=>{
  const images=Array.from({length:3},()=>({mimeType:"image/png",data:"YQ=="}));
  assert.deepEqual(await generate("character",{images},config,fake(c,body=>{
    const pts=body.contents[0].parts;assert.equal(pts.filter(p=>p.inlineData).length,3);
    assert.deepEqual([pts[1].text,pts[3].text,pts[5].text],["正面","侧面","背面"]);
  })),c);
});
