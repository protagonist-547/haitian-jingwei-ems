/** 中央岛包含半潜结构、供配电夹层、主控楼、光伏顶棚和中央观察舱。 */
import * as THREE from 'three';
import { parts, at, sign, white, safety, steel, navy, deck, teal } from './structure.js';
const pi=Math.PI;

export function buildIsland(group,devices) {
  const m=parts(group);
  for(const [r,h,y,color] of [[19.7,1.3,1.25,navy],[19.95,.32,1.99,white],[18.4,1.65,2.93,steel],[19.97,.45,3.91,'#b5ccce'],[19.9,.13,4.2,deck]]){
    const plate=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,6),new THREE.MeshStandardMaterial({color,metalness:.25,roughness:.54}));
    plate.rotation.y=pi/6;plate.position.y=y;plate.castShadow=plate.receiveShadow=true;group.add(plate);
  }
  for (const x of [-9,9]){
    m.box([5,4.2,23],[x,-5,0],navy);
    for(const s of [-1,1]){
      m.orb([2.5,2.1,2],[x,-5,s*11.5],navy);
      m.cyl(1.86,8.5,[x,-1.5,s*9],safety);m.cyl(1.9,1,[x,-.26,s*9],navy);
      m.beam([x,-5,s*9],[-x,1.35,s*9],.47,steel);
    }
  }
  for(let i=0;i<6;i++){
    const a=i*pi/3,b=a+pi/3;
    m.beam(at(a,19.96,4.21),at(b,19.96,4.21),.14,safety);
    const p=new THREE.Vector3(...at(a,19.7,4.28)),q=new THREE.Vector3(...at(b,19.7,4.28));
    for(const [s,t] of [[0,.37],[.63,1]])m.rail(p.clone().lerp(q,s).toArray(),p.clone().lerp(q,t).toArray(),1.1,white);
    m.cyl(.77,7.2,at(a,18.85,-.1),safety);
    m.cyl(.9,.68,at(a,18.85,.48),navy);
    m.cyl(.18,2,at(a,18.85,5.23),white);
    m.orb([.22,.27,.22],at(a,18.85,6.28),safety);
    for(let j=1;j<14;j++){
      const p=at(a,18.55,2.96),q=at(b,18.55,2.96);
      m.box([.63,.59,.21],p.map((x,k)=>x+(q[k]-x)*j/14),navy,[0,pi/3-a,0]);
    }
  }
  // 控制楼、宽窗和通讯阵列。
  const house=parts(devices.get('loads').group);
  for(const [w,y,d,h] of [[16,6.12,8,3.7],[14,9.12,7.6,2.5],[11.8,11.69,6.7,2.7]]){
    house.box([w,h,d],[0,y,-7.8],white);
    house.box([w+.14,h*.44,d+.16],[0,y+.25,-7.8],'#10405e');
    for(let x=-w/2;x<=w/2+.01;x+=1.4)house.box([.12,h*.55,d+.32],[x,y+.25,-7.8],white);
    for(let z=0;z<d;z+=1.65)house.box([w+.26,h*.55,.1],[0,y+.25,-7.8-d*.5+z],white);
    house.box([w+.79,.26,d+.74],[0,y+h/2,-7.8],white);
    house.box([w+.83,.12,d+.77],[0,y+h/2-.22,-7.8],teal);
  }
  for(const x of [-4.2,4.2]){
    house.cyl(.64,1,[x,13.61,-8],steel);house.orb([1,1.13,1],[x,14.47,-8],white);
  }
  house.cyl(.17,6.7,[0,16.1,-8.4],white);
  for(const s of [-1,1])house.beam([1.3*s,13,-8.4],[0,16.82,-8.4],.09,steel);
  house.box([4.5,.21,.22],[0,16.87,-8.4],navy);
  house.box([2.82,.26,.26],[0,18.44,-8.4],white);
  house.orb([.18,.21,.18],[0,19.54,-8.4],'#f74a37');
  // 两侧制冷和循环泵站，甲板上的管道与泵体相连。
  for(const x of [-7.6,7.6]){
    house.box([3.4,2.14,3.12],[x,5.33,10.67],white);
    for(let i=-1;i<=1;i++) {
      house.cyl(.45,1.86,[x+i,5.51,13.05],teal);
      house.beam([x+i,6,13.05],[x+i,6,11.8],.17,'#aabdc7');
    }
    house.beam([x-1.5,5.31,13.68],[x+1.5,5.31,13.68],.22,safety);
  }
  house.finish();
  sign(devices.get('loads').group,'SeaAxis',7.2,1.14,[0,10.99,-4.31]);
  // 成排光伏组件。面板四周留铝边，倾角与支脚用同一局部坐标。
  const pv=parts(devices.get('pv').group);
  for(const side of [-1,1])for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const x=side*(9.1+i*2.25),z=-7.56+j*3.22;
    if(i===3&&j===0)continue;
    const y=7.87;
    pv.cyl(.086,3.7,[x,6.1,z],steel);
    pv.box([2.21,.14,3.11],[x,y,z],white,[.16,0,0]);
    pv.box([2.08,.1,2.97],[x,y+.085,z],'#0b397c',[.16,0,0]);
    for(const dz of [-1,-.5,0,.5,1])pv.box([2.09,.014,.024],[x,y+.147-dz*.161,z+dz],'#5a91bf',[.16,0,0]);
    for(const dx of [-.5,0,.5])pv.box([.02,.012,2.96],[x+dx,y+.155,z],'#5a91bf',[.16,0,0]);
  }
  pv.finish();
  // 中舱底座、观察窗、灯带及机柜。能源实体安装在中舱坐标原点。
  const room=devices.get('rectifier').group;
  const cab=parts(room);
  cab.box([13.5,.61,8.66],[0,4.62,6],navy);
  for(const x of [-6.29,6.29]) for(const z of [2.2,9.8]){
    cab.box([.27,5.98,.32],[x,7.39,z],white);
    cab.box([.31,1.4,.38],[x,5.48,z],safety);
  }
  for(const y of [5,10.21]){
    for(const z of [2.2,9.8])cab.box([13.16,.35,.38],[0,y,z],white);
    for(const x of [-6.35,6.35])cab.box([.28,.32,7.93],[x,y,6],teal);
  }
  cab.box([9,.96,.33],[0,10.28,9.96],navy);
  cab.finish();
  sign(room,'海天经纬   |   DC  750 V',8.76,.91,[0,10.28,10.138]);
  const glass=new THREE.Mesh(new THREE.BoxGeometry(12.67,5.12,7.54),new THREE.MeshStandardMaterial({
    color:'#65ddeb',transparent:true,opacity:.19,roughness:.2,metalness:.34,depthWrite:false
  }));
  glass.position.set(0,7.59,6);room.add(glass);
  m.finish();
}
