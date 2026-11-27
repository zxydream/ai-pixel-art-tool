export const directions = ["front", "side", "back"];
function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const pair = p => Array.isArray(p) && p.length === 2 && p.every(n => integer(n,-128,128));
const validName = name => typeof name === "string" && name.trim().length > 0 && name.length <= 100;
export function validateCharacter(c) {
  requireValue(c?.version === 1 && validName(c.name) && integer(c.size,8,64),"角色需要版本 1、名称和 8 至 64 格的画布");
  requireValue(c.palette && !Array.isArray(c.palette) && Object.keys(c.palette).length > 0 && Object.entries(c.palette).every(([k,v]) => /^[A-Za-z0-9]$/.test(k) && /^#[0-9a-f]{6}$/i.test(v)),"调色板须使用单字符色号和六位十六进制颜色");
  requireValue(Array.isArray(c.parts) && c.parts.length > 0 && c.parts.length <= 64,"角色部件数量须为 1 至 64");
  const ids = new Set();
  for (const p of c.parts) {
    requireValue(validName(p?.label) && typeof p.id === "string" && /^[A-Za-z][A-Za-z0-9_.-]{0,47}$/.test(p.id) && !Object.hasOwn(Object.prototype,p.id) && !ids.has(p.id),"部件需要唯一 ID 和名称");
    requireValue(p.parent === null || ids.has(p.parent),"父部件必须存在且排在子部件前面：" + p.id);
    ids.add(p.id);
    for (const dir of directions) {
      const v = p.views?.[dir];
      requireValue(v && pair(v.offset) && pair(v.origin) && integer(v.z,-128,128),"缺少视角或关节坐标：" + p.id + "/" + dir);
      requireValue(Array.isArray(v.rows) && v.rows.length <= c.size && v.rows.every(s => typeof s === "string" && s.length === v.rows[0].length && s.length <= c.size && [...s].every(k => k === "." || Object.hasOwn(c.palette,k))),"像素行宽或色号错误：" + p.id);
    }
  }
  return c;
}
export function validateMotion(m,c) {
  requireValue(m?.version === 1 && validName(m.name) && Number.isFinite(m.duration) && m.duration > 0 && m.duration <= 30,"动作时长须在 0 到 30 秒之间");
  requireValue(m.tracks && typeof m.tracks === "object" && !Array.isArray(m.tracks),"动作缺少轨道");
  for (const [id,keys] of Object.entries(m.tracks)) {
    requireValue(c.parts.some(p => p.id === id),"动作引用未知部件：" + id);
    requireValue(Array.isArray(keys) && keys.length > 0 && keys.length <= 256 && keys.every((k,i) => Array.isArray(k) && k.length === 2 && k.every(Number.isFinite) && k[0] >= 0 && k[0] <= m.duration && Math.abs(k[1]) <= 720 && (!i || k[0] > keys[i-1][0])),"关键帧时间或角度错误：" + id);
  }
  if(m.frameEdits!==undefined){
    requireValue(isRecord(m.frameEdits),"修帧数据无效");
    for(const [direction,frames] of Object.entries(m.frameEdits)){
      requireValue(directions.includes(direction) && isRecord(frames),"修帧视角无效");
      for(const [index,pixels] of Object.entries(frames)){
        requireValue(String(Number(index))===index && integer(Number(index),0,frameCount(m)-1) && isRecord(pixels),"修帧编号或像素无效");
        for(const [position,color] of Object.entries(pixels)){
          const [x,y]=position.split(",").map(Number);
          requireValue(position===x+","+y && integer(x,0,c.size-1) && integer(y,0,c.size-1),"修帧像素超出画布");
          requireValue(color===null || (typeof color==="string" && Object.hasOwn(c.palette,color)),"修帧使用未知颜色");
        }
      }
    }
  }
  return m;
}
const isRecord=value=>value!==null && typeof value==="object" && !Array.isArray(value);
// Match the studio's 120 ms sprite export cadence, distributing samples evenly.
export const frameCount=motion=>Math.max(1,Math.round(motion.duration/.12));
export const frameTime=(motion,index)=>index*motion.duration/frameCount(motion);
export const frameIndex=(motion,time)=>Math.max(0,Math.min(frameCount(motion)-1,Math.floor(time*frameCount(motion)/motion.duration+1e-9)));
export const idle = () => ({version:1,name:"站立",duration:1,tracks:{}});
function angleAt(keys,t) {
  if (!keys) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for(let i=1;i<keys.length;i++) {
    const [end,b]=keys[i], [start,a]=keys[i-1];
    if(t<=end) return a+(b-a)*(t-start)/(end-start);
  }
  return keys.at(-1)[1];
}
export function sceneAt(c,m,dir,time) {
  const index=frameIndex(m,time);
  const edits=m.frameEdits?.[dir]?.[index];
  if(edits && Object.keys(edits).length) time=frameTime(m,index);
  const poses = new Map();
  const scene = {size:c.size,palette:c.palette,layers:[],pixels:{}};
  for (const part of c.parts) {
    const v = part.views[dir], parent = poses.get(part.parent);
    const [dx,dy] = v.offset;
    const parentAngle = parent?.angle ?? 0;
    const pc = Math.cos(parentAngle), ps = Math.sin(parentAngle);
    const x = (parent?.x ?? 0) + dx*pc - dy*ps;
    const y = (parent?.y ?? 0) + dx*ps + dy*pc;
    // Tracks use the front view's rotation convention; back views mirror it.
    const facing = dir === "back" ? -1 : 1;
    const angle = parentAngle + facing*angleAt(m.tracks[part.id],time)*Math.PI/180;
    poses.set(part.id,{x,y,angle,v});
  }
  for (const {x,y,angle,v} of [...poses.values()].sort((a,b)=>a.v.z-b.v.z)) {
    if (!v.rows.length) continue;
    const cos=Math.cos(angle), sin=Math.sin(angle);
    // Inverse mapping samples every target cell once, including on diagonals.
    for(let row=0;row<c.size;row++) for(let col=0;col<c.size;col++) {
      const dx=col-x, dy=row-y;
      const sx=Math.round(dx*cos+dy*sin)+v.origin[0];
      const sy=Math.round(-dx*sin+dy*cos)+v.origin[1];
      const color=v.rows[sy]?.[sx];
      if(color && color!==".") scene.pixels[col+","+row]=color;
    }
  }
  for(const [position,color] of Object.entries(edits??{})){
    if(color===null) delete scene.pixels[position];
    else scene.pixels[position]=color;
  }
  return scene;
}
