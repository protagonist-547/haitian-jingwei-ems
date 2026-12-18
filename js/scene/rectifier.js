/** 多源汇流整流与储能装置：原型外形、十四部件、四步剖视能流与爆炸图。 */
import * as THREE from 'three';
import { CSS2DObject } from '../../vendor/three/examples/jsm/renderers/CSS2DRenderer.js';
import { sign as plate, parts as batch } from './structure.js';
import { signed } from '../ui/alerts.js';
import { COLORS, CONFIG } from '../config.js';

const PARTS = [
  ['上盖板', '密封顶盖与螺钉结构；外形参考原型图片，防护等级尚待核实。', [0, 5.7, 0], [0, 3.25, 0]],
  ['控制与通信单元', '采集四类能源端口状态并执行本地能源管理指令。', [1.2, 3.9, -0.5], [3.25, 2.65, -1.2]],
  ['保护模块', '直流断路、熔断与故障端口隔离结构示意。', [2.1, 2.5, 0.5], [3.3, 2.6, 0.6]],
  ['多端口功率变换模块', '三组功率模块完成整流、直流变换与光伏最大功率点跟踪。', [-0.6, 3.4, -0.8], [-1.2, 2.5, -0.65]],
  ['直流母线汇流板', '铜排汇集各源功率，连接储能双向通道与负载输出。', [0, 1.92, 0], [0, 2.2, 1.4]],
  ['主机机箱', '承托各模块，含右侧 750 V 直流负载出线法兰。壳体尺寸按展示比例建模。', [0, 0, 0], [4.9, 3.05, -2.46]],
  ['安装提手', '左右两侧工业提手，拆解时沿各自外侧展开。', [0, 0, 0], [-8.18, 1.03, 1.18]],
  ['风电接口模块', '风电输入经前端接口进入整流与功率变换模块。', [0, .27, 1.93], [-4.32, 1.68, 4.17]],
  ['光伏接口模块', '光伏输入通过独立通道接入直流变换与跟踪控制。', [0, .27, 1.93], [-1.8, .39, 4.26]],
  ['波浪/海流能接口模块', '海洋能共用端口为本演示接线假设，原型图标注为波浪能接口。', [0, .27, 1.93], [1.73, 2.36, 3.72]],
  ['储能接口模块', '连接磷酸铁锂储能双向通道；正功率充电、负功率放电。', [0, .27, 1.93], [4.34, 1.25, 4.11]],
  ['防水航空插头', '四路主插头沿轴拔出，两个辅助接头固定在机箱上。', [0, .27, 5.93], [3.6, 0.9, 4.78]],
  ['散热底板', '铝制底板及密集鳍片将功率模块热量传导至外部冷端。', [0, -5.16, -1.88], [-5.12, -0.42, 2.69]],
  ['底座支架', '槽钢支架与安装螺栓，用于设备固定及减振支承。', [0, -6.86, -1.88], [-4.1, -1, 3.68]],
];

/** 航拍距离的同尺寸外壳。仅保留能看清的外部构件，近看或拆解时换回完整的十四部件。 */
export function createDistantHousing(){
  const group=new THREE.Group();group.userData.deviceId='rectifier';
  const exterior=batch(group);
  exterior.box([10.3,3.25,5.6],[0,1.61,-.1],'#242e37');
  exterior.box([10.5,.66,5.8],[0,-.41,.15],'#9aafba');
  for(let i=0;i<4;i++){
    const x=-3.6+2.4*i;
    exterior.box([1.6,1.8,1.55],[x,1.3,3.4],'#222d34');
    exterior.cyl(.31,.49,[x,.9,4.44],'#ccd5d9',[Math.PI/2,0,0]);
    exterior.box([1.35,.088,.095],[x,2.05,4.205],[COLORS.wind,COLORS.pv,COLORS.wave,COLORS.storage][i]);
  }
  exterior.finish();return group;
}

/** 组件置于平台的装置安装坐标；自身几何尺寸只表达原型比例。 */
export function createRectifier({ onSelect = () => {}, onHover = () => {} } = {}) {
  const group = new THREE.Group(); group.name = '多源汇流整流与储能装置'; group.userData.deviceId = 'rectifier';
  const parts = [], branches = [], handleGroups = [], sparkDummy = new THREE.Object3D();
  const black = '#242e37', edge = '#657789', silver = '#b7c5cb', pcb = '#176b4f', copper = '#ee9551';
  const highlightColor = new THREE.Color('#40c7db');
  const dischargeColor = new THREE.Color('#ffae42'), standbyColor = new THREE.Color('#384854');
  let focused = false, dimmed = false, exploded = false, explodedAmount = 0, transition = null, step = 1, elapsed = 0, frame = null, hoveredId = null;

  /** 材质按部件独立保存，使步骤高亮与悬停不影响相邻模块。 */
  function surface(color, options = {}) {
    return new THREE.MeshStandardMaterial({ color, metalness: .61, roughness: .34, envMapIntensity:.76, ...options });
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
    // 输入、输出端子都在鳍片下沿前侧，与透视光路共用端点。
    box(part(4),[1.62,.36,.38],[x,2.41,.47],edge);
    for(const dx of [-.5,.5]){
      cylinder(part(4),.147,.13,[x+dx,2.43,.69],silver).rotation.x=Math.PI/2;
      cylinder(part(4),.097,.15,[x+dx,2.43,.7],black).rotation.x=Math.PI/2;
    }
    pipe(part(4),[[x+.5,2.43,.74],[x+.5,2.34,1.01],[x+.5,2.12,1.14]],'#e6872d',.087);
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
  // 保护回路右侧布置直流出线法兰。机内接线随保护模块展开，穿板座固定在机箱上。
  const protectivePath=[[3.65,2.15,1.67],[3.65,2.08,1.04],[3.65,2.04,.48],[4.33,2.04,.42],[4.76,2.08,-.15],[4.92,2.34,-.94]];
  for(const x of [3.65,4.34])cylinder(part(3),.155,.184,[x,2.057,.46],silver);
  pipe(part(3),protectivePath,'#bb7d46',.1);
  box(part(6),[.16,.99,1.09],[5.08,2.34,-.94],edge);
  for(const dy of [-.38,.38])for(const dz of [-.427,.427])
    cylinder(part(6),.061,.118,[5.18,2.34+dy,-.94+dz],silver).rotation.z=Math.PI/2;
  for(const [x,r,length,color] of [[5.1,.353,.36,black],[5.32,.431,.26,silver],[5.53,.369,.19,'#364d5a'],[5.7,.391,.17,'#cddadd'],[5.83,.318,.14,'#172636']])
    cylinder(part(6),r,length,[x,2.34,-.94],color).rotation.z=Math.PI/2;

  // 主机箱使用开放顶面的钣金壁，聚焦时执行透明剖视。
  box(part(6), [10, 0.18, 5.4], [0, 0, 0], black);
  for (const x of [-4.95, 4.95]) box(part(6), [0.16, 3, 5.4], [x, 1.5, 0], black);
  for (const z of [-2.65, 2.65]) box(part(6), [10, 3, 0.16], [0, 1.5, z], black);
  for (const x of [-5.02, 5.02]) for (const z of [-2.66, 2.66]) box(part(6), [0.1, 3.15, 0.1], [x, 1.5, z], edge);
  bolts(part(6), [[-4.7, 0.18, -2.3], [4.7, 0.18, -2.3], [-4.7, 0.18, 2.3], [4.7, 0.18, 2.3]], 0.12);

  // 机箱加强筋、连接器法兰和内部线轨提供材质分界。
  for (const x of [-4.81,4.81]){
    box(part(6),[.13,.12,5.35],[x,3.05,0],edge);
    for(let i=0;i<14;i++)box(part(6),[.11,.88,.1],[Math.sign(x)*5.056,1.65,-1.91+i*.29],'#536571');
  }
  for (const z of [-2.69,2.69]){
    box(part(6),[10.1,.14,.12],[0,3.03,z],edge);
    box(part(6),[9.75,.16,.09],[0,.36,z],'#495860');
    bolts(part(6),[-4.6,-2.3,0,2.3,4.6].map(x=>[x,3.13,z]),.055);
  }
  for(const x of [-4,-2,0,2,4])box(part(6),[.26,.21,4.5],[x,.22,0],'#78848e');
  // 安装提手采用左右两个子组，使单个标准部件可分别向两侧展开。
  for (const side of [-1, 1]) {
    const handle = new THREE.Group(); handle.position.set(side * 5.3,-.39,1.18); part(7).add(handle);
    box(handle, [1.25, 0.2, 0.2], [side * 0.3, 1.6, -0.8], '#29373e');
    box(handle, [1.25, 0.2, 0.2], [side * 0.3, 1.6, 0.8], '#29373e');
    box(handle, [0.2, 0.2, 1.8], [side * 0.85, 1.6, 0], '#3c4c54');
    handleGroups.push({ group: handle, side, baseX: handle.position.x });
  }

  // 前面板四个凸起接口保持原型从左到右的风、光、海洋能、储能顺序。
  const portIds = ['wind','pv','ocean','storage'];
  const portX = [-3.6, -1.2, 1.2, 3.6], portColors = [COLORS.wind, COLORS.pv, COLORS.wave, COLORS.storage];
  for (let i = 0; i < 4; i++) {
    const parent = part(i + 8), x = portX[i];
    box(parent, [2, 2.3, 0.16], [x, 1.13, 2.8], '#28383f');
    box(parent, [1.6, 1.8, 1.55], [x, 1.3, 3.4], '#222d34');
    box(parent, [1.4, 0.15, 1.4], [x, 2.24, 3.4], '#46545d');
    const portFins = Array.from({ length: 10 }, (_, j) => [x - 0.57 + j * 0.127, 2.33, 3.4]);
    // 中间四片鳍片留出过线孔，机内线缆接在六角压紧螺母与护套内。
    const trimmed=portFins.splice(3,4);
    repeated(parent, new THREE.BoxGeometry(.035,.11,1.15),portFins,'#697981');
    repeated(parent, new THREE.BoxGeometry(.035,.11,.64),trimmed.map(([fx,y])=>[fx,y,3.655]),'#697981');
    add(parent,new THREE.CylinderGeometry(.209,.209,.106,6),silver,[x,2.367,3.075]);
    cylinder(parent,.137,.113,[x,2.455,3.075],black);
    cylinder(parent,.111,.055,[x,2.51,3.075],'#607d8c');
    box(parent, [1.22, 1.28, 0.13], [x, 1.25, 4.23], '#131e25');
    cylinder(parent, 0.065, 0.04, [x + 0.53, 1.42, 4.32], portColors[i], { emissive: portColors[i], emissiveIntensity: 1 }).rotation.x = Math.PI / 2;
    // 插头拔出时，机箱侧留下法兰、绝缘座及触点，虚线沿实际插合轴对齐。
    cylinder(parent,.35,.061,[x,.9,4.303],'#96abb4').rotation.x=Math.PI/2;
    cylinder(parent,.274,.066,[x,.9,4.316],'#172633').rotation.x=Math.PI/2;
    for(const dx of [-.11,.11])cylinder(parent,.048,.068,[x+dx,.9,4.325],'#cda16c').rotation.x=Math.PI/2;
    const tag=plate(parent,['01   风电','02   光伏','03   海洋能','04   储能'][i],1.4,.345,[x,1.78,4.311],0,'#172838');
    tag.material.fog=false;
    box(parent,[1.35,.057,.057],[x,2.055,4.305],portColors[i],{emissive:portColors[i],emissiveIntensity:1.18});
    for(const dx of [-.632,.632])for(const y of [.55,1.23]){
      cylinder(parent,.054,.082,[x+dx,y,4.303],silver).rotation.x=Math.PI/2;
    }
    const screw = repeated(parent, new THREE.CylinderGeometry(0.07, 0.07, 0.06, 6), [[x - 0.8, 0.15, 2.95], [x + 0.8, 0.15, 2.95]], '#a0adb3');
    screw.name = '接口固定螺钉';
  }

  // 航空插头以多面柱体表达滚花外壳，红色内芯和中心接点独立呈现。
  for (const [i,x] of portX.entries()) {
    const socket = cylinder(part(12), 0.28, 0.45, [x, 0.9, 4.44], silver); socket.rotation.x = Math.PI / 2;
    const collar = cylinder(part(12), 0.32, 0.14, [x, 0.9, 4.56], '#d4dde0'); collar.rotation.x = Math.PI / 2;
    const grip=Array.from({length:22},(_,i)=>[x+.32*Math.cos(i*.2856),.9+.32*Math.sin(i*.2856),4.57]);
    repeated(part(12),new THREE.BoxGeometry(.024,.028,.11),grip,'#8799a3');
    const sleeve=add(part(12),new THREE.TorusGeometry(.253,.044,8,28),portColors[i],[x,.9,4.655],{metalness:.18,roughness:.57});
    sleeve.material.userData.jack=i;
    const insert = cylinder(part(12), 0.2, 0.04, [x, 0.9, 4.69], '#ad342d'); insert.rotation.x = Math.PI / 2;
    const inner = cylinder(part(12), 0.13, 0.045, [x, 0.9, 4.72], '#58201e'); inner.rotation.x = Math.PI / 2;
    for (const dx of [-0.07, 0.07]) {
      const pin = cylinder(part(12), 0.025, 0.05, [x + dx, 0.9, 4.76], '#ddb56d'); pin.rotation.x = Math.PI / 2;
    }
  }
  const auxiliaryPair=new THREE.Group();part(12).add(auxiliaryPair);
  for (const x of [-4.6, 4.6]) {
    cylinder(part(6),.168,.15,[x,.35,2.78],edge).rotation.x=Math.PI/2;
    cylinder(part(6),.116,.165,[x,.35,2.8],black).rotation.x=Math.PI/2;
    const auxiliary = cylinder(auxiliaryPair,.12,.32,[x,.35,3.04],silver);auxiliary.rotation.x=Math.PI/2;
  }

  // 底部挤压铝散热板与两根槽钢支架，爆炸时按层次向下分离。
  box(part(13), [10.5, 0.22, 5.8], [0, -0.25, 0.15], '#5f7b8d',{roughness:.69,envMapIntensity:.32});
  repeated(part(13), new THREE.BoxGeometry(0.075, 0.42, 5.6), Array.from({ length: 48 }, (_, i) => [-5.04 + i * 0.215, -0.55, 0.15]), '#91a7b2');
  // 散热底板的安装槽与导热垫用于区分铝板背衬和上方功率模块。
  for(const x of [-3.15,-.92,1.31]){
    box(part(13),[1.76,.058,2.46],[x,-.128,-.43],'#48616c',{roughness:.78});
    for(const v of [-.64,.64])for(const z of [-1.34,.48])cylinder(part(13),.062,.03,[x+v,-.085,z],edge);
  }
  bolts(part(13), [[-4.9, -0.08, -2.5], [4.9, -0.08, -2.5], [-4.9, -0.08, 2.8], [4.9, -0.08, 2.8]], 0.13);
  for (const x of [-4.1, 4.1]) {
    box(part(14), [0.85, 0.35, 7], [x, -1, 0.4], '#263841');
    box(part(14), [1.6, 0.15, 0.75], [x, -1.12, -2.9], '#35444c');
    box(part(14), [1.6, 0.15, 0.75], [x, -1.12, 3.7], '#35444c');
    bolts(part(14), [[x, -0.93, -2.9], [x, -0.93, 3.7]], 0.13);
  }

  // 标签分左右两列排布，引线终点跟随部件位移，避免名称叠在模型内部。
  const labelGroup = new THREE.Group(); labelGroup.name = '爆炸图引线标注'; group.add(labelGroup);
  const labelColumns = [[1, 4, 5, 7, 8, 9, 13, 14], [2, 3, 6, 10, 11, 12]];
  labelColumns.forEach((ids, column) => ids.forEach((id, row) => {
    const record = parts[id - 1], side = column ? 1 : -1;
    const labelElement = document.createElement('button'); labelElement.className = 'part-label'; labelElement.dataset.partId = id;
    labelElement.setAttribute('aria-describedby','part-inspector');
    labelElement.innerHTML = `<span>${String(id).padStart(2, '0')}</span>${record.name}`;
    labelElement.addEventListener('focus',()=>{
      const box=labelElement.getBoundingClientRect();
      hoveredId=id;onHover({...payload(record),x:box.left,y:box.bottom});
    });
    labelElement.addEventListener('blur',()=>{if(hoveredId===id){hoveredId=null;onHover(null);}});
    labelElement.addEventListener('pointerenter', event => { hoveredId = id; onHover({ ...payload(record), x: event.clientX, y: event.clientY }); });
    labelElement.addEventListener('pointermove', event => onHover({ ...payload(record), x: event.clientX, y: event.clientY }));
    labelElement.addEventListener('pointerleave', () => { hoveredId = null; onHover(null); });
    labelElement.addEventListener('click', event => { event.stopPropagation(); hoveredId = id; onHover({ ...payload(record), x: event.clientX, y: event.clientY }); });
    const label = new CSS2DObject(labelElement); label.position.set(side * 8.63, 9.12 - row * (column ? 2.33 : 1.83), 2.8); labelGroup.add(label);
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#55c5db', transparent: true, opacity: 0.7, depthTest: false }));
    const pin=new THREE.Mesh(new THREE.SphereGeometry(.082,10,8),new THREE.MeshBasicMaterial({color:'#8fe9ff',depthTest:false,depthWrite:false,transparent:true,toneMapped:false}));
    pin.renderOrder=6;labelGroup.add(pin);record.pin=pin;
    line.renderOrder = 5; labelGroup.add(line); record.label = label; record.labelElement = labelElement; labelElement.setAttribute("aria-label",id+" "+record.name); record.line = line; record.side = side;
  }));
  labelGroup.visible = false;

  for (const record of parts) record.group.traverse(object => {
    object.userData.partId = record.id; object.userData.deviceId = 'rectifier';
    if (!object.material) return;
    record.materials.push({ material: object.material, opacity: object.material.opacity, color:object.material.color?.clone(),env:object.material.envMapIntensity, roughness:object.material.roughness, emissive: object.material.emissive?.clone(), intensity: object.material.emissive?.getHex()?object.material.emissiveIntensity:0 });
  });

  // 接口外沿以细线选中，深色铝壳、散热片和丝印保持原有明暗关系。
  const shellEdge=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(10.16,3.21,5.53)),
    new THREE.LineBasicMaterial({color:'#8ffffb',transparent:true,opacity:.96,toneMapped:false,depthWrite:false}));
  shellEdge.position.y=1.5;shellEdge.visible=false;part(6).add(shellEdge);
  const rims=portX.map((x,i)=>{
    const outline=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.62,1.91,1.579)),
      new THREE.LineBasicMaterial({color:'#7df6ff',transparent:true,opacity:.95,toneMapped:false,depthWrite:false}));
    outline.position.set(x,1.355,3.4);outline.visible=false;part(i+8).add(outline);
    return outline;
  });

  // 连接器插合轴线。随分解距离伸缩，航插与原接口保持一一对应。
  const guides=[];
  for(const x of portX){
    const dashes=new THREE.InstancedMesh(new THREE.CylinderGeometry(.032,.032,.32,8),
      new THREE.MeshBasicMaterial({color:'#8ae5ef',transparent:true,opacity:.95,toneMapped:false}),7);
    const matrix=new THREE.Matrix4().makeRotationX(Math.PI/2);
    for(let j=0;j<7;j++){
      matrix.setPosition(x,.9,4.51+.516*j);
      dashes.setMatrixAt(j,matrix);
    }
    labelGroup.add(dashes);guides.push(dashes);
  }
  const flowGroup = new THREE.Group(); flowGroup.name = '装置内部能量路径'; group.add(flowGroup);
  /** 内部光点在输入阶段保持分源颜色，变换后统一采用母线青色。 */
  function flow(stage, id, points, color, showArrow=id==='storage') {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 42, stage===3?.082:stage===2?.065:id==='loads'?.059:.045, 7, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity:.83, depthWrite:false,depthTest:false,toneMapped:false }));
    const sparks = new THREE.InstancedMesh(new THREE.SphereGeometry(stage===2||stage===3?.095:.068, 8, 6), new THREE.MeshBasicMaterial({color:0xffffff,depthTest:false,depthWrite:false,transparent:true,toneMapped:false}), 9);
    // 双向线缆上的锥形箭头在暂停时也保留充放电方向。负载走线在断路器和熔断器下方通过。
    let arrow=null;
    if(showArrow){
      arrow=new THREE.Mesh(new THREE.ConeGeometry(.155,.50,14),
        new THREE.MeshBasicMaterial({color,depthWrite:false,depthTest:false,transparent:true,toneMapped:false}));
      arrow.renderOrder=10;flowGroup.add(arrow);
    }
    tube.renderOrder = 8; sparks.renderOrder = 9; sparks.frustumCulled = false;
    flowGroup.add(tube, sparks); branches.push({ stage, id, curve, tube, sparks, arrow, color:new THREE.Color(color),phase:0 });
  }
  // 插头环与对应线缆使用同一帧功率。零出力时保留物理套管，熄灭指示色。
  const collars=portIds.map(()=>[]);
  for(let i=0;i<4;i++){
    const x=portX[i],id=portIds[i];
    const path=[[x*1.27,-.51,5.97],[x*1.15,-.13,5.92],[x,.8,5.5],[x,.9,4.75]];
    pipe(flowGroup,path,'#14242d',.161);
    for(const z of [4.79,4.92,5.05,5.18]){
      const sleeve=cylinder(flowGroup,.221,.088,[x,.9,z],z===4.79?'#bfcad2':portColors[i]);
      sleeve.rotation.x=Math.PI/2;
      if(z!==4.79)collars[i].push(sleeve.material);
    }
    // 分开绘制插头外侧与机内走线，在面板后方切断透视线，保留四个铭牌。
    flow(1,id,path,portColors[i]);
    if(i===3)flow(4,id,[...path].reverse(),portColors[i]);
    if(i<3){
      const px=moduleX[i],input=[[x,2.524,3.075],[x,2.68,2.98],[px-.42,2.59,2.1],[px-.5,2.59,1.23],[px-.5,2.43,.76]];
      const output=[[px+.5,2.43,.74],[px+.5,2.34,1.01],[px+.5,2.12,1.14]];
      pipe(flowGroup,input,'#425365',.082);
      flow(2,id,input,portColors[i]);
      flow(2,id,output,'#68f0ec');
    }
  }
  // 从每一个变换模块的接线柱开始累加，避免夜间仅海洋能出力时点亮风光侧铜排。
  const taps=[...moduleX.map(x=>x+.5),3.65];
  for(let i=0;i<3;i++){
    const a=taps[i],b=taps[i+1];
    flow(3,'bus',[[a,2.16,1.1],[(a+b)/2,2.16,1.1],[b,2.16,1.1]],'#69f4ef');
    branches.at(-1).section=i;
  }
  // 右端同一保护节点接收储能放电与三路发电，双向接口不向待机端口画回流。
  const storageLink=[[3.65,2.17,1.67],[4.38,2.23,1.73],[4.49,2.38,2.03],[4.11,2.53,2.47],
    [3.63,2.68,2.87],[3.6,2.524,3.075]];
  pipe(flowGroup,storageLink,'#273b42',.086);
  for(const stage of [2,4])flow(stage,'storage',storageLink,COLORS.storage);
  const outlet=[[5.86,2.34,-.94],[6.26,2.34,-.94],[6.81,2.02,-1.02],[7.06,1.07,-.87],[7.12,-.35,-.06],[7.17,-1.31,.94]];
  pipe(flowGroup,outlet,'#11232f',.218);
  for(const x of [5.95,6.08,6.21])cylinder(flowGroup,.27,.09,[x,2.34,-.94],x===6.08?black:silver).rotation.z=Math.PI/2;
  // 输入、输出分别接到保护模块的前端子和侧端子，切断元件内部的透视光带。
  flow(4,'loads',[[3.65,2.17,1.67],[3.65,2.16,1.1],[3.65,2.12,.935]],'#d7f8ff');
  const outputCable=[[4.78,2.08,-.14],protectivePath.at(-1),...outlet];
  flow(4,'loads',outputCable,'#d7f8ff',true);

  const arrowAxis=new THREE.Vector3(0,1,0);
  function power(id,section) {
    if (!frame) return 0;
    if (id === 'storage') return frame.storage.powerKw;
    if (id === 'loads') return frame.bus.totalLoadKw;
    if (id === 'bus') return power('wind')+(section>=1?power('pv'):0)+(section>=2?power('ocean'):0);
    if (id === 'ocean') return power('wave') + power('tidal');
    return frame.devices.find(d => d.id === id)?.powerKw || 0;
  }
  /** 遥测直接引用统一帧；温度仅作示意估算并明确标明。 */
  function payload(record) {
    let telemetry = '等待仿真采样';
    if (frame) {
      const voltage = frame.bus.voltageV, temperature = frame.rectifier.temperatureC;
      if (record.id === 1) telemetry = '结构参考原型图片；防护等级待核实';
      if (record.id === 2) telemetry = `仿真心跳 ${Math.floor(frame.simTimeSec)} 秒；通信接口预留`;
      if (record.id === 3) telemetry = frame.devices.some(d => d.units?.some(u => u.fault)) ? '故障源已隔离；其余支路闭合（仿真）' : '保护支路正常闭合（仿真）';
      if (record.id === 4) telemetry = `模型变换效率 ${((1 - CONFIG.bus.lossFraction) * 100).toFixed(1)}%；示意温度 ${temperature.toFixed(1)} ℃`;
      if (record.id === 5) telemetry = `${voltage.toFixed(1)} V；汇流电流 ${(voltage ? (frame.bus.totalLoadKw + Math.max(0,frame.storage.powerKw))*1000/voltage : 0).toFixed(1)} A（等效直流）`;
      if (record.id === 6) telemetry = '钣金机箱结构示意；几何非实测尺寸';
      if (record.id === 7) telemetry = '左右提手已分别展开；承载能力待核实';
      if (record.id >= 8 && record.id <= 11) {
        const id = ['wind', 'pv', 'ocean', 'storage'][record.id - 8];
        const portVoltage = voltage, portPower = power(id);
        const format=value=>id==='storage'?signed(value):value.toFixed(1);
        telemetry=portVoltage.toFixed(1)+' V / '+format(portVoltage>0?portPower*1000/portVoltage:0)+' A / '+format(portPower)+' kW（等效端口）';
        if (id === 'storage') telemetry += portPower > .01 ? ' · 充电' : portPower < -.01 ? ' · 放电' : ' · 待机';
      }
      if (record.id === 12) telemetry = '四路主接口与两路辅口；防水等级待核实';
      if (record.id === 13) telemetry = `示意底板温度 ${frame.rectifier.baseTemperatureC.toFixed(1)} ℃；非实测热仿真`;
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
  function update(nextFrame, dt,running=true) {
    frame = nextFrame || frame; elapsed += running?dt:0;
    if (transition) {
      transition.time += dt; const t = Math.min(1, transition.time), k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      explodedAmount = THREE.MathUtils.lerp(transition.from, transition.to, k); if (t === 1) transition = null;
    }
    const activeParts = step === 1 ? [8, 9, 10, 11, 12] : step === 2 ? [4] : step === 3 ? [5] : [3, 11];
    for (const record of parts) {
      record.group.position.copy(record.base).addScaledVector(record.offset, explodedAmount);
      const port=record.id-8;
      const portPower=portIds[port]?power(portIds[port]):null;
      const idle=portPower!==null && Math.abs(portPower)<=.01;
      const discharge=record.id===11 && portPower<-.01;
      const selected=record.id===hoveredId;
      if(record.id===6)shellEdge.visible=selected&&exploded;
      if(rims[port]){
        rims[port].visible=selected&&exploded;
        for(const sleeve of collars[port]){
          if(idle||discharge)sleeve.color.copy(idle?standbyColor:dischargeColor);
          else sleeve.color.set(portColors[port]);
        }
      }
      const highlighted=selected || (focused && !exploded && activeParts.includes(record.id) && !idle);
      for (const entry of record.materials) {
        const { material } = entry;
        const recessed=exploded && hoveredId && record.id!==hoveredId;
        if(entry.color){
          const dischargeSleeve=material.userData.jack===3&&power('storage')<-.01;
          material.color.copy(dischargeSleeve?dischargeColor:entry.color).multiplyScalar(recessed?.22:1);
        }
        if(entry.env!==undefined)material.envMapIntensity=entry.env*(recessed?.35:1);
        if(entry.roughness!==undefined)material.roughness=recessed?Math.max(.73,entry.roughness):entry.roughness;
        const cutaway = focused && explodedAmount < 0.01 && (record.id === 1 || record.id === 6);
        material.opacity = (cutaway ? (record.id === 1 ? .045 : .32) : entry.opacity) * (dimmed ? 0.15 : 1);
        // 透明模式改变后需重建着色器，否则旧的全不透明程序仍会强制输出不透明像素。
        const transparent = material.opacity < 1;
        if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
        material.depthWrite = material.opacity >= 0.5;
        if (material.emissive) {
          material.emissive.copy(entry.emissive);
          const accent=highlighted && !entry.intensity && (record.id!==12||hoveredId===12);
          if(accent)material.emissive.set(selected?'#12ceda':record.id===5?'#ff932f':discharge?dischargeColor:highlightColor);
          const hoverGlow=record.id===6?.048:portPower===null?.25:.11;
          material.emissiveIntensity=accent?(selected?hoverGlow:record.id===5?.49:record.id===4?.042:.058)+.007*Math.sin(elapsed*3):entry.intensity;
          if(portPower!==null&&entry.intensity){
            if(idle){material.color.copy(standbyColor);material.emissiveIntensity=0;}
            else if(discharge){material.color.copy(dischargeColor);material.emissive.copy(dischargeColor);}
          }
        }
      }
      record.pin.position.copy(record.anchor).add(record.group.position);
      record.line.material.opacity = hoveredId ? (hoveredId===record.id?1:.16) : .78;
      record.pin.scale.setScalar(hoveredId===record.id?1.6:1);
      record.line.frustumCulled=false;
      record.labelElement.classList.toggle('active', record.id === hoveredId);
      // 当前CSS2D渲染器不继承父组可见性，必须逐个控制标签对象。
      record.label.visible = focused && explodedAmount > 0.85;
    }
    // 辅助接头的固定端仍在机箱，随第十二项高亮，仅四个主插头沿插合方向移出。
    auxiliaryPair.position.copy(part(12).position).multiplyScalar(-1);
    for(const [i,guide] of guides.entries()){
      guide.visible=explodedAmount>.99;
      guide.position.copy(part(i+8).position);
      guide.material.opacity=!hoveredId||hoveredId===12||hoveredId===i+8?1:.41;
    }
    handleGroups.forEach(handle => { handle.group.position.x = handle.baseX + handle.side * 2.04 * explodedAmount; handle.group.position.y=-.39-.18*explodedAmount; });
    labelGroup.visible = focused && explodedAmount > 0.85;
    flowGroup.visible = focused && explodedAmount < 0.05;
    controlLED.material.emissiveIntensity = Math.sin(elapsed * 4) > 0 ? 1 : 0.25;
    for (const branch of branches) {
      const active=branch.stage===step,p=power(branch.id,branch.section);
      const ratio=Math.min(1,Math.abs(p)/500);
      // 其余步骤保留低亮度实流，储能的机内外走线在第四步合并展示，避免重叠绘制。
      const battery=branch.id==='storage';
      const show=battery?(step>=3?branch.stage===4:branch.stage===step):true;
      branch.tube.visible=show&&Math.abs(p)>.01;
      branch.sparks.visible=branch.tube.visible;
      const focus=active||step===4&&branch.stage===3;
      if(branch.arrow)branch.arrow.visible=branch.tube.visible&&active;
      if(!branch.tube.visible)continue;
      const direction=battery?(branch.stage===1?-Math.sign(p):Math.sign(p)):1;
      const tint=p<0?dischargeColor:branch.color;
      branch.tube.material.color.copy(tint);
      branch.tube.material.opacity=focus?.55+.41*Math.sqrt(ratio):.21+.15*Math.sqrt(ratio);
      if(branch.arrow?.visible){
        branch.arrow.material.color.copy(tint);
        if(battery&&p>0)branch.arrow.material.color.set('#56f8a3');
        branch.arrow.position.copy(branch.curve.getPointAt(.54));
        branch.arrow.quaternion.setFromUnitVectors(arrowAxis,branch.curve.getTangentAt(.54).multiplyScalar(direction));
      }
      branch.phase=(branch.phase+(running?dt:0)*(.08+ratio*.5)*direction+1)%1;
      branch.sparks.count=Math.max(1,Math.ceil((focus?8:4)*ratio));
      branch.sparks.material.opacity=focus?.68+.32*Math.sqrt(ratio):.4+.3*Math.sqrt(ratio);
      for (let i = 0; i < branch.sparks.count; i++) {
        sparkDummy.position.copy(branch.curve.getPointAt((branch.phase + i / branch.sparks.count) % 1)); sparkDummy.updateMatrix(); branch.sparks.setMatrixAt(i, sparkDummy.matrix);
      }
      branch.sparks.instanceMatrix.needsUpdate = true;
    }
  }

  update(null, 0);
  return { group, parts, branches, collars, update, setFocused, setExploded, setStep, setDimmed, hover, describe:id=>payload(parts[id-1]), get exploded() { return exploded; }, get step() { return step; }, get explodedAmount() { return explodedAmount; }, select: () => onSelect('rectifier') };
}
