// 功率驱动能流：管线与粒子共享实际汇入功率，储能按正充负放反转方向。
import * as THREE from 'three';
import { resourceIdle } from '../sim/devices.js';
import { pens } from '../sim/farm.js';
import { COLORS, DEVICE_META } from '../config.js';

export function createFlows(devices) {
  const group = new THREE.Group(); group.name = '多源功率流';
  const branches = [], dummy = new THREE.Object3D();
  const discharging=new THREE.Color('#ffae42');
  const dark=new THREE.Color('#053045'),idleColor=new THREE.Color('#92adbd'),white=new THREE.Color(0xffffff);
  const alertColor=new THREE.Color(COLORS.alarm),observing=new THREE.Color(COLORS.recovering);
  const hub = devices.get('rectifier').flowAnchor.clone();
  const vec=(x,y,z)=>new THREE.Vector3(x,y,z);
  // 两风机共用汇入口，波浪线沿前笼外缘走线，分笼线路接各自桥架。
  const paths = [
    ['wind',[vec(-46.4,5.6,-44.5),vec(-24,5,-34.5),vec(-15,7,-20),vec(-5,11.4,-12),hub]],
    ['wind',[vec(46.4,5.6,-44.5),vec(24,5,-34.5),vec(15,7,-20),vec(5,11.4,-12),hub]],
    ['pv',[devices.get('pv').flowAnchor.clone(),vec(9,9.6,1),hub]],
    ['wave',[vec(0,3,56.75),vec(-11,3.8,54),vec(-19,4.6,37),vec(-9.5,4.7,20.7),hub]],
    ['tidal',[devices.get('tidal').flowAnchor.clone(),vec(12,2.9,14),hub]],
    ['diesel',[devices.get('diesel').flowAnchor.clone(),vec(7,10,7),hub]],
    ['storage',[hub,vec(-7,10,7),devices.get('storage').flowAnchor.clone()]],
    ['loads',[hub,vec(0,10.1,0),devices.get('loads').flowAnchor.clone()]],
    ...pens.map(p=>['loads',[hub,vec(p.x*.27,10.65,p.z*.27),vec(p.x*.45+1.51*Math.cos(p.angle),5.24,p.z*.45-1.51*Math.sin(p.angle)),vec(p.x*.57+1.51*Math.cos(p.angle),3.7,p.z*.57-1.51*Math.sin(p.angle))]])
  ];
  for (const [index, [id, path]] of paths.entries()) {
    const curve = new THREE.CatmullRomCurve3(path);
    const supply=index>=8;
    const color = new THREE.Color(supply?'#7cffe0':COLORS[id]);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .45, depthWrite: false, depthTest:false,toneMapped:false });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, supply?.24:.192, 7, false), material); tube.renderOrder = 6;
    const jacket = new THREE.Mesh(new THREE.TubeGeometry(curve,48,supply?.415:.36,7,false),new THREE.MeshBasicMaterial({color:dark,depthTest:false,transparent:true,opacity:.78,depthWrite:false}));
    jacket.renderOrder=5;group.add(jacket);
    const points = new THREE.InstancedMesh(new THREE.SphereGeometry(.314, 8, 6), new THREE.MeshBasicMaterial({ color, transparent:true,depthTest:false,depthWrite:false,toneMapped:false }), 16);
    points.instanceMatrix.setUsage(THREE.DynamicDrawUsage); points.frustumCulled = false; points.renderOrder = 7;
    group.add(tube, points); branches.push({ id, index, curve, tube, jacket, points, color, phase: 0, powerKw: 0, direction: 1, count: 0 });
  }
  return { group, branches,
    update(frame, dt, elapsed) {
      if (!frame) return;
      const pulse=Math.abs(Math.sin(elapsed*6));
      for (const branch of branches) {
        const device = frame.devices.find(d => d.id === branch.id);
        const pen=branch.index-8;
        const power = branch.id === 'wind' ? device.units[branch.index].powerKw :
          pen>=0 ? frame.pens[pen].total : branch.id==='loads' ? frame.bus.totalLoadKw-frame.pens.reduce((s,u)=>s+u.total,0) : device.powerKw;
        const capacity=pen>=0?75:branch.id==='wind'?300:DEVICE_META[branch.id].ratedKw;
        const ratio = Math.abs(power)>.01?Math.min(1, Math.abs(power) / capacity):0;
        branch.powerKw = power; branch.direction = power < 0 ? -1 : 1;
        branch.count = ratio > 0 ? Math.max(1, Math.ceil(10 * ratio)) : 0;
        branch.phase = (branch.phase + dt * (.13 + ratio * .44) * branch.direction + 1) % 1;
        const idle=resourceIdle(device,frame.environment),alarm=device.alarm&&!idle;
        const color=idle?idleColor:alarm?(device.recovering?observing:alertColor):
          branch.id==='storage'&&power<-.01?discharging:branch.color;
        // 功率决定亮芯和流动粒子。保护切出后仍以外套脉冲示警，正常静风则保留暗线。
        const stopped=alarm&&ratio===0;
        branch.jacket.material.color.copy(stopped?color:dark);
        branch.jacket.material.opacity=stopped?.12+.33*pulse:ratio>0?.84:.14;
        branch.tube.material.color.copy(color);
        branch.tube.material.opacity=ratio>0?(alarm?.32+.36*pulse:.82+ratio*.16):.055;
        branch.points.material.color.copy(color).lerp(white,alarm?0:.75);
        branch.points.material.opacity=alarm?.8+.2*pulse:1;
        branch.points.count = branch.count;
        if (!group.visible||!branch.count) continue;
        for (let i = 0; i < branch.count; i++) {
          dummy.position.copy(branch.curve.getPointAt((branch.phase + i / branch.count) % 1)); dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),branch.curve.getTangentAt((branch.phase + i / branch.count) % 1));
          dummy.scale.set(1,1,2.32);dummy.updateMatrix(); branch.points.setMatrixAt(i, dummy.matrix);
        }
        branch.points.instanceMatrix.needsUpdate = true;
      }
    },
    setFocus(id) { group.visible = !id || id === 'farm'; },
  };
}
