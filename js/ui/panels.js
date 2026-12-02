/** 四态面板控制：遥测来自统一数据帧；视图切换保留页面骨架并释放旧图表。 */
import { CONFIG, DEVICE_META } from '../config.js';
import { createCharts } from './charts.js';
import { LEVEL_NAMES, escapeHtml, number, renderDiesel, renderAlarm, renderLogs } from './alerts.js';

const STEPS = [
  { title: '多源输入接入', text: '风电、光伏与海洋能分别接入前端接口，储能端口保持双向可用。端口电压、电流采用本场景直流等效口径。' },
  { title: '整流与功率变换', text: '三组多端口功率模块完成整流及直流变换，光伏执行最大功率点跟踪。变换效率与追踪效率均为仿真假设。' },
  { title: '直流母线汇流', text: '各路能量经铜排汇集到750 V直流母线。曲线显示仿真母线电压；设计参考带为750 ± 15 V。' },
  { title: '储能双向与输出', text: '供电盈余时充电，出现缺口时反向放电；超过储能能力后执行分级调度。负载、充放电与损耗实时参与功率核验。' },
];

/** 以下短模板只生成结构；实时值使用textContent填充，避免不断销毁焦点元素。 */
const field = (key, tag = 'strong') => '<' + tag + ' data-field="' + key + '">—</' + tag + '>';
const row = (label, key) => '<div class="stat-row"><span>' + label + '</span>' + field(key) + '</div>';
const section = (title, hint, content) => '<section class="panel-section"><div class="section-heading"><h2>' + title + '</h2><small>' + hint + '</small></div>' + content + '</section>';
const chart = (id, size = '') => '<div class="chart ' + size + '" data-chart="' + id + '" role="img" aria-label="' + ({ soc: '储能电量环形图', energy: '分源发电历史图', sankey: '实时能流桑基图', power: '设备功率波动曲线', characteristic: '设备特性曲线与工作点', bus: '直流母线电压曲线' }[id]) + '"></div>';
const metric = (label, key, unit) => '<div class="metric"><span>' + label + '</span><div class="metric-value">' + field(key, 'span') + ' <small>' + unit + '</small></div></div>';

/** 设备导航在任意视图保留，可直接对比不同能源。 */
function navigation() {
  return section('设备导航', '点击聚焦', '<div class="device-list">' + Object.entries(DEVICE_META).map(([id, meta]) => '<button class="device-row" data-select="' + id + '">' + meta.name + '</button>').join('') + '<button class="device-row" data-select="rectifier">整流储能装置 ↗</button></div>');
}

function logSection(deviceId = null) {
  const filter = deviceId ? '' : '<select id="log-filter" aria-label="筛选调度日志"><option value="all">全部记录</option><option value="alarm">波动告警</option><option value="diesel">柴油启停</option><option value="dispatch">储能与恢复</option><option value="shedding">故障切负荷</option><option value="coordination">高峰负荷协调</option><option value="curtailment">限功率弃电</option><option value="tension">紧张度变化</option><option value="scenario">场景切换</option></select>';
  return '<section class="panel-section"><div class="section-heading"><h2>' + (deviceId ? '本设备告警历史' : '告警与调度记录') + '</h2>' + filter + '</div><div id="current-alarm"></div><div id="dispatch-logs" class="log-list"></div></section>';
}

/** 全景视图同时显示供需、储能、能量拓扑与可解释的柴油机决策。 */
function overviewPanels() {
  return {
    left: section('能源运行总览', '实时供需', '<div class="metric-grid">' + metric('实际总发电', 'generation', 'kW') + metric('实际总负载', 'load', 'kW') + '</div>' + row('可再生能源占比', 'renewable-share') + row('协调后的负载需求', 'requested-load') + row('作业协调 / 故障切除', 'load-actions') + row('未满足负荷', 'unserved'))
      + section('储能余量', '磷酸铁锂 · 仿真', chart('soc', 'chart-small') + row('充放电状态', 'storage-mode') + row('母线接口功率', 'storage-power') + row('电池内部功率', 'battery-power') + row('当前缺口可支撑', 'hold') + '<p class="muted">正值充电，负值放电。电池内部功率已计入95%单程效率。</p>')
      + section('24小时能源构成', '分钟采样', chart('energy', 'chart-tall') + '<p class="muted" data-field="history-note"></p>')
      + navigation(),
    right: section('实时能流', '母线端功率 · kW', chart('sankey', 'chart-tall') + row('限功率弃电', 'curtailed') + row('功率平衡误差', 'balance-error'))
      + section('能源保障与备用机组', '自动调度', '<div id="diesel-criteria"></div>')
      + logSection(),
  };
}

/** 各设备环境字段使用统一数据源；非发电设备显示运行边界而不是虚构发电特性。 */
function environmentRows(id) {
  const definitions = {
    wind: [['平均风速', 'wind-speed'], ['切入 / 额定 / 切出', 'wind-limits']],
    pv: [['太阳辐照度', 'irradiance'], ['组件温度', 'cell-temp'], ['环境温度', 'ambient-temp'], ['温度系数', 'temperature-coefficient']],
    wave: [['有效波高', 'wave-height'], ['峰值周期', 'wave-period'], ['故障浮子', 'wave-fault'], ['捕获综合效率', 'capture-efficiency']],
    tidal: [['海流速度', 'tidal-speed'], ['转子直径', 'tidal-diameter'], ['切入速度', 'tidal-cut-in'], ['功率系数', 'tidal-cp']],
    storage: [['储能电量', 'soc'], ['母线接口功率', 'storage-power'], ['电池内部功率', 'battery-power'], ['可用电量', 'available-energy'], ['缺口可支撑', 'hold'], ['允许电量区间', 'soc-limits']],
    diesel: [['一号机状态', 'diesel-one'], ['二号机状态', 'diesel-two'], ['一号本轮运行', 'diesel-one-time'], ['二号本轮运行', 'diesel-two-time']],
    loads: [['原始负荷需求', 'original-load'], ['作业功率协调', 'coordination'], ['故障切负荷', 'shed'], ['未满足负荷', 'unserved']],
  };
  return definitions[id].map(([label, key]) => row(label, key)).join('');
}

function devicePanels(deviceId) {
  const meta = DEVICE_META[deviceId];
  return {
    left: section(meta.name, '设备聚焦', '<div class="metric-grid">' + metric('实时功率', 'device-power', 'kW') + metric('额定容量', 'device-rated', 'kW') + '</div><div id="device-status" class="stat-row"></div>' + row(deviceId === 'storage' ? '单程充放电效率' : '等效变换效率', 'device-efficiency') + row(deviceId === 'loads' ? '累计用电量' : deviceId === 'storage' ? '累计充放电吞吐量' : '累计送出电量', 'device-energy') + row('有效运行时间', 'device-runtime') + '<p class="muted">工程容量与效率为场景假设，累计值从本次推演开始统计。</p>')
      + section('环境与运行参数', '仿真数据', environmentRows(deviceId))
      + section(deviceId === 'loads' ? '负荷分级与状态' : '子机状态', deviceId === 'loads' ? '通信不可切除' : '本设备', '<div id="unit-details"></div>')
      + navigation(),
    right: section('最近10分钟功率', '秒级采样', chart('power') + '<p class="muted">虚线为窗口均值，浅红区域为均值±额定30%的参考带；实际告警另含标准差、预测偏差与故障判据。</p>')
      + section(deviceId === 'storage' || deviceId === 'diesel' ? '运行边界与工作点' : '特性曲线与工作点', '理论 / 当前', chart('characteristic') + '<p class="muted" data-field="curve-note"></p>')
      + section('波动监测', '实时判据', '<div class="metric-triple"><div>10秒变化率' + field('change10') + '<small>阈值 ＞30%</small></div><div>60秒标准差' + field('std60') + '<small>阈值 ＞15%</small></div><div>5分钟预测偏差' + field('deviation') + '<small>阈值 ＞40%</small></div></div>')
      + logSection(deviceId),
  };
}

/** 原型照片作为结构对照，不将照片标注解释为已经验证的额定参数或认证。 */
function rectifierPanels(state) {
  const portRows = ['wind', 'pv', 'marine', 'storage'].map((id, index) => '<tr><td>' + ['风电', '光伏', '波浪·海流', '储能'][index] + '</td><td>' + field('port-' + id + '-v', 'span') + '</td><td>' + field('port-' + id + '-a', 'span') + '</td><td>' + field('port-' + id + '-p', 'span') + '</td><td>' + field('port-' + id + '-mode', 'span') + '</td></tr>').join('');
  return {
    left: section('整流与储能装置', '中央能源舱', '<div class="metric-grid">' + metric('直流母线', 'bus-voltage', 'V') + metric('变换效率', 'rectifier-efficiency', '%') + '</div><button id="explode-toggle" class="action-button">' + (state === 'EXPLODED' ? '收起爆炸图 · 返回装置' : '展开爆炸图 · 查看14项部件') + '</button><p class="muted">750 V为本演示场景设定，非原型已核实规格。</p>')
      + section('四端口实时参数', '直流等效接口', '<table class="port-table"><thead><tr><th>端口</th><th>V</th><th>A</th><th>kW</th><th>模式</th></tr></thead><tbody>' + portRows + '</tbody></table><p class="muted">波浪/海流能接口（海洋能端口）；海流汇入为扩展仿真假设。储能电流与功率均为正充负放。</p>')
      + section('母线电压', '750 ± 15 V参考带', chart('bus'))
      + section('功率平衡核验', '全部量采用母线端口径', '<div id="balance-equation" class="balance-equation"></div><div class="balance-check" data-field="balance-check"></div>' + row('弃电（不计入实际汇入）', 'curtailed') + '<p class="muted">发电 = 实际负载 + 储能充电功率 + 变换损耗；储能放电时取负值。</p>'),
    right: section('装置健康与内态', '估计状态 · 仿真', row('功率模块温度', 'module-temp') + row('散热底板温度', 'base-temp') + row('MPPT追踪效率', 'mppt') + row('保护模块', 'protection') + row('通信心跳延迟', 'heartbeat') + '<p class="muted">以上温度、效率与心跳为模型估计，未连接实物传感器。</p>')
      + section('多源汇流过程', '四步演示', '<div class="step-controls">' + STEPS.map((step, index) => '<button class="step-button" data-step="' + (index + 1) + '">' + (index + 1) + ' · ' + step.title + '</button>').join('') + '</div><p id="step-description" class="step-description"></p><button id="auto-step" class="action-button" aria-pressed="true">自动轮播：开启</button>')
      + section('实物原型对照', '点击放大', '<div class="prototype-grid"><button class="prototype-button" data-photo="device_photo.jpg" aria-label="放大装置外观原型"><img src="./assets/device_photo.jpg" alt="整流与储能装置外观"><span>外观原型 ↗</span></button><button class="prototype-button" data-photo="device_exploded.jpg" aria-label="放大装置爆炸图原型"><img src="./assets/device_exploded.jpg" alt="整流与储能装置部件爆炸图"><span>结构爆炸图 ↗</span></button></div><p class="muted">原型用于外观及部件命名对照。</p>')
      + section('操作提示', state === 'EXPLODED' ? '结构拆解' : '装置聚焦', '<p class="muted">' + (state === 'EXPLODED' ? '悬停部件或名称查看功能与估计状态。再次点击装置或按ESC收起，继续按ESC回到全景。' : '点击装置再次展开。手动选择步骤后自动轮播暂停，可随时重新开启。') + '</p>'),
  };
}

/** 公开面板接口。顶栏、场景、相机事件由main统一绑定，本模块仅负责面板内部交互。 */
export function createPanels({ onSelect, onBack, onExplode, onStep, onAutoStep } = {}) {
  const left = document.querySelector('#left-panel');
  const right = document.querySelector('#right-panel');
  const dialog = document.querySelector('#photo-dialog');
  const abort = new AbortController();
  let view = null, charts = null, fields = new Map(), last = null, lastRender = -Infinity;
  let processStep = 1, automatic = true, logFilter = 'all', logKey = '';

  function put(key, value) { (fields.get(key) || []).forEach(element => { element.textContent = value; }); }

  /** 步骤文字与3D选择共用同一编号，自动播放的计时仍由main负责。 */
  function setStep(step) {
    processStep = step;
    right.querySelectorAll('[data-step]').forEach(button => {
      const active = Number(button.dataset.step) === step;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const description = right.querySelector('#step-description');
    if (description) description.textContent = STEPS[step - 1].text;
    const button = right.querySelector('#auto-step');
    if (button) { button.textContent = '自动轮播：' + (automatic ? '开启' : '暂停'); button.setAttribute('aria-pressed', String(automatic)); }
  }

  /** 只监听侧栏中的按钮，销毁模块时通过AbortController统一解绑。 */
  function click(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.select) onSelect?.(button.dataset.select);
    else if (button.id === 'explode-toggle') onExplode?.();
    else if (button.dataset.step) {
      automatic = false; onAutoStep?.(false); setStep(Number(button.dataset.step)); onStep?.(processStep);
    } else if (button.id === 'auto-step') {
      automatic = !automatic; onAutoStep?.(automatic); setStep(processStep);
    } else if (button.dataset.photo) {
      const image = dialog.querySelector('img');
      image.src = './assets/' + button.dataset.photo;
      image.alt = button.querySelector('img').alt + '放大对照';
      dialog.showModal();
    } else if (button.dataset.back) onBack?.();
  }
  left.addEventListener('click', click, { signal: abort.signal });
  right.addEventListener('click', click, { signal: abort.signal });
  right.addEventListener('change', event => {
    if (event.target.id !== 'log-filter') return;
    logFilter = event.target.value; logKey = '';
    if (last) update(last.frame, last.history, last.hourly, true);
  }, { signal: abort.signal });
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close(), { signal: abort.signal });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); }, { signal: abort.signal });

  /** 替换左右内容前释放图表；同一状态重复通知不会重建DOM。 */
  function setView(next) {
    if (view?.state === next.state && view?.deviceId === next.deviceId) return;
    view = { ...next }; charts?.dispose();
    const content = view.state === 'OVERVIEW' ? overviewPanels() : view.state === 'DEVICE' ? devicePanels(view.deviceId) : rectifierPanels(view.state);
    left.innerHTML = content.left; right.innerHTML = content.right; left.scrollTop = 0; right.scrollTop = 0;
    fields = new Map();
    for (const element of [...left.querySelectorAll('[data-field]'), ...right.querySelectorAll('[data-field]')]) {
      if (!fields.has(element.dataset.field)) fields.set(element.dataset.field, []);
      fields.get(element.dataset.field).push(element);
    }
    logKey = ''; logFilter = 'all'; charts = createCharts(view); setStep(processStep);
    if (last) update(last.frame, last.history, last.hourly, true);
  }

  /** 数值与图表至多每250毫秒更新一次，不在每个渲染帧执行ECharts布局。 */
  function update(frame, history = [], hourly = [], force = false) {
    last = { frame, history, hourly };
    const now = performance.now();
    if (!frame || !view || (!force && now - lastRender < 250)) return;
    lastRender = now;
    const { storage, bus, environment: e, diesel } = frame;
    const devices = Object.fromEntries(frame.devices.map(device => [device.id, device]));
    const clockSec = frame.clockTimeSec ?? frame.simTimeSec;
    document.querySelector('#clock').textContent = new Date(clockSec * 1000).toISOString().slice(11, 19);
    document.querySelector('#weather-summary').textContent = '风速 ' + number(e.windSpeed) + ' m/s · 浪高 ' + number(e.waveHeight) + ' m · 流速 ' + number(e.tidalVelocity) + ' m/s';
    const tension = document.querySelector('#tension');
    tension.dataset.level = frame.ems.tensionLevel; tension.textContent = '● ' + LEVEL_NAMES[frame.ems.tensionLevel];
    const common = {
      generation: number(bus.totalGenerationKw), load: number(bus.totalLoadKw),
      'renewable-share': number(bus.totalGenerationKw > 0 ? bus.renewableKw / bus.totalGenerationKw * 100 : 0) + '%',
      'requested-load': number(bus.requestedLoadKw) + ' kW',
      'original-load': number(frame.loads.reduce((sum, load) => sum + load.originalRequestedKw, 0)) + ' kW',
      'load-actions': number(bus.coordinationKw || 0) + ' / ' + number(bus.shedKw) + ' kW',
      coordination: number(bus.coordinationKw || 0) + ' kW', shed: number(bus.shedKw) + ' kW',
      unserved: number(bus.unservedKw) + ' kW',
      'storage-mode': storage.powerKw > 0.01 ? '充电中' : storage.powerKw < -0.01 ? '放电中' : '待机',
      'storage-power': number(storage.powerKw) + ' kW', 'battery-power': number(storage.batteryPowerKw) + ' kW',
      hold: storage.holdHours === null ? '当前无供电缺口' : number(storage.holdHours, 2) + ' 小时',
      soc: number(storage.soc * 100) + '%', 'available-energy': number(storage.availableKwh) + ' kWh',
      'soc-limits': CONFIG.storage.minSoc * 100 + '% — ' + CONFIG.storage.maxSoc * 100 + '%',
      curtailed: number(bus.curtailedKw) + ' kW', 'balance-error': number(bus.balanceErrorPct, 4) + '%',
      'history-note': hourly.length < 2 ? '历史采集中；每60仿真秒增加一个采样，不预填虚构历史。' : '已采集 ' + hourly.length + ' 个分钟采样，保留最近24小时；横轴为连续推演时间。',
    };
    Object.entries(common).forEach(([key, value]) => put(key, value));
    if (view.state === 'OVERVIEW') {
      right.querySelector('#diesel-criteria').innerHTML = renderDiesel(frame);
    } else if (view.state === 'DEVICE') {
      const device = devices[view.deviceId];
      Object.entries({
        'device-power': number(device.powerKw), 'device-rated': number(device.ratedKw), 'device-efficiency': number(device.efficiency * 100) + '%',
        'device-energy': number(device.energyKwh, 2) + ' kWh', 'device-runtime': number(device.runTimeSec / 3600, 2) + ' 小时',
        'wind-speed': number(e.windSpeed) + ' m/s', 'wind-limits': CONFIG.wind.cutIn + ' / ' + CONFIG.wind.ratedSpeed + ' / ' + CONFIG.wind.cutOut + ' m/s',
        irradiance: number(e.irradiance, 0) + ' W/m²', 'cell-temp': number(e.cellTemp) + ' ℃', 'ambient-temp': number(e.ambientTemp) + ' ℃',
        'temperature-coefficient': number(CONFIG.pv.temperatureCoefficient * 100) + '%/℃',
        'wave-height': number(e.waveHeight, 2) + ' m', 'wave-period': number(e.wavePeriod) + ' 秒',
        'wave-fault': devices.wave.units.filter(unit => unit.fault).map(unit => unit.id.replace('wave-', '') + '号').join('、') || '无',
        'capture-efficiency': CONFIG.wave.captureEfficiency * 100 + '%',
        'tidal-speed': number(e.tidalVelocity, 2) + ' m/s', 'tidal-diameter': CONFIG.tidal.diameterM + ' m', 'tidal-cut-in': CONFIG.tidal.cutIn + ' m/s', 'tidal-cp': CONFIG.tidal.powerCoefficient,
        'diesel-one': diesel.unit1.running ? number(diesel.unit1.powerKw) + ' kW · 供电中' : '备用待机',
        'diesel-two': diesel.unit2.running ? number(diesel.unit2.powerKw) + ' kW · 供电中' : '备用待机',
        'diesel-one-time': number(diesel.unit1.runTimeSec, 0) + ' 秒', 'diesel-two-time': number(diesel.unit2.runTimeSec, 0) + ' 秒',
        change10: number(device.metrics.change10Pct) + '%', std60: number(device.metrics.std60Pct) + '%', deviation: number(device.metrics.deviationPct) + '%',
        'curve-note': view.deviceId === 'storage' ? '正功率为充电，负功率为放电；达到电量边界时对应方向关闭。' : view.deviceId === 'diesel' ? '曲线是已运行机组的额定上限，实际输出随调度变化。' : view.deviceId === 'loads' ? '理论曲线为非高峰日内负载；当前点反映作业协调与实际供电。' : '理论曲线复用物理模型。当前点还受子机差异、故障与限功率影响。',
      }).forEach(([key, value]) => put(key, value));
      left.querySelector('#device-status').innerHTML = '<span>设备状态</span><span class="status-badge" data-level="' + (device.alarm ? 'CRITICAL' : 'NORMAL') + '">' + (device.alarm ? '波动告警' : '运行正常') + '</span>';
      left.querySelector('#unit-details').innerHTML = view.deviceId === 'loads'
        ? frame.loads.map(load => '<div class="stat-row"><span>' + escapeHtml(load.name) + '<br><small>' + (load.sheddable ? '切除优先级 ' + load.priority : '不可主动切除') + '</small></span><strong>' + number(load.powerKw) + ' kW<br><small>' + (load.unservedKw > 0 ? '未满足 ' + number(load.unservedKw) + ' kW' : load.shed ? '已切除' : load.coordinatedKw > 0 ? '作业协调 −' + number(load.coordinatedKw) + ' kW' : '正常供电') + '</small></strong></div>').join('')
        : device.units.length ? device.units.map((unit, index) => '<div class="stat-row"><span>' + (index + 1) + '号单元</span><strong>' + number(unit.powerKw) + ' kW · ' + (unit.fault ? '故障' : unit.alarm ? '告警' : '正常') + '</strong></div>').join('')
        : '<div class="empty-state">统一储能单元，实时状态见上方面板。</div>';
    } else {
      const r = frame.rectifier;
      Object.entries({
        'bus-voltage': number(bus.voltageV), 'rectifier-efficiency': number(r.efficiency * 100),
        'module-temp': number(r.temperatureC) + ' ℃', 'base-temp': number(r.baseTemperatureC) + ' ℃',
        mppt: number(r.mpptEfficiency * 100) + '%', protection: r.protectionClosed ? '正常闭合' : '保护断开', heartbeat: number(r.heartbeatMs, 0) + ' ms',
        'balance-check': '核验误差 ' + number(bus.balanceErrorPct, 5) + '% · ' + (bus.balanceErrorPct < 1 ? '满足 < 1% 要求' : '功率平衡异常'),
      }).forEach(([key, value]) => put(key, value));
      for (const [id, power] of [['wind', devices.wind.powerKw], ['pv', devices.pv.powerKw], ['marine', devices.wave.powerKw + devices.tidal.powerKw], ['storage', storage.powerKw]]) {
        put('port-' + id + '-v', number(CONFIG.bus.voltageV, 0)); put('port-' + id + '-a', number(power * 1000 / CONFIG.bus.voltageV)); put('port-' + id + '-p', number(power));
        put('port-' + id + '-mode', id === 'storage' ? power > 0.01 ? '充电' : power < -0.01 ? '放电' : '待机' : power > 0.01 ? '汇入' : '待机');
      }
      const sumRight = bus.totalLoadKw + storage.powerKw + bus.conversionLossKw;
      left.querySelector('#balance-equation').innerHTML = '<div>风 ' + number(devices.wind.powerKw) + ' + 光 ' + number(devices.pv.powerKw) + '<br>+ 浪 ' + number(devices.wave.powerKw) + ' + 流 ' + number(devices.tidal.powerKw) + ' + 柴 ' + number(devices.diesel.powerKw) + '</div><div>= 负载 ' + number(bus.totalLoadKw) + '<br>+ 储能 (' + number(storage.powerKw) + ') + 损耗 ' + number(bus.conversionLossKw) + '</div><strong>' + number(bus.totalGenerationKw, 2) + ' = ' + number(sumRight, 2) + ' kW</strong>';
    }
    const alarm = right.querySelector('#current-alarm');
    if (alarm) alarm.innerHTML = renderAlarm(frame, view.state === 'DEVICE' ? view.deviceId : null);
    const logs = right.querySelector('#dispatch-logs');
    if (logs) {
      const key = [frame.ems.logs.at(-1)?.id, frame.ems.logs.length, logFilter, view.deviceId].join(':');
      if (key !== logKey) { logKey = key; logs.innerHTML = renderLogs(frame.ems.logs, { type: view.state === 'DEVICE' ? 'alarm' : logFilter, deviceId: view.state === 'DEVICE' ? view.deviceId : null }); }
    }
    charts.update(frame, history, hourly);
  }

  setView({ state: 'OVERVIEW', deviceId: null });
  return { setView, update, setStep, dispose() { abort.abort(); charts?.dispose(); } };
}