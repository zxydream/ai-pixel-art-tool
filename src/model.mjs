import {validateCharacter,validateMotion} from "./rig.mjs";
export async function generate(kind,input,config,request=fetch) {
  if(!config.key || !config.model) throw new Error("请在 .env 配置 GEMINI_API_KEY 和 GEMINI_MODEL 后重启服务");
  const examplePart={id:"body",label:"身体",parent:null,views:{}};
  for(const dir of ["front","side","back"]) examplePart.views[dir]={offset:[16,16],origin:[1,1],z:1,rows:[".A.","AAA"]};
  let parts;
  if(kind==="character"){
    if(!Array.isArray(input.images)||input.images.length!==3) throw new Error("需要正面、侧面、背面各一张参考图");
    const example={version:1,name:"角色",size:32,palette:{A:"#918567"},parts:[examplePart]};
    parts=[{text:"根据下面依次标记的三视图绘制一个 32×32 可动像素角色。只返回 JSON。参照结构 "+JSON.stringify(example)+"。把头、躯干、左右肢体和配件拆开，父部件在前；R 是角色自身右侧。offset 是相对于父关节的格数，根关节用画布坐标；origin 是关节在局部像素图中的列、行。rows 每行等宽，透明用点，隐藏用空数组。颜色键单个英文字母或数字。z 越大越靠前。三方向共享 ID 和色板。"}];
    for(const [i,img] of input.images.entries()){
      if(!["image/png","image/jpeg","image/webp"].includes(img?.mimeType) || typeof img.data!=="string" || !img.data.length || img.data.length>4*1024*1024 || !/^[A-Za-z0-9+/]+=*$/.test(img.data)) throw new Error("每张参考图须为不超过 3 MiB 的 PNG、JPEG 或 WebP");
      parts.push({text:["正面","侧面","背面"][i]},{inlineData:{mimeType:img.mimeType,data:img.data}});
    }
  }else{
    const c=validateCharacter(input.character);
    if(typeof input.prompt!=="string"||!input.prompt.trim()||input.prompt.length>2000) throw new Error("请输入 1 至 2000 字的动作描述");
    const joints=c.parts.map(({id,label,parent,views})=>({id,label,parent,offset:views.front.offset}));
    parts=[{text:"为下列角色设计二维动作，只返回 JSON。结构示例 "+JSON.stringify({version:1,name:"挥手",duration:2,tracks:{"arm.R":[[0,0],[1,120],[2,0]]}})+"。每条轨道引用真实部件 ID，每项为[秒,相对绑定姿势的角度]。时长不超过30秒，时间严格递增。以正面为基准，x向右、y向下，正角顺时针。"+JSON.stringify({character:c.name,joints,request:input.prompt})}];
  }
  const response=await request("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(config.model)+":generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":config.key},signal:AbortSignal.timeout(120000),body:JSON.stringify({contents:[{role:"user",parts}],generationConfig:{responseMimeType:"application/json"}})});
  if(!response.ok) throw new Error("模型服务返回 HTTP "+response.status+"，请检查模型名称、密钥和配额");
  const data=await response.json();
  const message=data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||"").join("");
  let result;
  try { result=JSON.parse(message); } catch {throw new Error("模型没有返回完整 JSON，请重试");}
  return kind==="character"?validateCharacter(result):validateMotion(result,input.character);
}
