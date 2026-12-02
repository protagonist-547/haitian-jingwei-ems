/** 多源汇流整流与储能装置：原型外形、十四部件、四步剖视能流与爆炸图。 */
import * as THREE from 'three';
import { CSS2DObject } from '../../vendor/three/examples/jsm/renderers/CSS2DRenderer.js';
import { COLORS, CONFIG } from '../config.js';

const PARTS = [
  ['上盖板', '密封顶盖与螺钉结构；外形参考原型图片，防护等级尚待核实。', [0, 5.7, 0], [0, 3.25, 0]],
  ['控制与通信单元', '采集四类能源端口状态并执行本地能源管理指令。', [1.2, 3.9, -0.5], [3.25, 2.65, -1.2]],
  ['保护模块', '直流断路、熔断与故障端口隔离结构示意。', [2.1, 2.5, 0.5], [3.3, 2.6, 0.6]],
  ['多端口功率变换模块', '三组功率模块完成整流、直流变换与光伏最大功率点跟踪。', [-0.6, 3.4, -0.8], [-1.2, 2.5, -0.65]],
  ['直流母线汇流板', '铜排汇集各源功率，连接储能双向通道与负载输出。', [0, 1.6, 0], [0, 2.2, 1.4]],
  ['主机机箱', '承载各内部模块的钣金框架；尺寸及屏蔽能力为结构示意。', [0, 0, 0], [-4.9, 1.4, 0]],
  ['安装提手', '左右两侧工业提手，拆解时沿各自外侧展开。', [0, 0, 0], [-5.5, 1.6, 0]],
  ['风电接口模块', '风电输入经前端接口进入整流与功率变换模块。', [0, 0, 2.2], [-3.6, 1.1, 3.2]],
  ['光伏接口模块', '光伏输入通过独立通道接入直流变换与跟踪控制。', [0, 0, 2.2], [-1.2, 1.1, 3.2]],
  ['波浪/海流能接口模块', '海洋能共用端口为本演示接线假设，原型图标注为波浪能接口。', [0, 0, 2.2], [1.2, 1.1, 3.2]],
  ['储能接口模块', '连接磷酸铁锂储能双向通道；正功率充电、负功率放电。', [0, 0, 2.2], [3.6, 1.1, 3.2]],
  ['防水航空插头', '四路主连接器与两个辅助连接器；银色外壳与红色内芯。', [0, 0, 4.2], [0, 0.8, 4.4]],
  ['散热底板', '铝制底板及密集鳍片将功率模块热量传导至外部冷端。', [0, -1.8, 0], [0, -0.4, 0]],
  ['底座支架', '槽钢支架与安装螺栓，用于设备固定及减振支承。', [0, -3.3, 0], [0, -1, 0]],
];

/** 组件置于平台的装置安装坐标；自身几何尺寸只表达原型比例。 */
export function createRectifier({ onSelect = () => {}, onHover = () => {} } = {}) {
  const group = new THREE.Group(); group.name = '多源汇流整流与储能装置'; group.userData.deviceId = 'rectifier';
  const parts = [], branches = [], handleGroups = [], sparkDummy = new THREE.Object3D();
  const black = '#171f25', edge = '#5b6870', silver = '#b7c5cb', pcb = '#176b4f', copper = '#c98148';
  const highlightColor = new THREE.Color('#40c7db');
  let focused = false, dimmed = false, exploded = false, explodedAmount = 0, transition = null, step = 1, elapsed = 0, frame = null, hoveredId = null;

  /** 材质按部件独立保存，使步骤高亮与悬停不影响相邻模块。 */
  function surface(color, options = {}) {
    return new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.4, ...options });
  }
  function add(parent, geometry, color, position = [0, 0, 0], options = {}) {
    const object = new THREE.Mesh(geometry, surface(color, options)); object.position.set(...position); parent.add(object); return object;
  }
  function box(parent, size, position, color, options) {
    return add(parent, new THREE.BoxGeometry(...size), color, position, options);
  }
  function cylinder(parent, radius, height, position, color, options) {
    return add(parent, new THREE.CylinderGeometry(radius, radius, height, 12), color, position, options);
  }
  /** 散热鳍片、芯片和螺钉采用实例化，以减少完整平台的绘制调用。 */
  function repeated(parent, geometry, positions, color, options = {}) {
    const object = new THREE.InstancedMesh(geometry, surface(color, options), positions.length);
    const dummy = new THREE.Object3D();
    positions.forEach((position, i) => { dummy.position.set(...position); dummy.updateMatrix(); object.setMatrixAt(i, dummy.matrix); });
    parent.add(object); return object;
  }
  function bolts(parent, positions, radius = 0.095) {
    return repeated(parent, new THREE.CylinderGeometry(radius, radius, 0.09, 6), positions, '#aebbc1');
  }
  function pipe(parent, points, color, radius = 0.055) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    return add(parent, new THREE.TubeGeometry(curve, 16, radius, 6, false), color);
  }

  for (let i = 0; i < PARTS.length; i++) {
    const [name, description, offset, anchor] = PARTS[i], partGroup = new THREE.Group();
    partGroup.name = name; partGroup.userData.partId = i + 1; partGroup.userData.deviceId = 'rectifier'; group.add(partGroup);
    parts.push({ id: i + 1, name, description, group: partGroup, base: new THREE.Vector3(), offset: new THREE.Vector3(...offset), anchor: new THREE.Vector3(...anchor), materials: [] });
  }
  const part = id => parts[id - 1].group;

  // 上盖保留微厚边沿、周边螺钉和黄色铭牌；铭牌仅标示结构用途。
  box(part(1), [10.3, 0.15, 5.6], [0, 3.25, -0.1], black, { roughness: 0.72 });
  for (const x of [-5.08, 5.08]) box(part(1), [0.1, 0.24, 5.5], [x, 3.18, -0.1], edge);
  const coverBolts = [];
  for (const x of [-4.8, -2.4, 0, 2.4, 4.8]) for (const z of [-2.6, 2.4]) coverBolts.push([x, 3.37, z]);
  bolts(part(1), coverBolts, 0.07);
  const signCanvas = document.createElement('canvas'); signCanvas.width = 512; signCanvas.height = 160;
  const signContext = signCanvas.getContext('2d'); signContext.fillStyle = '#e7c832'; signContext.fillRect(0, 0, 512, 160);
  signContext.fillStyle = '#15232a'; signContext.font = 'bold 48px Microsoft YaHei'; signContext.textAlign = 'center'; signContext.fillText('海天经纬', 256, 64);
  signContext.font = '28px Microsoft YaHei'; signContext.fillText('多源汇流 · 结构示意', 256, 121);
  const signTexture = new THREE.CanvasTexture(signCanvas); signTexture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.52), new THREE.MeshBasicMaterial({ map: signTexture }));
  sign.rotation.x = -Math.PI / 2; sign.position.set(3.3, 3.34, -1.7); part(1).add(sign);

  // 控制板包含主控芯片、端子排、接线插座与状态灯。
  box(part(2), [2.15, 0.12, 1.65], [3.35, 2.68, -1.3], pcb);
  repeated(part(2), new THREE.BoxGeometry(0.4, 0.15, 0.45), [[2.9, 2.82, -1.3], [3.6, 2.82, -1.2], [3.4, 2.82, -1.8]], '#111b21');
  repeated(part(2), new THREE.BoxGeometry(0.15, 0.12, 0.14), Array.from({ length: 8 }, (_, i) => [2.5 + i * 0.23, 2.81, -0.62]), '#b7b89b');
  box(part(2), [0.55, 0.28, 0.32], [4, 2.9, -1.8], '#bacbd0');
  const controlLED = cylinder(part(2), 0.07, 0.08, [2.55, 2.81, -1.8], '#61dd80', { emissive: '#22c55e', emissiveIntensity: 1 });
  bolts(part(2), [[2.4, 2.8, -2], [4.3, 2.8, -2], [2.4, 2.8, -0.6], [4.3, 2.8, -0.6]], 0.06);

  // 两个白色直流断路器与透明熔断器盒对应原型右侧保护区域。
  for (const x of [2.65, 3.65]) {
    box(part(3), [0.72, 0.9, 0.9], [x, 2.57, 0.35], '#d8ddd7');
    box(part(3), [0.24, 0.32, 0.14], [x, 2.7, 0.87], '#26353e');
    box(part(3), [0.48, 0.14, 0.35], [x, 3.05, 0.25], '#8a989c');
    pipe(part(3), [[x, 2.5, 0.8], [x + 0.2, 2.1, 1.2], [x, 2.1, 1.65]], '#ec8429', 0.07);
  }
  box(part(3), [0.75, 0.7, 0.85], [4.3, 2.5, 0.45], '#b6dce2', { transparent: true, opacity: 0.35, depthWrite: false });
  repeated(part(3), new THREE.CylinderGeometry(0.07, 0.07, 0.52, 8), [[4.1, 2.5, 0.45], [4.35, 2.5, 0.45], [4.55, 2.5, 0.45]], '#c99247');

  // 三组独立功率模块、绿色驱动板和纵向散热鳍片。
  const moduleX = [-3.5, -1.25, 1], fins = [], moduleBolts = [];
  repeated(part(4), new THREE.BoxGeometry(1.95, 0.12, 2.25), moduleX.map(x => [x, 2.15, -0.7]), pcb);
  repeated(part(4), new THREE.BoxGeometry(1.8, 0.5, 2.05), moduleX.map(x => [x, 2.47, -0.7]), silver);
  for (const x of moduleX) {
    for (let i = 0; i < 13; i++) fins.push([x - 0.79 + i * 0.13, 2.83, -0.85]);
    for (const dx of [-0.78, 0.78]) for (const z of [-1.58, 0.18]) moduleBolts.push([x + dx, 2.8, z]);
    box(part(4), [1.5, 0.28, 0.33], [x, 2.58, 0.23], '#8e9ca5');
    pipe(part(4), [[x, 2.3, 0.45], [x, 2.25, 0.9], [x, 2.2, 1.22]], '#e6872d', 0.07);
  }
  repeated(part(4), new THREE.BoxGeometry(0.055, 0.27, 1.5), fins, '#b9c7ca');
  bolts(part(4), moduleBolts, 0.07);

  // 双层铜排与绝缘支柱保留明显暖金属色，便于第三步定位。
  for (const z of [1.1, 1.7]) {
    box(part(5), [8.7, 0.14, 0.3], [-0.1, 2.02, z], copper, { metalness: 0.9, roughness: 0.26 });
    for (const x of [-4, -2, 0, 2, 4]) {
      cylinder(part(5), 0.13, 0.4, [x, 1.77, z], '#dfded0');
      cylinder(part(5), 0.14, 0.12, [x, 2.15, z], silver);
    }
  }
  box(part(5), [0.28, 0.14, 1], [4.1, 2.02, 1.4], copper);
  pipe(part(5), [[4.1, 2, 1.4], [4.6, 2, 0], [4.6, 1.3, -2.9]], '#a9d6dc', 0.09);
  const outputSocket = cylinder(part(5), 0.22, 0.55, [4.6, 1.3, -2.9], silver); outputSocket.rotation.x = Math.PI / 2;

  // 主机箱使用开放顶面的钣金壁，聚焦时执行透明剖视。
  box(part(6), [10, 0.18, 5.4], [0, 0, 0], black);
  for (const x of [-4.95, 4.95]) box(part(6), [0.16, 3, 5.4], [x, 1.5, 0], black);
  for (const z of [-2.65, 2.65]) box(part(6), [10, 3, 0.16], [0, 1.5, z], black);
  for (const x of [-5.02, 5.02]) for (const z of [-2.66, 2.66]) box(part(6), [0.1, 3.15, 0.1], [x, 1.5, z], edge);
  bolts(part(6), [[-4.7, 0.18, -2.3], [4.7, 0.18, -2.3], [-4.7, 0.18, 2.3], [4.7, 0.18, 2.3]], 0.12);

  // 安装提手采用左右两个子组，使单个标准部件可分别向两侧展开。
  for (const side of [-1, 1]) {
    const handle = new THREE.Group(); handle.position.x = side * 5.3; part(7).add(handle);
    box(handle, [1.25, 0.2, 0.2], [side * 0.3, 1.6, -0.8], '#29373e');
    box(handle, [1.25, 0.2, 0.2], [side * 0.3, 1.6, 0.8], '#29373e');
    box(handle, [0.2, 0.2, 1.8], [side * 0.85, 1.6, 0], '#3c4c54');
    handleGroups.push({ group: handle, side, baseX: handle.position.x });
  }

  // 前面板四个凸起接口保持原型从左到右的风、光、海洋能、储能顺序。
  const portX = [-3.6, -1.2, 1.2, 3.6], portColors = [COLORS.wind, COLORS.pv, COLORS.wave, COLORS.storage];
  for (let i = 0; i < 4; i++) {
    const parent = part(i + 8), x = portX[i];
    box(parent, [2, 2.3, 0.16], [x, 1.13, 2.8], '#28383f');
    box(parent, [1.6, 1.8, 1.55], [x, 1.3, 3.4], '#222d34');
    box(parent, [1.4, 0.15, 1.4], [x, 2.24, 3.4], '#46545d');
    const portFins = Array.from({ length: 10 }, (_, j) => [x - 0.57 + j * 0.127, 2.33, 3.4]);
    repeated(parent, new THREE.BoxGeometry(0.035, 0.11, 1.15), portFins, '#697981');
    box(parent, [1.22, 1.28, 0.13], [x, 1.25, 4.23], '#131e25');
    cylinder(parent, 0.065, 0.04, [x + 0.46, 1.8, 4.32], portColors[i], { emissive: portColors[i], emissiveIntensity: 1 }).rotation.x = Math.PI / 2;
    const screw = repeated(parent, new THREE.CylinderGeometry(0.07, 0.07, 0.06, 6), [[x - 0.8, 0.15, 2.95], [x + 0.8, 0.15, 2.95]], '#a0adb3');
    screw.name = '接口固定螺钉';
  }

  // 航空插头以多面柱体表达滚花外壳，红色内芯和中心接点独立呈现。
  for (const x of portX) {
    const socket = cylinder(part(12), 0.28, 0.45, [x, 0.9, 4.44], silver); socket.rotation.x = Math.PI / 2;
    const collar = cylinder(part(12), 0.32, 0.14, [x, 0.9, 4.56], '#d4dde0'); collar.rotation.x = Math.PI / 2;
    const insert = cylinder(part(12), 0.2, 0.04, [x, 0.9, 4.69], '#ad342d'); insert.rotation.x = Math.PI / 2;
    const inner = cylinder(part(12), 0.13, 0.045, [x, 0.9, 4.72], '#58201e'); inner.rotation.x = Math.PI / 2;
    for (const dx of [-0.07, 0.07]) {
      const pin = cylinder(part(12), 0.025, 0.05, [x + dx, 0.9, 4.76], '#ddb56d'); pin.rotation.x = Math.PI / 2;
    }
  }
  for (const x of [-4.6, 4.6]) {
    const auxiliary = cylinder(part(12), 0.12, 0.32, [x, 0.35, 3.1], silver); auxiliary.rotation.x = Math.PI / 2;
  }

  // 底部挤压铝散热板与两根槽钢支架，爆炸时按层次向下分离。
  box(part(13), [10.5, 0.22, 5.8], [0, -0.25, 0.15], silver);
  repeated(part(13), new THREE.BoxGeometry(0.075, 0.42, 5.6), Array.from({ length: 48 }, (_, i) => [-5.04 + i * 0.215, -0.55, 0.15]), '#91a7b2');
  bolts(part(13), [[-4.9, -0.08, -2.5], [4.9, -0.08, -2.5], [-4.9, -0.08, 2.8], [4.9, -0.08, 2.8]], 0.13);
  for (const x of [-4.1, 4.1]) {
    box(part(14), [0.85, 0.35, 7], [x, -1, 0.4], '#263841');
    box(part(14), [1.6, 0.15, 0.75], [x, -1.12, -2.9], '#35444c');
    box(part(14), [1.6, 0.15, 0.75], [x, -1.12, 3.7], '#35444c');
    bolts(part(14), [[x, -0.93, -2.9], [x, -0.93, 3.7]], 0.13);
  }

  // 标签采用左右七行固定锚点，引线终点跟随部件位移，避免名称叠在模型内部。
  const labelGroup = new THREE.Group(); labelGroup.name = '爆炸图引线标注'; group.add(labelGroup);
  const labelColumns = [[1, 4, 5, 6, 7, 13, 14], [2, 3, 8, 9, 10, 11, 12]];
  labelColumns.forEach((ids, column) => ids.forEach((id, row) => {
    const record = parts[id - 1], side = column ? 1 : -1;
    const labelElement = document.createElement('button'); labelElement.className = 'part-label'; labelElement.dataset.partId = id;
    labelElement.innerHTML = `<span>${String(id).padStart(2, '0')}</span>${record.name}`;
    labelElement.addEventListener('pointerenter', event => { hoveredId = id; onHover({ ...payload(record), x: event.clientX, y: event.clientY }); });
    labelElement.addEventListener('pointermove', event => onHover({ ...payload(record), x: event.clientX, y: event.clientY }));
    labelElement.addEventListener('pointerleave', () => { hoveredId = null; onHover(null); });
    labelElement.addEventListener('click', event => { event.stopPropagation(); hoveredId = id; onHover({ ...payload(record), x: event.clientX, y: event.clientY }); });
    const label = new CSS2DObject(labelElement); label.position.set(side * 8.7, 8.5 - row * 1.6, 3.4); labelGroup.add(label);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#55c5db', transparent: true, opacity: 0.7, depthTest: false }));
    line.renderOrder = 5; labelGroup.add(line); record.label = label; record.labelElement = labelElement; record.line = line; record.side = side;
  }));
  labelGroup.visible = false;

  for (const record of parts) record.group.traverse(object => {
    object.userData.partId = record.id; object.userData.deviceId = 'rectifier';
    if (!object.material) return;
    record.materials.push({ material: object.material, opacity: object.material.opacity, emissive: object.material.emissive?.clone(), intensity: object.material.emissiveIntensity || 0 });
  });

  const flowGroup = new THREE.Group(); flowGroup.name = '装置内部能量路径'; group.add(flowGroup);
  /** 内部光点在输入阶段保持分源颜色，变换后统一采用母线青色。 */
  function flow(stage, id, points, color) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.035, 5, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false }));
    const sparks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 6, 4), new THREE.MeshBasicMaterial({ color, depthTest: false }), 5);
    tube.renderOrder = 6; sparks.renderOrder = 7; sparks.frustumCulled = false;
    flowGroup.add(tube, sparks); branches.push({ stage, id, curve, tube, sparks, phase: 0 });
  }
  for (let i = 0; i < 4; i++) flow(1, ['wind', 'pv', 'ocean', 'storage'][i], [[portX[i], 0.9, 4.8], [portX[i], 1.2, 3.5], [portX[i], 2.25, 1.5], [i < 3 ? moduleX[i] : 3.6, 2.5, -0.3]], portColors[i]);
  for (const x of moduleX) flow(2, 'generation', [[x, 2.8, -1], [x, 3, 0.3], [x, 2.3, 1.1], [0, 2.3, 1.4]], '#68f0ec');
  flow(3, 'generation', [[-4, 2.2, 1.1], [-1, 2.2, 1.1], [2, 2.2, 1.1], [4.1, 2.2, 1.4]], '#69f4ef');
  flow(4, 'storage', [[1.5, 2.25, 1.7], [3.6, 2.3, 2], [3.6, 1.1, 3.5], [3.6, 0.9, 4.8]], COLORS.storage);
  flow(4, 'loads', [[-2, 2.25, 1.7], [4.1, 2.25, 1.7], [4.6, 2, 0], [4.6, 1.3, -3.5]], COLORS.loads);

  function power(id) {
    if (!frame) return 0;
    if (id === 'storage') return frame.storage.powerKw;
    if (id === 'loads') return frame.bus.totalLoadKw;
    if (id === 'generation') return frame.bus.totalGenerationKw;
    if (id === 'ocean') return power('wave') + power('tidal');
    return frame.devices.find(d => d.id === id)?.powerKw || 0;
  }
  /** 遥测直接引用统一帧；温度仅作示意估算并明确标明。 */
  function payload(record) {
    let telemetry = '等待仿真采样';
    if (frame) {
      const voltage = frame.bus.voltageV, temperature = 35 + Math.min(30, frame.bus.conversionLossKw * 0.55);
      if (record.id === 1) telemetry = '结构参考原型图片；防护等级待核实';
      if (record.id === 2) telemetry = `仿真心跳 ${Math.floor(frame.simTimeSec)} 秒；通信接口预留`;
      if (record.id === 3) telemetry = frame.devices.some(d => d.units?.some(u => u.fault)) ? '故障源已隔离；其余支路闭合（仿真）' : '保护支路正常闭合（仿真）';
      if (record.id === 4) telemetry = `模型变换效率 ${((1 - CONFIG.bus.lossFraction) * 100).toFixed(1)}%；示意温度 ${temperature.toFixed(1)} ℃`;
      if (record.id === 5) telemetry = `${voltage.toFixed(1)} V；汇流电流 ${(frame.bus.totalGenerationKw * 1000 / voltage).toFixed(1)} A（等效直流）`;
      if (record.id === 6) telemetry = '钣金机箱结构示意；几何非实测尺寸';
      if (record.id === 7) telemetry = '左右提手已分别展开；承载能力待核实';
      if (record.id >= 8 && record.id <= 11) {
        const id = ['wind', 'pv', 'ocean', 'storage'][record.id - 8], device = frame.devices.find(d => d.id === id);
        const portVoltage = device?.voltageV || voltage, portPower = power(id);
        telemetry = `${portVoltage.toFixed(1)} V / ${(portPower * 1000 / portVoltage).toFixed(1)} A / ${portPower.toFixed(1)} kW（等效端口）`;
        if (id === 'storage') telemetry += portPower >= 0 ? ' · 充电' : ' · 放电';
      }
      if (record.id === 12) telemetry = '四路主接口与两路辅口；防水等级待核实';
      if (record.id === 13) telemetry = `示意底板温度 ${(temperature - 4).toFixed(1)} ℃；非实测热仿真`;
      if (record.id === 14) telemetry = '底座固定与减振结构示意';
    }
    return { id: record.id, name: record.name, description: record.description, telemetry };
  }
  function hover(intersection) {
    let object = intersection?.object;
    while (object && !object.userData.partId) object = object.parent;
    hoveredId = object?.userData.partId || null;
    return hoveredId ? payload(parts[hoveredId - 1]) : null;
  }
  function setExploded(value) {
    if (exploded === value) return;
    exploded = value; transition = { from: explodedAmount, to: value ? 1 : 0, time: 0 }; hoveredId = null; onHover(null);
  }
  function setFocused(value) {
    focused = value;
    if (!value) { setExploded(false); hoveredId = null; onHover(null); }
  }
  function setStep(value) { step = Math.max(1, Math.min(4, Math.round(value))); }
  function setDimmed(value) { dimmed = value; }

  /** 展开与收回均使用一秒三次缓动；光流随本帧功率调整方向与速度。 */
  function update(nextFrame, dt) {
    frame = nextFrame || frame; elapsed += dt;
    if (transition) {
      transition.time += dt; const t = Math.min(1, transition.time), k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      explodedAmount = THREE.MathUtils.lerp(transition.from, transition.to, k); if (t === 1) transition = null;
    }
    const activeParts = step === 1 ? [8, 9, 10, 11, 12] : step === 2 ? [4] : step === 3 ? [5] : [5, 11];
    for (const record of parts) {
      record.group.position.copy(record.base).addScaledVector(record.offset, explodedAmount);
      const highlighted = record.id === hoveredId || (focused && !exploded && activeParts.includes(record.id));
      for (const entry of record.materials) {
        const { material } = entry;
        const cutaway = focused && explodedAmount < 0.01 && (record.id === 1 || record.id === 6);
        material.opacity = (cutaway ? (record.id === 1 ? 0.09 : 0.2) : entry.opacity) * (dimmed ? 0.15 : 1);
        // 透明模式改变后需重建着色器，否则旧的全不透明程序仍会强制输出不透明像素。
        const transparent = material.opacity < 1;
        if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
        material.depthWrite = material.opacity >= 0.5;
        if (material.emissive) {
          material.emissive.copy(highlighted ? highlightColor : entry.emissive);
          material.emissiveIntensity = highlighted ? 0.35 + 0.2 * Math.sin(elapsed * 3) : entry.intensity;
        }
      }
      const positions = record.line.geometry.attributes.position;
      const start = record.anchor.clone().add(record.group.position), end = record.label.position;
      positions.setXYZ(0, start.x, start.y, start.z);
      positions.setXYZ(1, record.side * 6.8, end.y, end.z - 0.2);
      positions.setXYZ(2, end.x, end.y, end.z);
      positions.needsUpdate = true; record.line.geometry.computeBoundingSphere();
      record.labelElement.classList.toggle('active', record.id === hoveredId);
      // 当前CSS2D渲染器不继承父组可见性，必须逐个控制标签对象。
      record.label.visible = focused && explodedAmount > 0.85;
    }
    handleGroups.forEach(handle => { handle.group.position.x = handle.baseX + handle.side * 1.7 * explodedAmount; });
    labelGroup.visible = focused && explodedAmount > 0.85;
    flowGroup.visible = focused && explodedAmount < 0.05;
    controlLED.material.emissiveIntensity = Math.sin(elapsed * 4) > 0 ? 1 : 0.25;
    for (const branch of branches) {
      const active = branch.stage === step, p = power(branch.id), ratio = Math.min(1, Math.abs(p) / 500);
      branch.tube.visible = active; branch.sparks.visible = active && Math.abs(p) > 0.01;
      const direction = branch.id === 'storage' ? (step === 1 ? (p < 0 ? 1 : -1) : (p < 0 ? -1 : 1)) : 1;
      branch.phase = (branch.phase + dt * (0.08 + ratio * 0.5) * direction + 1) % 1;
      branch.sparks.count = Math.max(1, Math.ceil(5 * ratio));
      for (let i = 0; i < branch.sparks.count; i++) {
        sparkDummy.position.copy(branch.curve.getPointAt((branch.phase + i / branch.sparks.count) % 1)); sparkDummy.updateMatrix(); branch.sparks.setMatrixAt(i, sparkDummy.matrix);
      }
      branch.sparks.instanceMatrix.needsUpdate = true;
    }
  }

  update(null, 0);
  return { group, parts, branches, update, setFocused, setExploded, setStep, setDimmed, hover, get exploded() { return exploded; }, get step() { return step; }, get explodedAmount() { return explodedAmount; }, select: () => onSelect('rectifier') };
}
