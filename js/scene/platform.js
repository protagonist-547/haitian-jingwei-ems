/** 海工平台程序化模型：六角网箱阵列、能源舱与八类设备共用一份遥测帧。 */
import * as THREE from 'three';
import { cutout, signed, unitName, alertUnit } from '../ui/alerts.js';
import { resourceIdle, windAt } from '../sim/devices.js';
import { buildIsland } from './island.js';
import { buildCages } from './cages.js';
import { sign, parts } from './structure.js';
import { CSS2DObject } from '../../vendor/three/examples/jsm/renderers/CSS2DRenderer.js';
import { COLORS, DEVICE_META, CONFIG } from '../config.js';

/** 创建完整平台；尺寸为展示比例，不作为工程施工尺寸。 */
export function createPlatform({ onSelect = () => {} } = {}) {
  const group = new THREE.Group();
  const plant = new THREE.Group(); group.add(plant);
  group.name = '深远海半潜式养殖平台';
  const devices = new Map(), rotors = [], floats = [], tidalRotors = [], socLights = [], navigationLights = [], exhaust = [];
  let focusId = null;
  const steel = '#557887', yellow = '#e7b92f', pale = '#c4d8dc', dark = '#163545';

  /** 每个模型独立材质，确保聚焦淡出与告警不会串色。 */
  function material(color, options = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.35, ...options });
  }
  function mesh(parent, geometry, color, position, options = {}) {
    const item = new THREE.Mesh(geometry, material(color, options));
    item.position.set(...position); parent.add(item); return item;
  }
  function box(parent, size, position, color, options) {
    return mesh(parent, new THREE.BoxGeometry(...size), color, position, options);
  }
  function cylinder(parent, radius, height, position, color, options) {
    return mesh(parent, new THREE.CylinderGeometry(radius, radius, height, 12), color, position, options);
  }
  function beam(parent, a, b, radius = 0.18, color = steel) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), delta = end.clone().sub(start);
    const item = cylinder(parent, radius, delta.length(), start.clone().add(end).multiplyScalar(0.5).toArray(), color);
    item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()); return item;
  }
  /** 设备锚点为世界坐标，标签、能流与相机都从此读取。 */
  function device(id, anchor, target, offset, flowAnchor) {
    const item = new THREE.Group(); item.name = id; item.userData.deviceId = id; plant.add(item);
    const name = DEVICE_META[id]?.name || '整流汇流舱';
    const color = COLORS[id] || '#64e5e4';
    const labelElement = document.createElement('button');
    labelElement.className = 'device-label'; labelElement.style.setProperty('--device-color', color);
    labelElement.dataset.deviceId = id;
    labelElement.innerHTML = `<span class="device-label-name">${name}</span><strong class="device-label-power">待采样</strong>`;
    labelElement.addEventListener('click', event => { event.stopPropagation(); onSelect(id); });
    const label = new CSS2DObject(labelElement); label.position.set(...anchor); item.add(label);
    const entry = { group: item, anchor: new THREE.Vector3(...anchor), target: new THREE.Vector3(...target), cameraOffset: new THREE.Vector3(...offset), flowAnchor: new THREE.Vector3(...flowAnchor), labelElement, label, materials: [] };
    devices.set(id, entry); return item;
  }

  const cages = buildCages(plant);
  const wind = device('wind', [-46.4, 24, -44.5], [-46.4, 21, -44.5], [34, 12, 100], [-46.4, 5, -44.5]);
  for (const [index, x, z] of [[0, -46.4, -44.5], [1, 46.4, -44.5]]) {
    const unit = new THREE.Group(); unit.userData.unitId = 'wind-' + (index + 1); wind.add(unit);
    const m=parts(unit);
    // 风机独立三桩重型浮座。检修梯桥在水面以上接入相邻网箱。
    m.cyl(3.46,1.45,[x,2.13,z],dark);m.cyl(3.58,.2,[x,2.92,z],pale);
    m.cyl(3.48,.4,[x,1.57,z],yellow);
    for(let j=0;j<3;j++){
      const a=(j/3+.25)*2*Math.PI,b=a+2*Math.PI/3;
      const f=(r,h,angle)=>[x+r*Math.cos(angle),h,z+r*Math.sin(angle)];
      m.cyl(.87,10.3,f(2.66,-2.5,a),yellow);
      m.cyl(1.18,.5,f(2.66,.34,a),dark);
      m.beam(f(2.66,-3.9,a),f(2.66,1.83,b),.27,steel);
    }
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6,b=(j+1)*Math.PI/6;
      m.rail([x+3.43*Math.cos(a),3,z+3.43*Math.sin(a)],[x+3.43*Math.cos(b),3,z+3.43*Math.sin(b)],.96,pale);
    }
    const d=Math.sign(x),dx=-d*.505;
    m.box([1.86,.32,9.48],[x+dx*7.43,2.43,-37.71],steel,[.101,dx,0]);
    for(const offset of [-.81,.81])m.rail([x+dx*3.12+offset,3,-41.8],[x+dx*11.71+offset,2.1,-33.45],.88,yellow);
    m.cyl(1.55,10,[x,-.9,z],yellow);m.cyl(1.62,1,[x,.8,z],dark);
    m.cyl(1.8,.66,[x,4,z],pale);m.cyl(1.29,3.4,[x,5.78,z],yellow);
    for(const y of [7.5,8.2,9,15.3,21.6,27.9])m.cyl(y<10?1.14:y<22?.97:.72,.12,[x,y,z],y<10?'#156781':steel);
    m.box([2.65,2.44,5.2],[x,33,z-.45],pale);
    m.box([2.69,.35,5.27],[x,32.55,z-.47],'#178baf');
    m.orb([1.3,1.23,.89],[x,33,z-3.02],pale);m.finish();
    mesh(unit, new THREE.CylinderGeometry(.47,1.12,25,24), '#edf5f5', [x,20,z]);
    const rotor = new THREE.Group(); rotor.position.set(x,33,z+2.6);unit.add(rotor);
    mesh(rotor,new THREE.SphereGeometry(1.32,16,12),'#e8f3f4',[0,0,.13]).scale.z=1.32;
    for(let j=0;j<3;j++){
      const blade=new THREE.Group();blade.rotation.z=j*Math.PI*2/3;rotor.add(blade);
      const shape=new THREE.Shape();shape.moveTo(-.39,.6);shape.bezierCurveTo(-.37,2.65,-1.43,2.99,-1,5);
      shape.lineTo(-.12,14.56);shape.quadraticCurveTo(.2,15.45,.32,14.49);shape.lineTo(.63,4);shape.lineTo(.36,.65);
      mesh(blade,new THREE.ExtrudeGeometry(shape,{depth:.16,bevelSize:.066,bevelThickness:.068,bevelSegments:2,curveSegments:7}),'#f7fbff',[0,0,0],{roughness:.41,metalness:.08});
      for(const y of [12.8,13.72])box(blade,[.7,.45,.34],[.045,y,.081],'#f04e33');
    }
    rotors.push({rotor,unit,index});
  }
  device('pv',[14.4,8.6,-4],[0,7.61,-3],[11,41,49],[12,7,-1]);

  const taps=[];
  const isolatedColor=new THREE.Color('#526573');
  const wave = device('wave', [-8.4, 2, 56.75], [0, .93, 55], [9, 16, 42], [0, 2, 56.75]);
  for (let i = 0; i < 4; i++) {
    const x = -8.4 + i * 5.6, z = 56.75;
    const mount=new THREE.Group();
    mount.userData.unitId='wave-'+(i+1);wave.add(mount);
    beam(mount, [x, 2.18, 53.48], [x, 2.18, 56.75], 0.25);
    // 往复直线机构的导向筒固定在外挑支架上，浮子沿中心轴升沉。
    const frame=parts(mount);
    frame.cyl(.16,7.5,[x,1,z],pale);
    for(const side of [-1,1]){
      frame.beam([x+side*1.24,2.19,53.44],[x,3.83,z],.115,steel);
      frame.beam([x+side*1.24,2.19,53.44],[x,2.19,z],.1,yellow);
    }
    frame.round(.39,1.57,[x,3.65,z],pale);
    for(let j=0;j<12;j++){
      const a=Math.PI*j/6;
      frame.beam([x+.387*Math.cos(a),3.05,z+.387*Math.sin(a)],[x+.387*Math.cos(a),3.73,z+.387*Math.sin(a)],.019,steel);
    }
    frame.round(.444,.12,[x,2.952,z],steel);
    frame.round(.217,.174,[x,4.687,z],dark);
    frame.cyl(.41,.21,[x,3.96,z],dark);
    frame.cyl(.4,.21,[x,4.45,z],yellow);frame.finish();
    const floater = new THREE.Group(); floater.position.set(x, 0.3, z); floater.userData.unitId = `wave-${i + 1}`; wave.add(floater);
    const hullProfile=[[0,-.7],[1.95,-.7],[2.08,-.664],[2.15,-.53],[2.15,.567],[2.096,.66],[1.991,.725],[0,.725]];
    mesh(floater,new THREE.LatheGeometry(hullProfile.map(([r,h])=>new THREE.Vector2(r,h)),48),yellow,[0,0,0],{roughness:.37});
    mesh(floater,new THREE.CylinderGeometry(2.17,2.17,.223,48), '#246188',[0,.3,0]);
    mesh(floater,new THREE.CylinderGeometry(.68,.68,1.4,40),'#bccfd7',[0,.8,0]);
    const rim=parts(floater);
    for(const y of [-.54,.58])rim.round(2.18,.099,[0,y,0],dark);
    rim.round(.73,.12,[0,1.507,0],steel);
    rim.round(.48,.078,[0,1.608,0],dark);
    rim.round(.252,.059,[0,1.665,0],pale);
    for(let j=0;j<16;j++){
      const a=j*Math.PI/8;
      const x=1.81*Math.cos(a),z=1.81*Math.sin(a);
      rim.cyl(.097,.036,[x,.748,z],dark);
      rim.cyl(.065,.112,[x,.784,z],steel);
      rim.cyl(.035,.011,[x,.843,z],pale);
      if(j%2===0){
        rim.cyl(.056,.067,[.569*Math.cos(a),1.59,.569*Math.sin(a)],dark);
        rim.box([.064,.012,.83],[1.342*Math.sin(a),.734,1.342*Math.cos(a)],'#ffe084',[0,a,0]);
      }
    }
    rim.round(.91,.15,[0,.86,0],dark);rim.round(.71,.12,[0,1.31,0],yellow);
    rim.finish();sign(floater,'W0'+(i+1),.95,.33,[0,0,2.18]);
    // 在导向筒与集电架之间显示各自的电缆、隔离触点与支路。分闸时粒子停在本支路。
    const wire=new THREE.CatmullRomCurve3([[x,4.07,z],[x+.53,4.45,z-.45],[x+.63,3.57,z-1.79],
      [x+.49,2.93,54.41],[x,2.69,54]].map(p=>new THREE.Vector3(...p)));
    const cable=mesh(mount,new THREE.TubeGeometry(wire,24,.069,8,false),dark,[0,0,0]);
    const tap=parts(mount);
    tap.box([1.04,.39,.95],[x,1.912,53.32],dark);
    tap.box([1.245,.129,1.12],[x,1.679,53.32],steel);
    tap.box([1.12,.36,1.54],[x,2.29,53.73],steel);
    tap.box([1.02,.13,1.42],[x,2.53,53.73],dark);
    for(const v of [-.25,.25]){
      tap.cyl(.138,.14,[x,2.65,53.75+v],yellow);
      tap.cyl(.085,.1,[x,2.747,53.75+v],pale);
    }
    tap.finish();
    const joint=new THREE.Group();joint.position.set(x,2.79,54);mount.add(joint);
    box(joint,[.18,.1,.635],[0,0,-.269],'#f4b056');
    // 双触点之间架一把可见的闸刀，赤色绝缘柄与载流电缆分开。
    box(joint,[.276,.15,.15],[0,.012,-.54],'#ec552f');
    const pulse=mesh(mount,new THREE.SphereGeometry(.122,10,8),'#95ffff',[0,0,0],{emissive:'#5ffdfb',emissiveIntensity:1.8});
    const ring=new THREE.Mesh(new THREE.RingGeometry(2.318,2.475,64),new THREE.MeshBasicMaterial({transparent:true,opacity:.9,toneMapped:false,depthWrite:false,side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2;ring.position.y=-.31;floater.add(ring);
    // 支路信号跟随机组状态，不允许镜头淡入在最后一帧重新点亮断路支路。
    ring.userData.signal=pulse.userData.signal=true;
    ring.visible=pulse.visible=false;taps.push({joint,ring,cable,pulse,wire,phase:0});
    floats.push(floater);
  }

  // 集电母排只与机组相连，不随其中一台的支路故障变色。
  beam(wave,[-8.55,2.67,53.32],[8.55,2.67,53.32],.095,dark);
  let selectedUnit=null;
  function highlightUnit(id){selectedUnit=id;}

  const tidal = device('tidal', [4.6, -11.6, -2.85], [0, -9.75, -2.85], [8, 3, 32], [4.6, -11.6, -2.85]);
  for (let i = 0; i < 2; i++) {
    // 两台导管式涡轮置于中央浮箱下方，转轴与来流同向，叶尖与导管之间保留间隙。
    const x=i?4.6:-4.6,unit=new THREE.Group();
    unit.position.set(x,-11.6,-2.85);unit.userData.unitId='tidal-'+(i+1);tidal.add(unit);
    const shell=parts(unit);
    shell.cyl(.29,8.9,[0,7.96,-.48],steel);
    for(const sign of [-1,1]){
      shell.beam([sign*2.08,2.86,-.48],[0,5.36,-.48],.187,pale);
      shell.beam([0,5.77,-.48],[sign*2.27,12.25,-.48],.156,steel);
      shell.cyl(.36,.27,[0,6.93+sign*1.8,-.48],yellow);
    }
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4,b=a+Math.PI/4;
      const at=(r,z,t=a)=>[r*Math.cos(t),r*Math.sin(t),z];
      shell.beam([0,0,-.84],at(3.31,-.67),.088,steel);
      shell.beam(at(3.35,.71),at(3.35,-.71),.093,pale);
      shell.beam(at(3.35,.71),at(3.35,-.71,b),.063,steel);
      shell.orb([.085,.085,.085],at(3.35,.952),pale);
    }
    shell.cyl(.43,2.1,[0,0,-.71],dark,[Math.PI/2,0,0]);
    shell.finish();
    for(const z of [-.72,.72]){
      mesh(unit,new THREE.TorusGeometry(3.34,.224,10,64),z>0?'#6095af':steel,[0,0,z],{metalness:.55});
      mesh(unit,new THREE.TorusGeometry(3.13,.048,8,64),yellow,[0,0,z+.06]);
    }
    const rotor=new THREE.Group();unit.add(rotor);
    const cap=mesh(rotor,new THREE.SphereGeometry(.54,24,16),'#a2bbcd',[0,0,.33]);
    cap.scale.z=1.65;
    mesh(rotor,new THREE.TorusGeometry(.537,.045,8,24),yellow,[0,0,.39]);
    const foil=new THREE.Shape();foil.moveTo(-.17,.34);foil.bezierCurveTo(-.78,.93,-.73,1.43,-.5,2.84);
    foil.quadraticCurveTo(-.45,3.08,-.25,2.97);foil.bezierCurveTo(.05,1.8,.39,1.52,.18,.34);
    const blade=new THREE.ExtrudeGeometry(foil,{depth:.072,bevelSize:.046,bevelThickness:.04,bevelSegments:2});
    for(let j=0;j<3;j++){
      const arm=new THREE.Group();arm.rotation.z=j*Math.PI*2/3;rotor.add(arm);
      mesh(arm,blade,'#ade0e6',[0,0,.056],{metalness:.5,roughness:.32}).rotation.y=.33;
      box(arm,[.285,.126,.1],[-.351,2.77,.22],yellow).rotation.y=.33;
    }
    tidalRotors.push(rotor);
  }

  const storage = device('storage', [-11.6, 8.66, 5.67], [-11.6, 6.25, 5.67], [9.3, 7, 15.8], [-9.3, 7.52, 6.7]);
  storage.position.set(7.53,.69,.5); storage.scale.set(.91,.85,.74);
  plant.add(devices.get('storage').label);
  // 液冷储能舱。检修门朝外，格栅在侧，顶置换热器与电量表均使用本舱坐标。
  const cabinet=parts(storage),coolingFans=[];
  const neutral=new THREE.Color('#9ab5bf'),lamp=neutral.clone(),signal=neutral.clone();
  let fanSpeed=0;
  const enamel='#bed3d6',trim='#255863',shell='#1c746f',inset='#123643';
  cabinet.box([8.96,4.19,5.98],[-21,6.52,7],shell);
  cabinet.box([9.3,.3,6.3],[-21,4.37,7],dark);
  cabinet.box([9.3,.26,6.34],[-21,8.76,7],trim);
  cabinet.box([9.28,.12,6.29],[-21,8.95,7],enamel);
  for(const x of [-25.39,-16.61])for(const z of [4.06,9.94]){
    cabinet.box([.28,4.42,.28],[x,6.55,z],enamel);
    for(const y of [4.43,8.81]){
      cabinet.box([.39,.33,.44],[x,y,z],steel);
      cabinet.box([.22,.12,.46],[x,y,z],dark);
    }
  }
  // 底部通风格栅、维修门把手与锁杆按检修分区对齐。
  for(const [i,x] of [-24.15,-22.05,-19.95,-17.85].entries()){
    cabinet.box([2.06,3.36,.14],[x,6.27,10.02],inset);
    cabinet.box([1.97,3.27,.14],[x,6.27,10.07],i===0||i===3?'#26736e':'#338e82');
    const signX=i%2?-1:1;
    for(const y of [4.91,6.13,7.55])cabinet.box([.12,.26,.17],[x-signX*.91,y,10.15],enamel);
    cabinet.box([1.32,.76,.18],[x,5.19,10.12],dark);
    for(let j=0;j<5;j++)cabinet.box([1.24,.065,.12],[x,4.91+.135*j,10.21],steel,[.29,0,0]);
    cabinet.box([.22,.63,.17],[x+signX*.67,6.10,10.18],inset);
    cabinet.box([.077,.37,.12],[x+signX*.67,6.12,10.28],yellow);
    if(i===0||i===3){
      cabinet.box([1.36,.76,.12],[x,7.17,10.15],inset);
      for(let j=0;j<4;j++)cabinet.box([1.23,.09,.14],[x,6.91+.17*j,10.22],steel,[.32,0,0]);
    }
  }
  for(const [x,info] of [[-22.05,'LFP'],[-19.95,'1.2 MWh']]){
    cabinet.box([1.83,.9,.18],[x,7.19,10.2],inset);
    sign(storage,info,1.76,.74,[x,7.19,10.3]);
  }
  cabinet.box([8.35,.57,.19],[-21,8.28,10.12],dark);
  for(let i=0;i<10;i++)socLights.push(box(storage,[.68,.24,.055],[-24.69+.82*i,8.28,10.23],'#0a282f',
    {emissive:'#3bffbf',emissiveIntensity:.85,metalness:.1}));
  for(const side of [-1,1]){
    const x=-21+side*4.48;
    for(const z of [5.71,8.29]){
      cabinet.box([.18,3.77,2.39],[x,6.56,z],enamel);
      cabinet.box([.21,3.54,2.23],[x+side*.025,6.56,z],trim);
      cabinet.box([.22,2.35,1.91],[x+side*.06,6.91,z],inset);
      for(let k=0;k<10;k++)cabinet.box([.15,.084,1.84],[x+side*.158,5.93+.219*k,z],steel,[0,0,-.33*side]);
      cabinet.box([.26,.29,.63],[x+side*.044,5.30,z],yellow);
    }
  }
  for(let i=0;i<18;i++)cabinet.box([.12,4.16,.13],[-25+i*.47,6.53,4],trim);
  for(const x of [-23.08,-18.92]){
    cabinet.box([3.61,.13,4.99],[x,9.05,7],trim);
    cabinet.box([3.43,.23,4.86],[x,9.17,7],enamel);
    for(const z of [5.87,8.13]){
      cabinet.round(1.09,.15,[x,9.31,z],steel);
      cabinet.round(.97,.105,[x,9.38,z],dark);
      // 叶片在固定格栅下绕各自的转轴运动。
      const fan=new THREE.Group(),blades=parts(fan);
      fan.position.set(x,9.47,z);fan.name='储能换热风扇';
      storage.add(fan);coolingFans.push(fan);
      for(let i=0;i<6;i++){
        const angle=i*Math.PI/3;
        blades.box([.74,.036,.25],[.49*Math.cos(angle),0,.49*Math.sin(angle)],'#77b7bb',[.08,-angle,0]);
      }
      blades.finish();
      for(let i=-4;i<=4;i++)cabinet.box([2*Math.sqrt(1-(i*.214)**2),.04,.047],[x,9.53,z+i*.214],steel);
      cabinet.cyl(.22,.12,[x,9.55,z],enamel);
    }
  }
  cabinet.finish();

  const diesel = device('diesel', [11.5, 9, 5.67], [11.5, 6.1, 5.67], [12, 8, 17], [10, 6.73, 6.8]);
  diesel.position.set(-7.2,1.19,12.57); diesel.scale.set(.85,.74,.68);
  plant.add(devices.get('diesel').label);
  const genset=parts(diesel);
  genset.box([9, 5, 8], [22, 6.6, -10], '#57636b');
  genset.box([9.2, 0.3, 8.2], [22, 9.2, -10], '#c97835');
  for (let i = 0; i < 6; i++) genset.box([6, 0.12, 0.16], [22, 5.2 + i * 0.4, -5.9], '#182d39');
  // 百叶进风、检修门、机组号和隔热排气套管。
  for(const x of [17.63,26.37])for(const z of [-13.88,-6.12])genset.box([.19,5.2,.22],[x,6.6,z],pale);
  for(const y of [4.2,8.94])genset.box([9.21,.22,8.13],[22,y,-10],dark);
  for(const z of [-11.93,-8.06]){
    genset.box([.19,3.99,3.12],[26.59,6.41,z],pale);
    genset.box([.21,3.66,2.78],[26.61,6.41,z],'#334853');
    for(let h=0;h<8;h++)genset.box([.27,.14,2.28],[26.64,6.67+h*.184,z],steel);
    genset.box([.32,.62,.13],[26.68,5.8,z+1.13],yellow);
  }
  for(const x of [20,24]){
    genset.cyl(.84,.23,[x,9.48,-11],steel);
    genset.cyl(.57,1.47,[x,10.13,-11],pale);
    for(const y of [9.83,10.69,11.53,12.08])genset.cyl(y<11?.614:.49,.091,[x,y,-11],dark);
  }
  genset.finish();
  sign(diesel,'DG     2 × 400 kW',4.6,.79,[22,8.14,-5.87]);
  for (let i = 0; i < 2; i++) {
    const x = 20 + i * 4;
    cylinder(diesel, 0.4, 3.4, [x, 10.4, -11], '#182d39');
    const light = mesh(diesel, new THREE.SphereGeometry(0.14, 8, 6), '#ff7133', [x, 7.88, -5.99], { emissive: '#f97316', emissiveIntensity: 0.1 });
    for (let j = 0; j < 4; j++) {
      const vapor = mesh(diesel, new THREE.SphereGeometry(0.3, 6, 4), '#9bbcc1', [x, 12.4 + j * 0.5, -11], { transparent: true, opacity: 0, depthWrite: false });
      vapor.userData.signal=true;
      exhaust.push({ vapor, x, index: i, phase: j / 4, light });
    }
  }

  device('loads', [0, 15, -7], [0, 9.8, -2], [25, 24, 51], [0, 6.85, -6]);
  device('rectifier', [0, 9.32, 6], [0, 6.7, 6], [12, 10, 21], [0, 8.2, 6]);
  buildIsland(plant,devices);
  const rectifierMount = new THREE.Group(); rectifierMount.position.set(0, 5.07, 6); rectifierMount.name = '装置安装坐标'; group.add(rectifierMount);
  for(const p of [[0,19.71,-8.4],[-46.4,34.36,-44.5],[46.4,34.36,-44.5],[-6.22,10.56,9.8],[6.22,10.56,9.8]]) {
    const light=mesh(plant,new THREE.SphereGeometry(.21,8,6),'#ffb425',p,{emissive:'#ffd98d',emissiveIntensity:.4});
    navigationLights.push(light);
  }
  // 预收集材质，动画循环不再遍历整棵场景树；后装配的整流装置不会被此列表淡出。
  const surfaces = [];
  plant.traverse(item => {
    if (!item.material) return;
    if (item.isMesh && !item.material.transparent) item.castShadow = item.receiveShadow = true;
    let owner = item;
    while (owner && !owner.userData.deviceId) owner = owner.parent;
    const id = owner?.userData.deviceId || null;
    if (id) item.userData.deviceId = id;
    let unitOwner = item;
    while (unitOwner && !unitOwner.userData.unitId) unitOwner = unitOwner.parent;
    const unitId = unitOwner?.userData.unitId;
    if (unitId) item.userData.unitId = unitId;
    let parent=item;
    while(parent && parent.userData.pen===undefined)parent=parent.parent;
    const record = { item, inCage:!!parent, material: item.material, id, unitId, opacity: item.material.opacity, transparent:item.material.transparent, depthWrite:item.material.depthWrite, tint:item.material.color?.clone(), emissive: item.material.emissive?.clone(), intensity: item.material.emissiveIntensity || 0 };
    surfaces.push(record); if (id) devices.get(id).materials.push(record);
  });

  /** 0..1过渡进度由相机状态机提供，目标以外结构平滑淡至原透明度的15%。 */
  function setFocus(id, progress = 1) {
    focusId = id;
    const field = id === 'farm' || id === 'dive';
    plant.visible = id !== 'rectifier' || progress < .99;
    for (const s of surfaces) {
      const nearby=id==='wave'&&selectedUnit&&s.unitId&&s.unitId!==selectedUnit;
      const keep = field || !id || (s.id === id && id !== 'rectifier'&&!nearby);
      const desired = keep ? s.opacity : s.opacity * (nearby?.63:.15);
      if (s.fromOpacity === undefined || s.focus !== id || s.selected !== selectedUnit) { s.fromOpacity = s.material.opacity; s.focus = id; s.selected=selectedUnit; }
      s.material.opacity = THREE.MathUtils.lerp(s.fromOpacity, desired, progress);
      // 自带透明度的网衣着色器和贴花在 opacity 为 1 时仍需混合。
      const transparent = s.transparent || s.material.opacity < 1;
      if (s.material.transparent !== transparent) { s.material.transparent = transparent; s.material.needsUpdate = true; }
      // 半透明的机械零件仍写入深度，避免多层梁柱叠加成不透明白块。
      s.material.depthWrite = s.depthWrite;
      if(s.tint)s.material.color.copy(s.tint).multiplyScalar(keep?1:1-(nearby?.61:.94)*progress);
    }
    if (progress === 1 || !id || field) {
      // 网箱内的水流、投饵和选中环各自管理显隐，由父级网箱统一淡出。
      for (const s of surfaces) if(!s.inCage&&!s.item.userData.signal)s.item.visible = !id || field || (Boolean(s.id) && id!=='rectifier');
    }
  }

  /** 空帧仅运行预览机械动作，标签保留待采样，不伪造遥测值。 */
  function update(frame,dt,units,camera,elapsed,schools) {
    cages.forEach((cage,i) => cage.update(units[i],elapsed,dt,camera.position.distanceToSquared(cage.cage.position)<10000,frame.environment.waveHeight,schools[i].mouths));
    const env = frame?.environment || { windSpeed: 8.5, waveHeight: 1.4, wavePeriod: 6.5, tidalVelocity: 1.2 };
    for (const { rotor, index } of rotors) {
      const localWind = windAt(env.windSpeed,index);
      if (localWind >= CONFIG.wind.cutIn && localWind <= CONFIG.wind.cutOut) rotor.rotation.z += dt * localWind * 0.1;
    }
    const waveData = frame?.devices.find(d => d.id === 'wave');
    floats.forEach((floater, i) => {
      if (!waveData?.units?.[i]?.fault && !(i === 0 && frame?.scenario?.weather === 'fault')) floater.position.y = 0.3 + Math.sin(elapsed * 2 * Math.PI / env.wavePeriod + i * 0.8) * env.waveHeight * 0.3;
    });
    tidalRotors.forEach(rotor => { rotor.rotation.z += dt * env.tidalVelocity * 1.1; });
    const hour = frame ? ((frame.clockTimeSec ?? frame.simTimeSec) / 3600) % 24 : 8;
    navigationLights.forEach(light => { light.material.emissiveIntensity = hour < 6 || hour >= 18 ? 2 : 0.25; });
    for (const e of exhaust) {
      const running = frame?.diesel?.[`unit${e.index + 1}`]?.running;
      const phase = (elapsed * 0.35 + e.phase) % 1;
      e.vapor.position.y = 12.3 + phase * 2.6; e.vapor.scale.setScalar(0.6 + phase * 1.8);
      e.vapor.visible=Boolean(running && (!focusId || focusId === 'diesel'));
      e.vapor.material.opacity=e.vapor.visible?(1-phase)*.13:0;
      e.light.material.emissiveIntensity = running ? 0.7 + Math.sin(elapsed * 5) * 0.5 : 0.05;
    }
    if (!frame) return;
    for (const [id, entry] of devices) {
      const data = frame.devices.find(d => d.id === id);
      const power = id === 'rectifier' ? frame.bus.renewableKw : id === 'storage' ? frame.storage.powerKw : id === 'loads' ? frame.bus.totalLoadKw : id === 'diesel' ? frame.diesel.unit1.powerKw + frame.diesel.unit2.powerKw : data?.powerKw;
      const cell=entry.labelElement.querySelector('.device-label-power');
      const faultUnit=alertUnit(data);
      const value=(faultUnit?faultUnit.powerKw.toFixed(2):id==='storage'?signed(power):(power??0).toFixed(1))+' kW';
      if(cell.textContent!==value)cell.textContent=value;
      const idle=resourceIdle(data,frame.environment);
      const label=entry.labelElement;
      const short={wind:'风电',pv:'光伏',tidal:'海流',wave:'波浪'};
      const stop=cutout(data,frame.environment,faultUnit?.id);
      const storageState=id==='storage'?(power<-.01?'放电':power>.01?'充电':'待机'):'';
      let title=DEVICE_META[id]?.name||'整流汇流舱';
      if(stop)title=(faultUnit?unitName(faultUnit.id):'风电')+' · '+stop;
      else if(faultUnit)title=unitName(faultUnit.id)+' · '+(faultUnit.fault?'隔离':faultUnit.recovering?'恢复观察':'出力波动');
      else if(storageState)title='储能'+storageState;
      else if(idle)title=short[id]+' · 待机';
      else if(short[id]&&data.alarm){
        title=short[id]+' · '+(data.fault?'故障隔离':data.recovering?'恢复观察':'出力波动');
        if(data.fault&&id==='wave')title='波浪 · '+data.units.filter(u=>!u.fault).length+'/'+data.units.length+' 并网';
      }
      // 窄屏用与多源汇入栏相同的简称，给塔架及相邻浮签留出空间。
      const fullTitle=title;
      if(innerWidth<=670){
        const subject=faultUnit?unitName(faultUnit.id):short[id];
        if(subject&&data?.alarm&&!data.fault)title=subject+(stop||(idle?'待机':data.recovering?'观察':'波动'));
        else if(innerWidth<=480&&!data?.alarm){
          if(storageState)title=storageState==='待机'?'储能':storageState;
          else if(idle)title=short[id]+'待机';
          else title=short[id]||({rectifier:'汇流',loads:'负载',diesel:'柴油机'})[id]||title;
        }
      }
      const name=label.querySelector('.device-label-name');
      if(name.textContent!==title)name.textContent=title;
      if(id==='wave')entry.anchor.x=faultUnit?floats[Number(faultUnit.id.split('-')[1])-1].position.x:0;
      label.classList.toggle('alarm',!!data?.alarm);
      label.classList.toggle('recovering',!!data?.recovering);
      label.classList.toggle('unpowered',idle);
      label.classList.toggle('isolated',!!data?.fault);
      label.classList.toggle('diesel-idle',id==='diesel'&&!power);
      const tip=data?.alarm?fullTitle+' · '+data.alarmReason:fullTitle;
      if(label.title!==tip)label.title=tip;
      const description=fullTitle+' '+value;
      if(label.getAttribute('aria-label')!==description)label.setAttribute('aria-label',description);
      for (const s of entry.materials) {
        if (!s.material.emissive || !s.emissive) continue;
        const unit = s.unitId && data?.units?.find(u => u.id === s.unitId);
        const alarm = unit ? unit.alarm || unit.fault : data?.alarm&&!data?.units?.some(u=>u.fault);
        if(id==='wave'&&s.tint&&focusId===id&&(!selectedUnit||selectedUnit===s.unitId)){
          s.material.color.copy(s.tint);
          if(unit?.fault)s.material.color.lerp(isolatedColor,.49);
        }
        if (alarm&&!idle) {
          s.material.emissive.set((unit||data).recovering?COLORS.recovering:COLORS.alarm);
          // 出力波动保留设备的材质与红色呼吸，故障隔离与保护切机采用更高强度。
          const protectedUnit=unit?.fault||(stop&&unit?.availableKw===0);
          const peak=focusId===id?.14:protectedUnit?.65:id==='wind'?.38:.13;
          s.material.emissiveIntensity=peak*(.66+.34*Math.sin(elapsed*6));
        }
        else { s.material.emissive.copy(s.emissive); if (id !== 'storage' && id !== 'diesel') s.material.emissiveIntensity = s.intensity; }
      }
    }
    // 格数对应电量，颜色与功率趋势一致。转速按负载平滑变化，仅作运行示意。
    const {powerKw,soc}=frame.storage,load=Math.min(1,Math.abs(powerKw)/CONFIG.storage.maxPowerKw);
    // 近零功率逐渐降低色彩饱和度，连续采样之间平滑换色。静止操作时直接显示选择结果。
    signal.set(powerKw<-.01?'#ffb74d':powerKw>.01?'#3bffbf':'#9ab5bf');
    signal.lerp(neutral,1-Math.min(1,Math.abs(powerKw)/4));
    lamp.lerp(signal,dt>0?1-Math.exp(-dt*10):1);
    socLights.forEach((light,i)=>{
      light.material.emissive.copy(lamp);
      light.material.emissiveIntensity=(.81+.58*load)*THREE.MathUtils.clamp(soc*socLights.length-i,0,1);
    });
    const target=Math.abs(powerKw)>.01?1+8*load:0;
    fanSpeed+=(target-fanSpeed)*(1-Math.exp(-dt*3));
    for(const fan of coolingFans)fan.rotation.y+=dt*fanSpeed;
    taps.forEach((tap,i)=>{
      const unit=waveData?.units?.[i];
      const fault=!!unit?.fault,selected=selectedUnit===unit?.id;
      const close=focusId==='wave';
      tap.joint.rotation.x=fault?1.48:0;
      tap.ring.visible=close&&(fault||selected);
      tap.ring.position.y=fault?.39:-.31;
      tap.ring.material.color.set(fault?'#ff6661':unit?.recovering?COLORS.recovering:'#6deff4');
      tap.cable.material.emissive.set(fault?'#fc4038':unit?.recovering?COLORS.recovering:close?'#32bea9':'#000000');
      tap.cable.material.emissiveIntensity=fault?.94:unit?.recovering?.58:close?(selected?.89:.42):0;
      tap.pulse.visible=close&&!fault&&unit?.powerKw>.01;
      if(tap.pulse.visible){
        tap.phase=(tap.phase+dt*(.33+unit.powerKw/25))%1;
        tap.wire.getPointAt(tap.phase,tap.pulse.position);
      }
    });
  }

  return { group, devices, rectifierMount, highlightUnit, taps, update, setFocus, cages, plant, rotors, floats, tidalRotors };
}
