import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openWorkspace} from "../src/workspace.mjs";
import {sceneAt,frameTime,frameCount,validateMotion} from "../src/rig.mjs";

test("局部补色与透明擦除只影响选中方向和帧，重载后仍可还原",()=>{
  const dir=mkdtempSync(join(tmpdir(),"retouch-test-"));
  const store=openWorkspace(dir);
  const {character:c,motion:m}=store.read();
  const t=frameTime(m,1);
  const original=sceneAt(c,m,"front",t).pixels;
  const occupied=Object.keys(original)[0];
  const pixels={"0,0":"Y",[occupied]:null};
  store.update({revision:0,kind:"retouch",direction:"front",frame:1,frameEdits:{front:{1:pixels}}});
  const {motion:edited,preview}=openWorkspace(dir).read();
  assert.deepEqual(preview,{direction:"front",time:t,play:false});
  const sample=sceneAt(c,edited,"front",t+.001).pixels;
  assert.equal(sample["0,0"],"Y");assert.equal(sample[occupied],undefined);
  for(const [d,at] of [["side",t],["front",0],["front",frameTime(m,2)]]){
    assert.deepEqual(sceneAt(c,edited,d,at).pixels,sceneAt(c,m,d,at).pixels);
  }
  for(const frameEdits of [{front:{[frameCount(m)]:pixels}},{front:{1:{"-1,0":"Y"}}},{front:{1:{"0,0":"unknown"}}}]){
    assert.throws(()=>validateMotion({...m,frameEdits},c));
  }
  assert.throws(()=>store.update({revision:0,kind:"retouch",direction:"front",frame:1,frameEdits:{}}),/冲突/);
  const reset=store.update({revision:1,kind:"retouch",direction:"front",frame:1,frameEdits:{}});
  assert.deepEqual(sceneAt(c,reset.motion,"front",t).pixels,original);
});
