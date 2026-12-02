// 应用协调器：统一三维拾取、四态相机与帧更新，不在界面内计算物理量。
import * as THREE from 'three';
import { createWorld } from './scene/world.js';
import { createViewController } from './scene/camera.js';
import { createPlatform } from './scene/platform.js';
import { createRectifier } from './scene/rectifier.js';
import { createFlows } from './scene/flows.js';
import { SimulatedSource } from './data/source.js';
import { createPanels } from './ui/panels.js';
import { DEVICE_META } from './config.js';
const world = createWorld(document.querySelector('#viewport'));
const platform = createPlatform({ onSelect: select }); world.scene.add(platform.group);
const rectifier = createRectifier({ onSelect: () => select('rectifier'), onHover: showHover });
platform.removePlaceholder(); platform.rectifierMount.add(rectifier.group);
const view = createViewController(world, { onChange: changeView, onFade: (id, k) => { platform.setFocus(id, k); if (view.state === 'EXPLODED') platform.devices.get('rectifier').label.visible = false; } });
let last = performance.now(), elapsed = 0, fpsFrames = 0, fpsTime = 0, fps = 0;
const source = new SimulatedSource(); source.start();
const flows = createFlows(platform.devices); world.scene.add(flows.group);
let frame = source.frame, lastDisplayAt = 0;
let processStep = 1, autoStep = true, stepElapsed = 0;
// 点击设备使用各自的观察中心与镜头偏移，装置具有独立视图。
function select(id) {
  const entry = platform.devices.get(id); if (!entry || view.busy) return;
  if (id === 'rectifier') {
    const state = view.state === 'RECTIFIER' ? 'EXPLODED' : 'RECTIFIER';
    view.go(state, id, new THREE.Vector3(0, state === 'EXPLODED' ? 7.4 : 6.7, 9), state === 'EXPLODED' ? new THREE.Vector3(11, 9, 36) : new THREE.Vector3(12, 10, 21));
  } else view.go('DEVICE', id, entry.target || entry.anchor, entry.cameraOffset);
}
function back() { if (view.busy) return; if (view.state === 'EXPLODED') select('rectifier'); else view.go('OVERVIEW'); }
// 汇流步骤使用真实时间，独立于仿真倍速，便于逐步讲解。
function setStep(step) { processStep = step; stepElapsed = 0; rectifier.setStep(step); panels.setStep(step); }
function setAutoStep(value) { autoStep = value; stepElapsed = 0; }
function showHover(data) {
  const tooltip = document.querySelector('#model-tooltip'); tooltip.hidden = !data; if (!data) return;
  tooltip.replaceChildren();
  for (const [tag, text] of [['strong', data.name], ['span', data.description], ['small', data.telemetry]]) { const el = document.createElement(tag); el.textContent = typeof text === 'object' ? JSON.stringify(text) : text; tooltip.append(el); }
  tooltip.style.left = `${Math.min(innerWidth - 310, (data.x || innerWidth / 2) + 16)}px`; tooltip.style.top = `${Math.min(innerHeight - 180, (data.y || innerHeight / 2) + 12)}px`;
}
function changeView({ state, deviceId }) {
  panels.setView({ state, deviceId });
  flows?.setFocus(deviceId); if (state === 'EXPLODED') flows.group.visible = false;
  rectifier.setFocused(state === 'RECTIFIER' || state === 'EXPLODED'); rectifier.setExploded(state === 'EXPLODED');
  rectifier.setDimmed(state === 'DEVICE'); showHover(null);
  const overview = state === 'OVERVIEW';
  const name = DEVICE_META[deviceId]?.name || '多源汇流整流与储能装置';
  document.querySelector('#breadcrumb').textContent = overview ? '数字孪生 / 全景总览' : `数字孪生 / ${name}`;
  document.querySelector('#back').hidden = overview; document.querySelector('#overview').hidden = overview;
  document.querySelector('#stage-title').textContent = overview ? '海上能源，一览全局' : name;
  document.querySelector('#stage-subtitle').textContent = overview ? '多源互补 · 储能稳供 · 智能调度' : state === 'EXPLODED' ? '14项部件 · 悬停查看功能 · ESC逐级返回' : state === 'RECTIFIER' ? '多源输入 → 整流变换 → 母线汇流 → 储能与输出' : '设备聚焦 · 实时状态 · 能源追踪';
}
// 仅将短距离点击识别为选择，避免轨道拖动结束时误入设备。
const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(); let down = null;
const canvas = world.renderer.domElement;
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  pointer.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); raycaster.setFromCamera(pointer, world.camera);
  for (const hit of raycaster.intersectObject(platform.group, true)) {
    if (hit.object.material?.opacity < .3) continue;
    let item = hit.object; while (item && !item.userData.deviceId) item = item.parent;
    if (item?.userData.deviceId) { select(item.userData.deviceId); break; }
  }
});
document.querySelector('#back').onclick = back; document.querySelector('#overview').onclick = () => view.go('OVERVIEW');
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('#photo-dialog').open) back(); });
document.querySelector('#sidebar-toggle').onclick = () => document.body.classList.toggle('sidebars-hidden');
// 工况只通过数据源接口修改，负载高峰独立叠加；暂停不推进任何物理积分。
function setScenario(update) {
  source.setScenario(update);
  document.querySelectorAll('[data-weather]').forEach(b => b.classList.toggle('active', b.dataset.weather === source.scenario.weather));
  document.querySelector('#peak').classList.toggle('active', source.scenario.peak);
  document.querySelector('#peak').setAttribute('aria-pressed', String(source.scenario.peak));
}
function setSpeed(value) { source.setSpeed(Number(value)); document.querySelector('#speed-value').textContent = `${source.speed}×`; }
function togglePause() { source.running ? source.stop() : source.start(); document.querySelector('#pause').textContent = source.running ? 'Ⅱ' : '▶'; document.querySelector('#pause').setAttribute('aria-label', source.running ? '暂停仿真' : '继续仿真'); }
document.querySelectorAll('[data-weather]').forEach(b => b.onclick = () => setScenario({ weather: b.dataset.weather }));
document.querySelector('#peak').onclick = () => setScenario({ peak: !source.scenario.peak });
document.querySelector('#speed').oninput = e => setSpeed(e.target.value);
document.querySelector('#pause').onclick = togglePause;
const panels = createPanels({ onSelect: select, onBack: back, onExplode: () => select('rectifier'), onStep: setStep, onAutoStep: setAutoStep });
canvas.addEventListener('pointermove', e => {
  if (view.state !== 'EXPLODED') return; pointer.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); raycaster.setFromCamera(pointer, world.camera);
  const hit = raycaster.intersectObject(rectifier.group, true).find(h => h.object.userData.partId);
  const data = rectifier.hover(hit || null); if (data) showHover({ ...data, x: e.clientX, y: e.clientY }); else showHover(null);
});
function animate(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; elapsed += source.running ? dt : 0;
  source.advance(dt);
  // 同屏数值锁存同一帧，确保图表、设备标签与能流不因不同刷新频率产生歧义。
  if (now - lastDisplayAt >= 250) {
    lastDisplayAt = now; frame = source.frame;
    panels.update(frame, source.history, source.hourly, true);
  }
  if (autoStep && (view.state === 'RECTIFIER' || view.state === 'EXPLODED')) { stepElapsed += dt; if (stepElapsed >= 4) setStep(processStep % 4 + 1); }
  rectifier.update(frame, dt);
  flows.update(frame, source.running ? dt : 0, elapsed); world.update(frame, dt, elapsed); platform.update(frame, source.running ? dt : 0); view.update(dt); world.render();
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 1) { fps = Math.round(fpsFrames / fpsTime); document.querySelector('#fps').textContent = `${fps} 帧/秒`; fpsFrames = 0; fpsTime = 0; }
  requestAnimationFrame(animate);
}
window.emsApp = { world, view, platform, source, flows, rectifier, panels, select, back, setStep, setAutoStep, setScenario, setSpeed, togglePause, diagnostics: () => ({ fps, state: view.state, devices: platform.devices.size, balanceErrorPct: frame?.bus.balanceErrorPct, soc: frame?.storage.soc, drawCalls: world.renderer.info.render.calls, triangles: world.renderer.info.render.triangles }) };
requestAnimationFrame(animate);
