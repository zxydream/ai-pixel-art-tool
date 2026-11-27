import {sceneAt,frameCount,frameTime,frameIndex} from "/rig.mjs";

export function openFrameEditor(character,motion,direction,time,save) {
  const $=id=>document.getElementById(id);
  const dialog=$("frameEditor"), canvas=$("frameCanvas"), ctx=canvas.getContext("2d");
  const edits=structuredClone(motion.frameEdits??{});
  const frames=edits[direction]??={};
  const names={front:"正面",side:"侧面",back:"背面"};
  const count=frameCount(motion), size=character.size;
  const baseMotion={...motion,frameEdits:undefined};
  let index=frameIndex(motion,time), tool=Object.keys(character.palette)[0];
  let baseScene,stroke=null,undo=[],saving=false;
  canvas.width=canvas.height=size;
  $("frameBoard").style.setProperty("--cell",(100/size)+"%");

  function draw(){
    const pixels={...baseScene.pixels};
    for(const [position,color] of Object.entries(frames[index]??{})){
      if(color===null)delete pixels[position];
      else pixels[position]=color;
    }
    const bytes=window.PixelEngine.rasterize({...baseScene,pixels});
    ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),size,size),0,0);
    $("frameUndo").disabled=undo.length===0;
  }
  function selectFrame(next){
    index=next;
    baseScene=sceneAt(character,baseMotion,direction,frameTime(motion,index));
    undo=[];stroke=null;
    $("frameLabel").value=names[direction]+" · 第 "+(index+1)+" / "+count+" 帧";
    $("framePrev").disabled=index===0;
    $("frameNext").disabled=index===count-1;
    draw();
  }
  function selectTool(value){
    tool=value;
    for(const button of $("frameColors").children)button.setAttribute("aria-pressed",String(button.dataset.key===tool));
    $("frameErase").setAttribute("aria-pressed",String(tool===null));
    $("frameRestore").setAttribute("aria-pressed",String(tool==="restore"));
    $("frameStatus").textContent=tool==="restore"?"点选或拖动以还原原像素。":tool===null?"点选或拖动以擦为透明。":"画笔 "+tool+" · "+character.palette[tool]+"，点选或拖动绘制。";
  }
  $("frameColors").replaceChildren();
  for(const [key,color] of Object.entries(character.palette)){
    const button=document.createElement("button");
    button.dataset.key=key;button.style.setProperty("--swatch",color);
    button.title="画笔 "+(character.paletteLabels?.[key]??key)+" "+color;
    button.setAttribute("aria-label",button.title);
    button.onclick=()=>selectTool(key);
    $("frameColors").append(button);
  }
  function paint(x,y){
    const position=x+","+y;
    if(tool==="restore" || (baseScene.pixels[position]??null)===tool)delete frames[index][position];
    else frames[index][position]=tool;
  }
  function move(event){
    if(!stroke || event.pointerId!==stroke.pointer)return;
    const bounds=canvas.getBoundingClientRect();
    const x=Math.floor((event.clientX-bounds.left)*size/bounds.width);
    const y=Math.floor((event.clientY-bounds.top)*size/bounds.height);
    if(x<0||y<0||x>=size||y>=size){stroke.last=null;return;}
    const [x0,y0]=stroke.last??[x,y];
    const steps=Math.max(1,Math.abs(x-x0),Math.abs(y-y0));
    for(let i=1;i<=steps;i++)paint(Math.round(x0+(x-x0)*i/steps),Math.round(y0+(y-y0)*i/steps));
    stroke.last=[x,y];draw();
  }
  canvas.onpointerdown=event=>{
    if(event.button!==0 || stroke || saving)return;
    frames[index]??={};
    undo.push({...frames[index]});
    if(undo.length>64)undo.shift();
    stroke={pointer:event.pointerId,last:null};
    canvas.setPointerCapture(event.pointerId);move(event);
  };
  canvas.onpointermove=move;
  canvas.onlostpointercapture=()=>{stroke=null;};
  $("frameErase").onclick=()=>selectTool(null);
  $("frameRestore").onclick=()=>selectTool("restore");
  $("frameUndo").onclick=()=>{if(undo.length){frames[index]=undo.pop();draw();}};
  $("framePrev").onclick=()=>selectFrame(index-1);
  $("frameNext").onclick=()=>selectFrame(index+1);
  $("frameCancel").onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(saving)e.preventDefault();};
  $("frameSave").onclick=async()=>{
    if(saving)return;
    for(const [i,pixels] of Object.entries(frames))if(!Object.keys(pixels).length)delete frames[i];
    if(!Object.keys(frames).length)delete edits[direction];
    saving=true;dialog.inert=true;
    try{
      await save({kind:"retouch",frameEdits:edits,direction,frame:index});
      dialog.close();$("status").classList.remove("error");$("status").textContent="修帧已保存到当前动作。";
    }catch(error){
      $("frameStatus").textContent=error.message;
      edits[direction]=frames;
    }finally{saving=false;dialog.inert=false;}
  };
  selectTool(tool);selectFrame(index);dialog.showModal();
}
