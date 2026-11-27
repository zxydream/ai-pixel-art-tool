import {sceneAt} from "/rig.mjs";
import {openFrameEditor} from "/retouch.mjs";
const $=id=>document.getElementById(id);
$("mcpUrl").textContent=location.origin+"/mcp";
let character, motion, direction="front", time=0, playing=false, requestId, loadType;
let revision=-1, busy=false, syncing=false;
const canvas=$("canvas"), ctx=canvas.getContext("2d");
function status(msg,error=false){$("status").textContent=msg;$("status").classList.toggle("error",error);}
function stop(){playing=false;cancelAnimationFrame(requestId);$("play").textContent="播放";}
function render(){
  const bytes=window.PixelEngine.rasterize(sceneAt(character,motion,direction,time));
  if(canvas.width!==character.size || canvas.height!==character.size) canvas.width=canvas.height=character.size;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),character.size,character.size),0,0);
  $("time").value=time;$("clock").value=time.toFixed(2)+" / "+motion.duration.toFixed(2)+" s";
}
function refresh(){
  stop();time=0;$("time").max=motion.duration;$("name").textContent=character.name;
  $("meta").textContent=character.size+" × "+character.size+" px";$("motionName").textContent=motion.name;
  $("palette").replaceChildren();
  for(const [id,value] of Object.entries(character.palette)){
    const label=document.createElement("label"), input=document.createElement("input");
    const colorName=character.paletteLabels?.[id]||id;
    input.type="color";input.value=value;input.setAttribute("aria-label","颜色 "+colorName);
    input.oninput=()=>{character.palette[id]=input.value;render();};
    input.onchange=()=>commit({kind:"color",key:id,color:input.value}).catch(e=>status(e.message,true));
    label.append(input,String(colorName));$("palette").append(label);
  }
  render();
}
function adopt(state){
  if(state.revision<revision)return;
  revision=state.revision;character=state.character;motion=state.motion;direction=state.preview.direction;
  refresh();time=state.preview.time;render();
  document.querySelectorAll("[data-dir]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.dir===direction)));
  if(state.preview.play)startPlayback();
}
async function sync(force=false){
  if(syncing && !force)return;
  syncing=true;
  try{
    const response=await fetch("/api/workspace",{headers:force?{}:{"If-None-Match":'"'+revision+'"'}});
    if(response.status===304)return;
    if(!response.ok)throw new Error("无法读取工作区");
    const state=await response.json();
    if(force || (!busy && state.revision>revision))adopt(state);
  }finally{syncing=false;}
}
async function commit(change,base=revision){
  busy=true;
  try{
    const response=await fetch("/api/workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...change,revision:base})});
    const result=await response.json();
    if(!response.ok){await sync(true);throw new Error(result.error);}
    adopt(result);
  }finally{busy=false;}
}
function savePreview(){
  commit({kind:"preview",preview:{direction,time,play:playing}}).catch(e=>status(e.message,true));
}
$("retouch").onclick=()=>{
  if(!character||busy)return;
  stop();
  const base=revision;
  openFrameEditor(character,motion,direction,time,change=>commit(change,base));
};
for(const btn of document.querySelectorAll("[data-dir]"))btn.onclick=()=>{
  direction=btn.dataset.dir;
  document.querySelectorAll("[data-dir]").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));render();savePreview();
};
function startPlayback(){
  playing=true;$("play").textContent="暂停";
  const start=performance.now()-time*1000;
  function tick(now){if(!playing)return;time=((now-start)/1000)%motion.duration;render();requestId=requestAnimationFrame(tick);}
  requestId=requestAnimationFrame(tick);
}
$("play").onclick=()=>{if(playing)stop();else startPlayback();savePreview();};
$("time").oninput=()=>{stop();time=Number($("time").value);render();};
$("time").onchange=savePreview;
function download(name,blob){
  const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}
for(const [key,kind] of [["C","character"],["M","motion"]]){
  $("save"+key).onclick=()=>{const asset=key==="C"?character:motion;download(asset.name+"."+kind+".json",new Blob([JSON.stringify(asset,null,2)],{type:"application/json"}));};
  $("load"+key).onclick=()=>{loadType=kind;$("file").value="";$("file").click();};
}
$("file").onchange=async()=>{
  try{const f=$("file").files[0];if(!f)return;if(f.size>4*1024*1024)throw new Error("JSON 文件过大");
    const asset=JSON.parse(await f.text());await commit({kind:loadType,[loadType]:asset});status("已载入 "+asset.name);
  }catch(e){status(e.message,true);}
};
$("png").onclick=()=>canvas.toBlob(blob=>{if(blob)download(character.name+"-"+direction+"-"+time.toFixed(2)+".png",blob);});
for(const dir of ["正面","侧面","背面"]){
  const label=document.createElement("label"),file=document.createElement("input");
  file.type="file";file.required=true;file.accept="image/png,image/jpeg,image/webp";label.append(dir,file);$("uploads").append(label);
}
async function serializeImage(file){
  if(!file || file.size>3*1024*1024)throw new Error("每张图须小于等于 3 MiB");
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({mimeType:file.type,data:reader.result.split(",")[1]});reader.onerror=()=>reject(new Error("无法读取参考图"));reader.readAsDataURL(file);});
}
async function generate(kind){
  const base=revision;
  const area=document.querySelector(".workspace");area.inert=true;stop();status("正在请求模型…");
  try{
    const body=kind==="motion"?{character,prompt:$("prompt").value}:{images:await Promise.all([...$("uploads").querySelectorAll("input")].map(el=>serializeImage(el.files[0])))};
    const response=await fetch("/api/"+kind,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw new Error(data.error);
    await commit({kind,[kind]:data},base);status("已生成 "+data.name+"，可预览并保存。");
  }catch(err){status(err.message,true);}finally{area.inert=false;}
}
$("action").onsubmit=e=>{e.preventDefault();generate("motion");};
$("create").onsubmit=e=>{e.preventDefault();generate("character");};
try{
  await sync(true);
  setInterval(()=>{if(!busy && !document.hidden && !$("frameEditor").open)sync().catch(e=>status(e.message,true));},750);
}catch(err){document.querySelector(".workspace").inert=true;status("示例加载失败："+err.message,true);}
