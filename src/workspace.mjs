import {readFileSync,writeFileSync,renameSync,mkdirSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {validateCharacter,validateMotion,idle,directions,frameTime,frameCount} from "./rig.mjs";

export function openWorkspace(directory) {
  const file=resolve(directory,"workspace.json");
  const example=name=>JSON.parse(readFileSync(new URL("../examples/"+name,import.meta.url),"utf8"));
  let state;
  try {state=JSON.parse(readFileSync(file,"utf8"));}
  catch(error){
    if(error.code!=="ENOENT") throw error;
    state={revision:0,character:example("scout.character.json"),motion:example("wave.motion.json"),preview:{direction:"front",time:0,play:false}};
  }
  validateCharacter(state.character);
  validateMotion(state.motion,state.character);
  function update(change){
    if(change.revision!==state.revision) throw new Error("版本冲突，请重新读取工作区后再修改");
    const next=structuredClone(state);
    switch(change.kind){
      case "character":
        next.character=validateCharacter(change.character);
        try{validateMotion(next.motion,next.character);}catch{next.motion=idle();}
        next.preview={direction:"front",time:0,play:false};break;
      case "motion":
        next.motion=validateMotion(change.motion,next.character);
        next.preview={...next.preview,time:0,play:true};break;
      case "retouch":
        if(!directions.includes(change.direction)||!Number.isInteger(change.frame)||change.frame<0||change.frame>=frameCount(next.motion))throw new Error("修帧位置无效");
        if(change.frameEdits===undefined)throw new Error("缺少修帧数据");
        next.motion.frameEdits=change.frameEdits;
        validateMotion(next.motion,next.character);
        next.preview={direction:change.direction,time:frameTime(next.motion,change.frame),play:false};
        break;
      case "color":
        if(!Object.hasOwn(next.character.palette,change.key)||typeof change.color!=="string"||!/^#[0-9a-f]{6}$/i.test(change.color))throw new Error("无效的色号或颜色");
        next.character.palette[change.key]=change.color;break;
      case "preview":{
        const p=change.preview;
        if(!directions.includes(p?.direction)||!Number.isFinite(p.time)||p.time<0||p.time>next.motion.duration||typeof p.play!=="boolean")throw new Error("无效的预览状态");
        next.preview=p;break;
      }
      default: throw new Error("未知工作区操作");
    }
    next.revision++;
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file+".tmp",JSON.stringify(next));
    renameSync(file+".tmp",file);
    state=next;
    return state;
  }
  return {read:()=>state,update};
}
export const defaultDirectory=fileURLToPath(new URL("../.studio/",import.meta.url));
