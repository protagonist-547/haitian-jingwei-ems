// 功率驱动能流：管线与粒子共享实际汇入功率，储能按正充负放反转方向。
import * as THREE from 'three';
import { COLORS, DEVICE_META } from '../config.js';

export function createFlows(devices) {
  const group = new THREE.Group(); group.name = '多源功率流';
  const branches = [], dummy = new THREE.Object3D();
  const hub = devices.get('rectifier').flowAnchor.clone();
  for (const id of ['wind', 'pv', 'wave', 'tidal', 'diesel', 'storage', 'loads']) {
    const endpoint = devices.get(id).flowAnchor.clone();
    const output = id === 'storage' || id === 'loads';
    const from = output ? hub.clone() : endpoint.clone(), to = output ? endpoint.clone() : hub.clone();
    const lift = Math.max(from.y, to.y) + 1.6;
    const curve = new THREE.CatmullRomCurve3([from, new THREE.Vector3(from.x, lift, from.z), new THREE.Vector3(to.x, lift, to.z), to]);
    const color = new THREE.Color(COLORS[id]);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .45, depthWrite: false });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 42, .07, 5, false), material); tube.renderOrder = 3;
    const points = new THREE.InstancedMesh(new THREE.SphereGeometry(.19, 6, 4), new THREE.MeshBasicMaterial({ color }), 16);
    points.instanceMatrix.setUsage(THREE.DynamicDrawUsage); points.frustumCulled = false; points.renderOrder = 4;
    group.add(tube, points); branches.push({ id, curve, tube, points, color, phase: 0, powerKw: 0, direction: 1, count: 0 });
  }
  return { group, branches,
    update(frame, dt, elapsed) {
      if (!frame) return;
      for (const branch of branches) {
        const device = frame.devices.find(d => d.id === branch.id);
        const power = branch.id === 'storage' ? frame.storage.powerKw : branch.id === 'loads' ? frame.bus.totalLoadKw : device?.powerKw || 0;
        const ratio = Math.min(1, Math.abs(power) / DEVICE_META[branch.id].ratedKw);
        branch.powerKw = power; branch.direction = power < 0 ? -1 : 1;
        branch.count = ratio > .001 ? Math.max(1, Math.ceil(16 * ratio)) : 0;
        branch.phase = (branch.phase + dt * ratio * .55 * branch.direction + 1) % 1;
        const alarm = device?.alarm; const color = alarm ? new THREE.Color(COLORS.alarm) : branch.color;
        branch.tube.material.color.copy(color); branch.points.material.color.copy(color);
        branch.tube.material.opacity = ratio > 0 ? (alarm ? .35 + .4 * Math.abs(Math.sin(elapsed * 6)) : .22 + ratio * .5) : .055;
        branch.points.count = branch.count;
        for (let i = 0; i < branch.count; i++) {
          dummy.position.copy(branch.curve.getPointAt((branch.phase + i / branch.count) % 1)); dummy.updateMatrix(); branch.points.setMatrixAt(i, dummy.matrix);
        }
        branch.points.instanceMatrix.needsUpdate = true;
      }
    },
    setFocus(id) { group.visible = !id || id === 'rectifier'; },
  };
}
