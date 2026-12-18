/** 相机优先保持网箱空间方位。切笼走上弧，水下观察点限在网衣内侧。 */
import * as THREE from 'three';
import { pens } from '../sim/farm.js';
const vec=(...p)=>new THREE.Vector3(...p);
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
export function createViewController(world,{onChange=()=>{},onFade=()=>{}}={}){
  const {camera,controls}=world;
  let state='OVERVIEW',deviceId=null,tween=null,last=null;
  function pose(next,id,target,offset,pen=0,top=false) {
    const p=pens[pen], origin=vec(p.x,0,p.z);
    // 按当前画幅内的可视宽度取景，窄屏也完整保留浮基与电缆接口。
    const aspect=innerWidth/innerHeight;
    const field=document.querySelector('.stage-overlay').getBoundingClientRect();
    const span=innerHeight/Math.max(200,field.width);
    const grow=Math.max(1,.89*span);
    let aim=target?.clone()||vec(0,4,0),delta=offset?.clone()||vec(0,0,1),fov=37;
    if(next==='OVERVIEW'||next==='GRID'){
      const distance=Math.max(top?207:214, (top?189:aspect<1?198:180)*span);
      aim=vec(0,top?0:8.15,0);
      delta=(top?vec(0,1,.001):vec(.29,.93,1.32)).normalize().multiplyScalar(distance);
    }else if(next==='FARM'){
      aim=origin.add((target?.clone()||vec(0,1,-1)).applyAxisAngle(vec(0,1,0),p.angle));
      delta=(offset?.clone()||vec(14,34,55)).multiplyScalar(Math.max(1,(offset ? .63 : .83)*span)).applyAxisAngle(vec(0,1,0),p.angle);
      fov=offset?40:45;
    }else if(next==='DIVE'){
      aim=origin.add(vec(0,-4.65,-.5).applyAxisAngle(vec(0,1,0),p.angle));
      delta=vec(4.1,-.88,8.66).applyAxisAngle(vec(0,1,0),p.angle); fov=aspect<.8?76:56;
    }else if(next==='EXPLODED'){
      aim=vec(0,7.08,6);delta=vec(.4,8.45,37.2).multiplyScalar(Math.max(1,.96*span));fov=38;
    }else if(next==='RECTIFIER'){
      aim=vec(0,6.06,7.58);delta=vec(6.25,12.66,19.38).multiplyScalar(Math.max(1,.8*span));fov=39;
    }else delta.multiplyScalar(grow);
    return {position:aim.clone().add(delta),target:aim,fov};
  }
  function limits() {
    const dive=state==='DIVE';
    controls.minDistance=dive?2.2:state==='OVERVIEW'||state==='GRID'?23:4;
    controls.maxDistance=dive?10.4:Math.max(state==='EXPLODED'?64:258,1.28*pose(...last).position.distanceTo(controls.target));
    controls.minPolarAngle=dive?1.2:.001;
    controls.maxPolarAngle=dive?1.84:state==='FARM'?1.53:1.71;
  }
  function apply(p) {
    camera.position.copy(p.position);controls.target.copy(p.target);camera.fov=p.fov;
    camera.updateProjectionMatrix();camera.lookAt(controls.target);
  }
  function go(next,id=null,target=null,offset=null,pen=0,top=false,restore=null){
    const old=state,previous=last?.[4]??0;
    last=[next,id,target,offset,pen,top];
    const dest=restore||pose(...last);
    state=next;deviceId=id;
    // 在两座网箱间先上抬，安定后再进入目标笼内。
    const crossing=(old==='DIVE'||next==='DIVE')&&previous!==pen;
    const dive=next==='DIVE'||old==='DIVE';
    const length=crossing?1.85:dive?1.48:1.2;
    tween={time:0,length,from:camera.position.clone(),start:controls.target.clone(),to:dest.position,target:dest.target,
      f0:camera.fov,f1:dest.fov,arc:crossing?44:dive?14:next==='DEVICE'&&old==='DEVICE'&&camera.position.distanceTo(dest.position)>30?23:0};
    controls.enabled=false;controls.minDistance=.1;controls.maxDistance=700;controls.minPolarAngle=.001;controls.maxPolarAngle=Math.PI-.001;
    onChange({state,deviceId,pen,top});return true;
  }
  last=['OVERVIEW',null,null,null,0,false];apply(pose(...last));limits();
  addEventListener('resize',()=>{
    const dest=pose(...last);
    if(tween){tween.to=dest.position;tween.target=dest.target;tween.f1=dest.fov;}
    else {apply(dest);limits();}
  });
  // 水下云台只平滑调整视线，镜头沿操作者给定的方位跟随群心，绝不贴近网衣。
  const center=vec(0,0,0),shift=vec(0,0,0),local=vec(0,0,0);
  function track(dt,school,cage) {
    if(state!=='DIVE'||tween)return;
    center.set(0,0,0);
    for(const f of school.fish){center.x+=f.x;center.y+=f.y;center.z+=f.z;}
    center.divideScalar(school.fish.length);
    center.applyMatrix4(cage.matrixWorld);
    center.y=Math.min(center.y,-1.92);
    shift.subVectors(center,controls.target).multiplyScalar(1-Math.exp(-4.6*dt));
    controls.target.add(shift);camera.position.add(shift);
  }
  // 轨道阻尼结算后再限制观察点，快速旋转或提网时也不穿越水面和网底。
  function contain(cage,depth){
    if(state!=='DIVE'||tween)return;
    local.copy(camera.position).sub(cage.position);
    const scale=Math.min(1,11.75/Math.max(.01,Math.hypot(local.x,local.z)));
    local.x*=scale;local.z*=scale;
    local.y=THREE.MathUtils.clamp(local.y,1.15-depth,-1.35);
    camera.position.copy(local).add(cage.position);camera.lookAt(controls.target);
  }
  /** 作业特写随活动机构平移，相对于设备的视线方位与手动缩放保持不变。 */
  function followPart(dt,cage,job,robot,diffusers){
    if(state!=='FARM'||(job!=='cleaning'&&job!=='oxygen'))return;
    if(job==='cleaning')center.copy(robot.position);
    else center.set(-4,diffusers.position.y+1.11,-1.58);
    center.applyMatrix4(cage.matrixWorld);
    if(tween){
      shift.subVectors(center,tween.target);
      tween.target.copy(center);tween.to.add(shift);
    }else{
      shift.subVectors(center,controls.target).multiplyScalar(1-Math.exp(-8*dt));
      controls.target.add(shift);camera.position.add(shift);
    }
  }
  function update(dt){
    if(!tween)return;
    tween.time+=dt;
    const p=Math.min(1,tween.time/tween.length),k=ease(p);
    camera.position.lerpVectors(tween.from,tween.to,k);camera.position.y+=tween.arc*4*k*(1-k);
    controls.target.lerpVectors(tween.start,tween.target,k);
    camera.fov=THREE.MathUtils.lerp(tween.f0,tween.f1,k);camera.updateProjectionMatrix();
    onFade(deviceId,k);
    if(p===1){tween=null;limits();controls.enabled=true;}
  }
  return {get state(){return state;},get deviceId(){return deviceId;},get busy(){return !!tween;},go,update,track,followPart,contain,capture:()=>({position:camera.position.clone(),target:controls.target.clone(),fov:camera.fov}),reset:()=>go(...last)};
}
