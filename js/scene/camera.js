// 四态视图状态机：1.2秒三次缓动，过渡期间锁定相机控制。
import * as THREE from 'three';
export function createViewController(world,{onChange=()=>{},onFade=()=>{}}={}){
 let state='OVERVIEW',deviceId=null,tween=null;
 const home=new THREE.Vector3(85,64,92),homeTarget=new THREE.Vector3(0,6,0);
 const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
 function go(next,id=null,target=homeTarget,offset=null){if(tween)return false;state=next;deviceId=id;const position=next==='OVERVIEW'?home.clone():target.clone().add(offset||new THREE.Vector3(16,12,20));tween={time:0,from:world.camera.position.clone(),targetFrom:world.controls.target.clone(),to:position,target:target.clone()};world.controls.enabled=false;onChange({state,deviceId});return true;}
 return {get state(){return state;},get deviceId(){return deviceId;},get busy(){return !!tween;},go,update(dt){if(!tween)return;tween.time+=dt;const p=Math.min(1,tween.time/1.2),k=ease(p);world.camera.position.lerpVectors(tween.from,tween.to,k);world.controls.target.lerpVectors(tween.targetFrom,tween.target,k);onFade(deviceId,k);if(p===1){tween=null;world.controls.enabled=true;}}};
}