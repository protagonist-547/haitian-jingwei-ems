/** 海工平台程序化模型：双浮筒、网箱、能源舱与八类设备共用一份遥测帧。 */
import * as THREE from 'three';
import { CSS2DObject } from '../../vendor/three/examples/jsm/renderers/CSS2DRenderer.js';
import { COLORS, DEVICE_META, CONFIG } from '../config.js';

/** 创建完整平台；尺寸为展示比例，不作为工程施工尺寸。 */
export function createPlatform({ onSelect = () => {} } = {}) {
  const group = new THREE.Group();
  group.name = '深远海半潜式养殖平台';
  const devices = new Map(), rotors = [], floats = [], tidalRotors = [], socLights = [], navigationLights = [], exhaust = [];
  let elapsed = 0, focusId = null;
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
  function lines(parent, points, color, opacity = 1) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    const item = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    parent.add(item); return item;
  }
  /** 设备锚点为世界坐标，标签、能流与相机都从此读取。 */
  function device(id, anchor, target, offset, flowAnchor) {
    const item = new THREE.Group(); item.name = id; item.userData.deviceId = id; group.add(item);
    const name = DEVICE_META[id]?.name || '多源汇流整流与储能装置';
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

  // 环形工作甲板保留网箱开口；双体浮筒和横向桁架可透过海面观察。
  for (const x of [-22, 22]) {
    box(group, [6.5, 5, 42], [x, -6, 0], '#244858');
    for (const z of [-21, 21]) {
      const cap = mesh(group, new THREE.SphereGeometry(3.25, 12, 8), '#244858', [x, -6, z]);
      cap.scale.set(1, 0.77, 0.8);
    }
  }
  for (const x of [-24, 24]) for (const z of [-16, 16]) {
    cylinder(group, 1.65, 11, [x, -0.8, z], yellow);
    cylinder(group, 1.72, 1.1, [x, 1.3, z], '#334c56');
    cylinder(group, 1.8, 0.35, [x, 4.2, z], pale);
  }
  for (const z of [-16, 16]) {
    beam(group, [-22, -5, z], [22, -5, z], 0.5);
    beam(group, [-22, -5, z], [22, 3.5, z], 0.3);
    beam(group, [22, -5, z], [-22, 3.5, z], 0.3);
    box(group, [56, 1.1, 10], [0, 3.6, z], '#597681');
    box(group, [56.2, 0.22, 0.28], [0, 4.22, z + Math.sign(z) * 4.9], yellow);
  }
  for (const x of [-24, 24]) box(group, [8, 1.1, 24], [x, 3.6, 0], '#597681');
  const railPoints = [];
  for (const z of [-20.5, 20.5]) {
    for (let x = -27; x < 28; x += 3) railPoints.push([x, 4.2, z], [x, 5.6, z]);
    railPoints.push([-27, 5.6, z], [27, 5.6, z], [-27, 4.9, z], [27, 4.9, z]);
  }
  for (const x of [-27.5, 27.5]) {
    for (let z = -18; z < 19; z += 3) railPoints.push([x, 4.2, z], [x, 5.6, z]);
    railPoints.push([x, 5.6, -20.5], [x, 5.6, 20.5], [x, 4.9, -20.5], [x, 4.9, 20.5]);
  }
  lines(group, railPoints, '#b7d5d6');

  // 八角深水网箱以线框和稀疏透明网衣同时表达水下体量。
  const cage = new THREE.Group(); group.add(cage);
  const net = mesh(cage, new THREE.CylinderGeometry(13, 11.5, 14, 8, 8, true), '#73c7d1', [0, -4, -3], { transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false });
  const wire = new THREE.LineSegments(new THREE.WireframeGeometry(net.geometry), new THREE.LineBasicMaterial({ color: '#52a7bb', transparent: true, opacity: 0.28 }));
  wire.position.copy(net.position); cage.add(wire);
  for (const y of [-11, 3]) for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, b = (i + 1) * Math.PI / 4, radius = y < 0 ? 11.5 : 13;
    beam(cage, [Math.cos(a) * radius, y, Math.sin(a) * radius - 3], [Math.cos(b) * radius, y, Math.sin(b) * radius - 3], y < 0 ? 0.12 : 0.3, y < 0 ? steel : yellow);
  }

  const wind = device('wind', [-24, 33, -16], [-24, 18, -16], [21, 10, 56], [-24, 7, -16]);
  for (const [index, x, z] of [[0, -24, -16], [1, 24, 16]]) {
    const unit = new THREE.Group(); unit.userData.unitId = `wind-${index + 1}`; wind.add(unit);
    mesh(unit, new THREE.CylinderGeometry(0.45, 1.1, 22, 12), pale, [x, 15.2, z]);
    cylinder(unit, 1.12, 0.7, [x, 5, z], '#21b5cc');
    box(unit, [2.2, 2, 4.6], [x, 27, z - 0.8], '#d4e6e9');
    const rotor = new THREE.Group(); rotor.position.set(x, 27, z + 1.7); unit.add(rotor);
    mesh(rotor, new THREE.SphereGeometry(0.8, 12, 8), '#d3edf0', [0, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Group(); blade.rotation.z = i * Math.PI * 2 / 3; rotor.add(blade);
      const shape = new THREE.Shape(); shape.moveTo(-0.3, 0.5); shape.lineTo(-0.65, 2); shape.lineTo(-0.3, 8); shape.lineTo(0.12, 8.7); shape.lineTo(0.28, 2); shape.lineTo(0.3, 0.5);
      const surface = new THREE.Mesh(new THREE.ShapeGeometry(shape), material('#e0f1f0', { side: THREE.DoubleSide, metalness: 0.15 })); blade.add(surface);
    }
    rotors.push({ rotor, unit, index });
  }

  const pv = device('pv', [-11, 9, -16], [-2, 7, -16], [12, 27, 42], [-11, 5.5, -15]);
  /** 光伏方阵保留蓝色电池片分格与铝合金边框。 */
  function panel(parent, x, y, z) {
    const panelGroup = new THREE.Group(); panelGroup.position.set(x, y, z); panelGroup.rotation.x = -0.24; parent.add(panelGroup);
    box(panelGroup, [3.5, 0.2, 2.4], [0, 0, 0], '#a6bec6');
    box(panelGroup, [3.3, 0.06, 2.2], [0, 0.13, 0], '#0a3975', { metalness: 0.72, roughness: 0.21 });
    const grid = [];
    for (let xg = -1.1; xg <= 1.2; xg += 0.55) grid.push([xg, 0.17, -1.08], [xg, 0.17, 1.08]);
    for (const zg of [-0.72, -0.36, 0, 0.36, 0.72]) grid.push([-1.64, 0.17, zg], [1.64, 0.17, zg]);
    lines(panelGroup, grid, '#4386a9', 0.8);
  }
  for (let x = -17; x <= -3; x += 4) for (const z of [-18, -14]) panel(pv, x, 5.1, z);

  const wave = device('wave', [-21, 4, 25], [0, 1, 24], [15, 20, 48], [-9, 3, 23]);
  for (let i = 0; i < 4; i++) {
    const x = -15 + i * 10, z = 24;
    beam(wave, [x, 4, 19], [x, 4, 25], 0.25);
    cylinder(wave, 0.16, 9, [x, 1.5, z], '#cbdde4');
    const floater = new THREE.Group(); floater.position.set(x, 0.3, z); floater.userData.unitId = `wave-${i + 1}`; wave.add(floater);
    cylinder(floater, 2.15, 1.45, [0, 0, 0], yellow);
    cylinder(floater, 2.17, 0.25, [0, 0.3, 0], '#246188');
    cylinder(floater, 0.68, 1.4, [0, 0.8, 0], '#c6d8de');
    floats.push(floater);
  }

  const tidal = device('tidal', [22, -5, -4], [15, -6, -3], [17, 5, 24], [15, -6, -3]);
  for (let i = 0; i < 2; i++) {
    const x = i ? 15 : -15, unit = new THREE.Group(); unit.position.set(x, -6, -2); unit.userData.unitId = `tidal-${i + 1}`; tidal.add(unit);
    beam(unit, [0, 1, 0], [0, 9, 0], 0.25);
    const duct = mesh(unit, new THREE.TorusGeometry(3.4, 0.35, 6, 24), '#637b94', [0, 0, 0]);
    duct.material.metalness = 0.65;
    const rotor = new THREE.Group(); unit.add(rotor);
    mesh(rotor, new THREE.SphereGeometry(0.55, 10, 8), '#c2b9e7', [0, 0, 0]);
    for (let j = 0; j < 3; j++) {
      const blade = box(rotor, [0.5, 2.9, 0.16], [0, 0, 0], '#8972bf');
      blade.position.set(Math.sin(j * 2 * Math.PI / 3) * 1.45, Math.cos(j * 2 * Math.PI / 3) * 1.45, 0);
      blade.rotation.z = -j * 2 * Math.PI / 3;
    }
    tidalRotors.push(rotor);
  }

  const storage = device('storage', [-21, 10, 7], [-21, 6.6, 7], [15, 10, 19], [-17, 5, 9]);
  box(storage, [9, 4.6, 6], [-21, 6.5, 7], '#2b7063');
  box(storage, [9.3, 0.25, 6.3], [-21, 8.9, 7], '#5e9587');
  for (let x = -25; x <= -17; x += 0.75) box(storage, [0.09, 4.2, 0.12], [x, 6.5, 10.08], '#438477');
  for (let i = 0; i < 10; i++) socLights.push(box(storage, [0.54, 0.35, 0.12], [-24.5 + i * 0.75, 8.3, 10.18], '#36e283', { emissive: '#22c55e', emissiveIntensity: 0.8 }));
  for (const x of [-24, -18]) box(storage, [1.8, 2.2, 0.12], [x, 6.2, 10.2], '#173e3d');

  const diesel = device('diesel', [22, 12, -10], [22, 6.8, -10], [16, 11, 21], [18, 5, -7]);
  box(diesel, [9, 5, 8], [22, 6.6, -10], '#57636b');
  box(diesel, [9.2, 0.3, 8.2], [22, 9.2, -10], '#c97835');
  for (let i = 0; i < 6; i++) box(diesel, [6, 0.12, 0.16], [22, 5.2 + i * 0.4, -5.9], '#182d39');
  for (let i = 0; i < 2; i++) {
    const x = 20 + i * 4;
    cylinder(diesel, 0.4, 3.4, [x, 10.4, -11], '#182d39');
    const light = mesh(diesel, new THREE.SphereGeometry(0.28, 8, 6), '#fb923c', [x, 12.3, -11], { emissive: '#f97316', emissiveIntensity: 0.1 });
    for (let j = 0; j < 4; j++) {
      const vapor = mesh(diesel, new THREE.SphereGeometry(0.3, 6, 4), '#9bbcc1', [x, 12.4 + j * 0.5, -11], { transparent: true, opacity: 0, depthWrite: false });
      exhaust.push({ vapor, x, index: i, phase: j / 4, light });
    }
  }

  // 生活舱、泵站、投喂、增氧、清洗、冷库及通信均作为可点负载实体。
  const loads = device('loads', [20, 10, 8], [20, 6, 8], [17, 12, 23], [18, 5, 9]);
  box(loads, [11, 6.4, 8], [8, 7.5, -16], '#a9c3ca');
  box(loads, [11.5, 0.3, 8.4], [8, 10.85, -16], pale);
  for (const y of [6.5, 9]) for (let x = 3.5; x < 13; x += 2) box(loads, [1.25, 1.1, 0.14], [x, y, -11.9], '#185477', { metalness: 0.7, roughness: 0.15 });
  for (const x of [4, 8, 12]) panel(pv, x, 11.2, -16);
  cylinder(loads, 0.15, 6, [8, 13.8, -18], pale);
  const dish = mesh(loads, new THREE.SphereGeometry(1.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#c8dce0', [8, 15, -18]);
  dish.rotation.x = -0.7;
  beam(loads, [6.5, 15.2, -18], [10, 15.2, -18], 0.09, pale);
  for (let i = 0; i < 2; i++) {
    cylinder(loads, 1.1, 2.2, [21 + i * 3.8, 5.5, 6], '#448eae');
    beam(loads, [21 + i * 3.8, 5.5, 6], [21 + i * 3.8, 5.5, 10], 0.35, '#64acbd');
    cylinder(loads, 0.8, 2, [20 + i * 3, 5.3, 14], '#7eaaa9');
  }
  cylinder(loads, 1.7, 4, [23, 6.4, 0], '#ccd7d7');
  mesh(loads, new THREE.ConeGeometry(1.7, 1.5, 12), '#b8cecf', [23, 9.1, 0]);
  beam(loads, [23, 8, 0], [17, 6.3, -2], 0.25, pale);
  box(loads, [6, 3.8, 5], [-13, 6.1, 16], '#a8cbd4');
  for (let i = 0; i < 6; i++) box(loads, [0.1, 3.3, 0.12], [-15.5 + i, 6.1, 18.6], '#769cae');
  box(loads, [2.4, 0.8, 1.5], [13, 2.5, -3], '#e0a645');
  for (const x of [12, 14]) cylinder(loads, 0.3, 0.8, [x, 2.1, -3], dark).rotation.z = Math.PI / 2;

  const rectifier = device('rectifier', [0, 12, 9], [0, 6.7, 9], [16, 12, 22], [0, 5.5, 9]);
  box(rectifier, [13.5, 0.5, 9], [0, 4.5, 9], '#193943');
  for (const x of [-6.5, 6.5]) for (const z of [5, 13]) cylinder(rectifier, 0.18, 6, [x, 7.4, z], '#b8d9dc');
  box(rectifier, [13.5, 0.15, 8.5], [0, 10.5, 9], '#6fc9d6', { transparent: true, opacity: 0.14, depthWrite: false });
  box(rectifier, [0.12, 5.5, 8.5], [-6.6, 7.5, 9], '#6fc9d6', { transparent: true, opacity: 0.08, depthWrite: false });
  box(rectifier, [13.5, 5.5, 0.12], [0, 7.5, 4.8], '#6fc9d6', { transparent: true, opacity: 0.08, depthWrite: false });
  const placeholder = box(rectifier, [8, 2.5, 4.5], [0, 6, 9], '#103c45', { emissive: '#22b8c7', emissiveIntensity: 0.25 });
  placeholder.name = '装置安装位';
  const rectifierMount = new THREE.Group(); rectifierMount.position.set(0, 5.4, 9); rectifierMount.name = '装置安装坐标'; group.add(rectifierMount);

  for (const x of [-27, 27]) for (const z of [-20, 20]) {
    const light = mesh(group, new THREE.SphereGeometry(0.2, 8, 6), '#e7f4c5', [x, 5.9, z], { emissive: '#d4f3b6', emissiveIntensity: 0.3 });
    navigationLights.push(light);
  }
  // 预收集材质，动画循环不再遍历整棵场景树；后装配的整流装置不会被此列表淡出。
  const surfaces = [];
  group.traverse(item => {
    if (!item.material) return;
    let owner = item;
    while (owner && !owner.userData.deviceId) owner = owner.parent;
    const id = owner?.userData.deviceId || null;
    if (id) item.userData.deviceId = id;
    let unitOwner = item;
    while (unitOwner && !unitOwner.userData.unitId) unitOwner = unitOwner.parent;
    const unitId = unitOwner?.userData.unitId;
    if (unitId) item.userData.unitId = unitId;
    const record = { item, material: item.material, id, unitId, opacity: item.material.opacity, emissive: item.material.emissive?.clone(), intensity: item.material.emissiveIntensity || 0 };
    surfaces.push(record); if (id) devices.get(id).materials.push(record);
  });

  /** 0..1过渡进度由相机状态机提供，目标以外结构平滑淡至原透明度的15%。 */
  function setFocus(id, progress = 1) {
    focusId = id;
    for (const s of surfaces) {
      const keep = !id || (s.id === id && id !== 'rectifier');
      const desired = keep ? s.opacity : s.opacity * 0.15;
      if (s.fromOpacity === undefined || s.focus !== id) { s.fromOpacity = s.material.opacity; s.focus = id; }
      s.material.opacity = THREE.MathUtils.lerp(s.fromOpacity, desired, progress);
      const transparent = s.material.opacity < 1;
      if (s.material.transparent !== transparent) { s.material.transparent = transparent; s.material.needsUpdate = true; }
      s.material.depthWrite = s.material.opacity >= 0.5;
    }
    for (const [key, entry] of devices) entry.label.visible = !id || key === id;
  }

  /** 空帧仅运行预览机械动作，标签保留待采样，不伪造遥测值。 */
  function update(frame, dt) {
    elapsed += dt;
    const env = frame?.environment || { windSpeed: 8.5, waveHeight: 1.4, wavePeriod: 6.5, tidalVelocity: 1.2 };
    for (const { rotor, index } of rotors) {
      const localWind = env.windSpeed * (1 + (index ? 1 : -1) * CONFIG.wind.spatialDifference);
      if (localWind >= CONFIG.wind.cutIn && localWind <= CONFIG.wind.cutOut) rotor.rotation.z += dt * localWind * 0.1;
    }
    const waveData = frame?.devices.find(d => d.id === 'wave');
    floats.forEach((floater, i) => {
      if (!waveData?.units?.[i]?.fault && !(i === 0 && frame?.scenario?.weather === 'fault')) floater.position.y = 0.3 + Math.sin(elapsed * 2 * Math.PI / env.wavePeriod + i * 0.8) * env.waveHeight * 0.3;
    });
    tidalRotors.forEach(rotor => { rotor.rotation.z += dt * env.tidalVelocity * 1.1; });
    socLights.forEach((light, i) => { light.material.emissiveIntensity = i < (frame?.storage.soc ?? 0.65) * 10 ? 0.9 : 0.03; });
    const hour = frame ? ((frame.clockTimeSec ?? frame.simTimeSec) / 3600) % 24 : 8;
    navigationLights.forEach(light => { light.material.emissiveIntensity = hour < 6 || hour >= 18 ? 2 : 0.25; });
    for (const e of exhaust) {
      const running = frame?.diesel?.[`unit${e.index + 1}`]?.running;
      const phase = (elapsed * 0.35 + e.phase) % 1;
      e.vapor.position.y = 12.3 + phase * 2.6; e.vapor.scale.setScalar(0.6 + phase * 1.8);
      e.vapor.material.opacity = running && (!focusId || focusId === 'diesel') ? (1 - phase) * 0.13 : 0;
      e.light.material.emissiveIntensity = running ? 0.7 + Math.sin(elapsed * 5) * 0.5 : 0.05;
    }
    if (!frame) return;
    for (const [id, entry] of devices) {
      const data = frame.devices.find(d => d.id === id);
      const power = id === 'rectifier' ? frame.bus.totalGenerationKw : id === 'storage' ? frame.storage.powerKw : id === 'loads' ? frame.bus.totalLoadKw : id === 'diesel' ? frame.diesel.unit1.powerKw + frame.diesel.unit2.powerKw : data?.powerKw;
      entry.labelElement.querySelector('.device-label-power').textContent = `${(power ?? 0).toFixed(1)} kW`;
      entry.labelElement.classList.toggle('alarm', !!data?.alarm);
      entry.labelElement.title = data?.alarm ? `波动告警：${data.alarmReason}` : entry.labelElement.querySelector('.device-label-name').textContent;
      for (const s of entry.materials) {
        if (!s.material.emissive || !s.emissive) continue;
        const unit = s.unitId && data?.units?.find(u => u.id === s.unitId);
        const alarm = unit ? unit.alarm || unit.fault : data?.alarm;
        if (alarm) { s.material.emissive.set(COLORS.alarm); s.material.emissiveIntensity = 0.35 + 0.45 * (Math.sin(elapsed * 6) * 0.5 + 0.5); }
        else { s.material.emissive.copy(s.emissive); if (id !== 'storage' && id !== 'diesel') s.material.emissiveIntensity = s.intensity; }
      }
    }
  }

  return { group, devices, rectifierMount, update, setFocus, removePlaceholder: () => { placeholder.visible = false; }, rotors, floats, tidalRotors };
}
