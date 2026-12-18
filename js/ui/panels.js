/** 四态面板控制：遥测来自统一数据帧；视图切换保留页面骨架并释放旧图表。 */
import { resourceIdle } from '../sim/devices.js';
import { dashboard, penPanels, updateFarm } from './farm.js';
import { icon } from './icons.js';
import { CONFIG, DEVICE_META } from '../config.js';
import { createCharts } from './charts.js';
import { unitName, LEVEL_NAMES, escapeHtml, number, signed, renderDiesel, renderAlarm, renderLogs } from './alerts.js';

const STEPS = [
  { title: '多源输入', text: '风电、光伏、海洋能分路接入。出力为零时该通道停流，储能接在第四端口。' },
  { title: '整流变换', text: '风电与海洋能经整流变换。光伏有出力时跟踪最大功率点。' },
  { title: '母线汇流', text: '铜排将净功率分配给六座网箱和公共设施。储能参与平衡，母线标称 750 V。' },
  { title: '双向储能', text: '白线向负载供电。绿色箭头指向电池，琥珀色箭头指回母线。' },
];

/** 以下短模板只生成结构；实时值使用textContent填充，避免不断销毁焦点元素。 */
const field = (key, tag = 'strong') => '<' + tag + ' data-field="' + key + '">—</' + tag + '>';
const row = (label, key) => '<div class="stat-row"><span>' + label + '</span>' + field(key) + '</div>';
const section = (title, hint, content) => '<section class="panel-section"><div class="section-heading"><h2>' + title + '</h2><small>' + hint + '</small></div>' + content + '</section>';
const chart = (id, size = '') => '<div class="chart ' + size + '" data-chart="' + id + '" role="img" aria-label="' + ({ soc: '储能电量环形图', energy: '分源发电历史图', sankey: '实时能流桑基图', power: '设备功率波动曲线', characteristic: '设备特性曲线与工作点', bus: '直流母线电压曲线' }[id]) + '"></div>';
const metric = (label, key, unit) => '<div class="metric"><span>' + label + '</span><div class="metric-value">' + field(key, 'span') + ' <small>' + unit + '</small></div></div>';

/** 调度页与设备页共用紧凑导航，切换设备不需要滚到侧栏末尾。 */
function navigation() {
  const options=Object.entries(DEVICE_META).map(([id, meta])=>'<option value="'+id+'">'+meta.name+'</option>');
  return '<select id="device-jump" aria-label="设备导航"><option value="">设备导航</option>'+options.join('')+'<option value="rectifier">整流汇流舱</option></select>';
}

function logSection(deviceId = null) {
  const filter = deviceId ? '' : '<select id="log-filter" aria-label="筛选调度日志"><option value="all">全部记录</option><option value="alarm">波动告警</option><option value="water">水质变化</option><option value="diesel">柴油启停</option><option value="dispatch">储能与恢复</option><option value="shedding">故障切负荷</option><option value="coordination">高峰负荷协调</option><option value="curtailment">限功率弃电</option><option value="tension">紧张度变化</option><option value="scenario">场景切换</option></select>';
  const expand=deviceId?'':'<button id="log-toggle" aria-expanded="false" aria-controls="log-window" title="展开告警与调度历史">历史</button>';
  return '<section class="panel-section events"><div class="section-heading"><h2>' + (deviceId ? '本设备告警历史' : '告警与调度记录') + '</h2>' + filter + expand+'</div><div id="log-window" class="event-window"><div id="current-alarm"></div><div id="dispatch-logs" class="log-list"></div></div></section>';
}

/** 全景视图同时显示供需、储能、能量拓扑与可解释的柴油机决策。 */
function overviewPanels() {
  return {
    left: section('能源运行总览', navigation(), '<div class="metric-grid">' + metric('实际总发电', 'generation', 'kW') + metric('实际总负载', 'load', 'kW') + '</div>' + row('可再生能源占比', 'renewable-share') + row('协调后的负载需求', 'requested-load') + row('作业协调 / 故障切除', 'load-actions') + row('未满足负荷', 'unserved'))
      + section('储能余量', '磷酸铁锂', '<div class="battery-data">'+chart('soc', 'chart-small')+'<div>' + row('状态', 'storage-mode') + row('母线侧', 'storage-power') + row('电池侧', 'battery-power')+'</div></div>' + row('当前缺口可支撑', 'hold') + '<p class="muted">充电为正，放电为负 · 单程效率 95%</p>')
      + section('24小时能源构成', field('history-note','span'), chart('energy', 'chart-tall')),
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
    wave: [['有效波高', 'wave-height'], ['峰值周期', 'wave-period'], ['组内隔离', 'wave-fault'], ['捕获综合效率', 'capture-efficiency']],
    tidal: [['海流速度', 'tidal-speed'], ['转子直径', 'tidal-diameter'], ['切入速度', 'tidal-cut-in'], ['功率系数', 'tidal-cp']],
    storage: [['储能电量', 'soc'], ['母线接口功率', 'storage-power'], ['电池内部功率', 'battery-power'], ['可用电量', 'available-energy'], ['缺口可支撑', 'hold'], ['允许电量区间', 'soc-limits']],
    diesel: [['一号机状态', 'diesel-one'], ['二号机状态', 'diesel-two'], ['一号本轮运行', 'diesel-one-time'], ['二号本轮运行', 'diesel-two-time']],
    loads: [['原始负荷需求', 'original-load'], ['作业功率协调', 'coordination'], ['故障切负荷', 'shed'], ['未满足负荷', 'unserved']],
  };
  return definitions[id].map(([label, key]) => row(label, key)).join('');
}

function devicePanels(deviceId,unitId) {
  const meta = DEVICE_META[deviceId];
  return {
    left: section(unitId?unitName(unitId)+' · 当前':meta.name, navigation(), '<div class="metric-grid">' + metric('实时功率', 'device-power', 'kW') + metric('额定容量', 'device-rated', 'kW') + '</div><div id="device-status" class="stat-row"></div>' + row(deviceId === 'storage' ? '单程充放电效率' : '等效变换效率', 'device-efficiency') + row(deviceId === 'loads' ? '累计用电量' : deviceId === 'storage' ? '累计充放电吞吐量' : '累计送出电量', 'device-energy') + row('有效运行时间', 'device-runtime') + '')
      + section('环境与运行参数', '', environmentRows(deviceId))
      + section(deviceId === 'loads' ? '负荷分级与状态' : '子机状态', deviceId === 'loads' ? '通信不可切除' : unitId?field('group-power'):'', '<div id="unit-details"></div>'),
    right: section('功率趋势', '秒级采样', chart('power') + '<div class="curve-key" title="告警还考虑标准差、预测偏差和故障"><span>窗口均值</span><span>±30% 额定功率</span></div>')
      + section(deviceId === 'storage' || deviceId === 'diesel' ? '运行边界与工作点' : '特性曲线与工作点', '理论 / 当前', chart('characteristic') + '<p class="muted" data-field="curve-note"></p>')
      + section('波动监测', '实时判据', '<div class="metric-triple"><div>10秒变化率' + field('change10') + '<small>阈值 ＞30%</small></div><div>60秒标准差' + field('std60') + '<small>阈值 ＞15%</small></div><div>5分钟预测偏差' + field('deviation') + '<small>阈值 ＞40%</small></div></div>')
      + logSection(deviceId),
  };
}

/** 原型照片作为结构对照，不将照片标注解释为已经验证的额定参数或认证。 */
function rectifierPanels(state) {
  const portRows = ['wind', 'pv', 'marine', 'storage'].map((id, index) => '<tr><td>' + ['风电', '光伏', '波浪·海流', '储能'][index] + '</td><td>' + field('port-' + id + '-v', 'span') + '</td><td>' + field('port-' + id + '-a', 'span') + '</td><td>' + field('port-' + id + '-p', 'span') + '</td><td>' + field('port-' + id + '-mode', 'span') + '</td></tr>').join('');
  return {
    left: section('母线运行', '', '<div class="metric-grid">' + metric('直流母线', 'bus-voltage', 'V') + metric('变换效率', 'rectifier-efficiency', '%') + '</div>')
      + section('四端口参数', '直流等效', '<table class="port-table" title="波浪与海流共用端口。储能正充负放。分项独立取整。"><thead><tr><th>端口</th><th>V</th><th>A</th><th>kW</th><th>模式</th></tr></thead><tbody>' + portRows + '</tbody></table>')
      + section('母线电压', '750 ± 15 V', chart('bus'))
      + section('功率平衡核验', 'kW', '<div id="balance-equation" class="balance-equation"></div><div class="balance-check" data-field="balance-check"></div>' + row('限功率弃电', 'curtailed')),
    right: section('装置状态',field('thermal-ambient','span'), row('功率模块温度', 'module-temp') + row('散热底板温度', 'base-temp') + row('MPPT追踪效率', 'mppt') + row('保护模块', 'protection') + row('通信心跳延迟', 'heartbeat'))
      + (state==='EXPLODED'?section('部件参数','14 项','<div class="part-info" role="tooltip" id="part-inspector"><strong id="part-name">装置结构</strong><p id="part-description">三路发电输入，储能双向接入。</p><small id="part-telemetry">直流母线 750 V</small></div>'):
        section('汇流过程', '<button id="auto-step" class="inline-link" aria-pressed="true"></button>',
          '<div class="step-controls">' + STEPS.map((step, index) =>
            '<button class="step-button" data-step="' + (index + 1) + '" title="' + step.text + '"><i>0' + (index + 1) + '</i><span>' + step.title + '</span>' + field('step-'+(index+1)) + '</button>').join('') +
          '</div><p id="step-description" class="sr-only"></p>'))
      + section('实物原型', '', '<div class="prototype-grid"><button class="prototype-button" data-photo="device_photo.jpg" aria-label="放大装置外观原型"><img src="./assets/device_photo.jpg" alt="整流与储能装置外观"><span>实物外观 ↗</span></button><button class="prototype-button" data-photo="device_exploded.jpg" aria-label="放大装置爆炸图原型"><img src="./assets/device_exploded.jpg" alt="整流与储能装置部件爆炸图"><span>原型爆炸图 ↗</span></button></div>')
,
  };
}

/** 公开面板接口。顶栏、场景、相机事件由main统一绑定，本模块仅负责面板内部交互。 */
export function createPanels({ onSelect, onBack, onStep, onAutoStep, schools } = {}) {
  const left = document.querySelector('#left-panel');
  const right = document.querySelector('#right-panel');
  const dialog = document.querySelector('#photo-dialog');
  const abort = new AbortController();
  let view = null, charts = null, fields = new Map(), last = null, lastRender = -Infinity;
  let processStep = 1, automatic = true, logFilter = 'all', logKey = '';

  function put(key, value) { (fields.get(key) || []).forEach(element => { element.textContent = value; }); }

  // 状态在暂停切换工况时也会改变，以当前端口值解释柜内线路。
  function explainStep(){
    const el=right.querySelector('#step-description');
    if(!el)return;
    const frame=last?.frame;
    let text=STEPS[processStep-1].text;
    if(frame){
      const pv=frame.devices.find(d=>d.id==='pv');
      if(processStep===2&&pv.powerKw<=.01){
        const offline=pv.fault?'光伏支路已隔离':frame.environment.irradiance<=0?'夜间光伏待机':'光伏待机';
        text=offline+'，跟踪暂停。'+(frame.storage.mode==='discharging'?'储能放电，经双向变换通道补入母线。':'有出力的支路经功率变换接入母线。');
      }
      if(processStep===4){
        const status={charging:'绿色箭头指向电池，余电用于充电。',discharging:'琥珀色箭头指回母线，储能放电补缺。',idle:'储能待机，双向通道无功率传输。'};
        text=status[frame.storage.mode]+(frame.bus.totalLoadKw>.01?'白线通向负载。':'负载暂未获供电。')+
          (frame.diesel.unit1.running?'柴油已并入。':'柴油按需启机。');
      }
    }
    if(el.textContent!==text)el.textContent=text;
    const button=right.querySelector('[data-step="'+processStep+'"]');
    if(button)button.title=text;
  }

  /** 步骤文字与3D选择共用同一编号，自动播放的计时仍由main负责。 */
  function setStep(step) {
    processStep = step;
    right.querySelectorAll('[data-step]').forEach(button => {
      const active = Number(button.dataset.step) === step;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      if(active)button.setAttribute('aria-describedby','step-description');
      else button.removeAttribute('aria-describedby');
    });
    explainStep();
    const button = right.querySelector('#auto-step');
    if (button) { button.innerHTML = automatic ? icon('pause')+'暂停轮播' : icon('play')+'自动轮播'; button.setAttribute('aria-pressed', String(automatic)); }
  }

  /** 只监听侧栏中的按钮，销毁模块时通过AbortController统一解绑。 */
  function click(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.select) onSelect?.(button.dataset.select);
    else if(button.id==='log-toggle'){
      const expanded=right.classList.toggle('events-expanded');
      button.textContent=expanded?'收起':'历史';
      button.setAttribute('aria-expanded',String(expanded));
      right.scrollTop=0;
    }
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
  left.addEventListener('change',event=>{
    if(event.target.id==='device-jump'&&event.target.value)onSelect?.(event.target.value);
  },{signal:abort.signal});
  right.addEventListener('click', click, { signal: abort.signal });
  right.addEventListener('change', event => {
    if (event.target.id !== 'log-filter') return;
    logFilter = event.target.value; logKey = '';
    if(!right.classList.contains('events-expanded'))right.querySelector('#log-toggle').click();
    right.querySelector('.event-window').scrollTop=0;
    if (last) update(last.frame, last.history, last.hourly, true);
  }, { signal: abort.signal });
  dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close(), { signal: abort.signal });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); }, { signal: abort.signal });

  /** 替换左右内容前释放图表；同一状态重复通知不会重建DOM。 */
  function setView(next) {
    if (view?.state === next.state && view?.deviceId === next.deviceId && view?.unitId===next.unitId) { view.pen = next.pen || 0; return; }
    view = { ...next }; charts?.dispose();
    const content = view.state === 'OVERVIEW' ? dashboard() : view.state === 'GRID' ? overviewPanels()
      : ['FARM','DIVE'].includes(view.state) ? penPanels(view.state === 'DIVE')
      : view.state === 'DEVICE' ? devicePanels(view.deviceId,view.unitId) : rectifierPanels(view.state);
    right.classList.remove('events-expanded');
    left.innerHTML = content.left; right.innerHTML = content.right; left.scrollTop = 0; right.scrollTop = 0;
    for (const heading of document.querySelectorAll('.section-heading h2')) {
      if (!heading.querySelector('svg')) heading.insertAdjacentHTML('afterbegin',icon(/电|端口|装置|汇流/.test(heading.textContent)?'bolt':'pulse'));
    }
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
    const day=Math.floor(clockSec/86400)+1;
    document.querySelector('.clock-block small').textContent=day>1?'仿真 D'+day:'仿真推演';
    document.querySelector('#clock').textContent = new Date(clockSec * 1000).toISOString().slice(11, 19);
    document.querySelector('#weather-summary').textContent = '风速 ' + number(e.windSpeed) + ' m/s · 浪高 ' + number(e.waveHeight) + ' m · 流速 ' + number(e.tidalVelocity) + ' m/s';
    if(document.body.dataset.storage!==storage.mode)document.body.dataset.storage=storage.mode;
    const tension = document.querySelector('#tension');
    tension.dataset.level = frame.ems.tensionLevel; tension.dataset.caption='供电'+LEVEL_NAMES[frame.ems.tensionLevel];
    const support=frame.ems.tensionLevel==='MEDIUM'&&storage.powerKw<-.01;
    tension.textContent='● '+(support?'关注 · 储能放电':'供电'+LEVEL_NAMES[frame.ems.tensionLevel]);
    tension.title = '能源紧张度 · '+LEVEL_NAMES[frame.ems.tensionLevel]+'，点击查看调度判据';
    const common = {
      generation: number(bus.totalGenerationKw), load: number(bus.totalLoadKw),
      'renewable-share': number(bus.totalGenerationKw > 0 ? bus.renewableKw / bus.totalGenerationKw * 100 : 0) + '%',
      'requested-load': number(bus.requestedLoadKw) + ' kW',
      'original-load': number(frame.loads.reduce((sum, load) => sum + load.originalRequestedKw, 0)) + ' kW',
      'load-actions': number(bus.coordinationKw || 0) + ' / ' + number(bus.shedKw) + ' kW',
      coordination: number(bus.coordinationKw || 0) + ' kW', shed: number(bus.shedKw) + ' kW',
      unserved: number(bus.unservedKw) + ' kW',
      'storage-mode': storage.powerKw > 0.01 ? '充电中' : storage.powerKw < -0.01 ? '放电中' : '待机',
      'storage-power': signed(storage.powerKw)+' kW','battery-power': signed(storage.batteryPowerKw) + ' kW',
      hold: storage.holdHours === null ? '当前无供电缺口' : number(storage.holdHours, 2) + ' 小时',
      soc: number(storage.soc * 100) + '%', 'available-energy': number(storage.availableKwh) + ' kWh',
      'soc-limits': CONFIG.storage.minSoc * 100 + '% — ' + CONFIG.storage.maxSoc * 100 + '%',
      curtailed: number(bus.curtailedKw) + ' kW', 'balance-error': number(bus.balanceErrorPct, 4) + '%',
      'history-note': hourly.length < 3 ? '秒级采样' : '分钟采样',
    };
    Object.entries(common).forEach(([key, value]) => put(key, value));
    if (['OVERVIEW','FARM','DIVE'].includes(view.state)) {
      updateFarm(frame,history,view,put,schools[view.pen||0]);
    } else if (view.state === 'GRID') {
      right.querySelector('#diesel-criteria').innerHTML = renderDiesel(frame);
    } else if (view.state === 'DEVICE') {
      const group=devices[view.deviceId];
      const unit=group.units.find(u=>u.id===view.unitId);
      const device=unit?{...group,...unit}:group;
      put('group-power','整组 '+number(group.powerKw)+' kW');
      Object.entries({
        'device-power': view.deviceId==='storage'?signed(device.powerKw):number(device.powerKw), 'device-rated': number(device.ratedKw), 'device-efficiency': unit?.fault?'隔离':number(device.efficiency * 100) + '%',
        'device-energy': number(device.energyKwh, 2) + ' kWh', 'device-runtime': number(device.runTimeSec / 3600, 2) + ' 小时',
        'wind-speed': number(e.windSpeed*(unit&&view.deviceId==='wind'?1+(unit.id==='wind-1'?-1:1)*CONFIG.wind.spatialDifference:1)) + ' m/s', 'wind-limits': CONFIG.wind.cutIn + ' / ' + CONFIG.wind.ratedSpeed + ' / ' + CONFIG.wind.cutOut + ' m/s',
        irradiance: number(e.irradiance, 0) + ' W/m²', 'cell-temp': number(e.cellTemp) + ' ℃', 'ambient-temp': number(e.ambientTemp) + ' ℃',
        'temperature-coefficient': number(CONFIG.pv.temperatureCoefficient * 100) + '%/℃',
        'wave-height': number(e.waveHeight, 2) + ' m', 'wave-period': number(e.wavePeriod) + ' 秒',
        'wave-fault': devices.wave.units.filter(unit => unit.fault).map(unit => unitName(unit.id)).join('、') || '无',
        'capture-efficiency': CONFIG.wave.captureEfficiency * 100 + '%',
        'tidal-speed': number(e.tidalVelocity, 2) + ' m/s', 'tidal-diameter': CONFIG.tidal.diameterM + ' m', 'tidal-cut-in': CONFIG.tidal.cutIn + ' m/s', 'tidal-cp': CONFIG.tidal.powerCoefficient,
        'diesel-one': diesel.unit1.running ? number(diesel.unit1.powerKw) + ' kW · 供电中' : '备用待机',
        'diesel-two': diesel.unit2.running ? number(diesel.unit2.powerKw) + ' kW · 供电中' : '备用待机',
        'diesel-one-time': number(diesel.unit1.runTimeSec, 0) + ' 秒', 'diesel-two-time': number(diesel.unit2.runTimeSec, 0) + ' 秒',
        change10: number(device.metrics.change10Pct) + '%', std60: number(device.metrics.std60Pct) + '%', deviation: number(device.metrics.deviationPct) + '%',
        'curve-note': view.deviceId === 'storage' ? '正功率为充电，负功率为放电；达到电量边界时对应方向关闭。' : view.deviceId === 'diesel' ? '曲线是已运行机组的额定上限，实际输出随调度变化。' : view.deviceId === 'loads' ? '理论曲线为非高峰日内负载；当前点反映作业协调与实际供电。' : '理论曲线复用物理模型。当前点还受子机差异、故障与限功率影响。',
      }).forEach(([key, value]) => put(key, value));
      const idle=resourceIdle(group,e);
      const state=device.fault?'故障支路隔离':device.recovering?'恢复观察':device.alarm?'出力波动':idle?'资源不足 · 待机':view.deviceId==='diesel'&&!frame.diesel.unit1.running?'备用待机':'运行正常';
      const level=device.fault?'CRITICAL':device.alarm?'MEDIUM':'NORMAL';
      left.querySelector('#device-status').innerHTML='<span>设备状态</span><span class="status-badge" data-level="'+level+'">'+state+'</span>';
      const unitDetails=left.querySelector('#unit-details');
      if(['wave','tidal','wind'].includes(view.deviceId)){
        if(!unitDetails.childElementCount)unitDetails.innerHTML=group.units.map(u=>
          '<button class="unit-row" data-inspect="'+u.id+'" aria-pressed="'+(u.id===view.unitId)+'"><span>'+unitName(u.id)+'</span><span></span><strong></strong>'+icon('chevron')+'</button>').join('');
        group.units.forEach((u,i)=>{
          const button=unitDetails.children[i];
          button.dataset.state=u.fault?'fault':u.alarm?'alert':'normal';
          button.children[1].textContent=u.fault?'隔离':u.recovering?'观察中':u.alarm?'波动':u.powerKw>.01?'供电中':'待机';
          button.children[2].textContent=number(u.powerKw,2)+' kW';
        });
      }else unitDetails.innerHTML = view.deviceId === 'loads'
        ? frame.loads.map(load => '<div class="stat-row"><span>' + escapeHtml(load.name) + '<br><small>' + (load.sheddable ? '切除优先级 ' + load.priority : '不可主动切除') + '</small></span><strong>' + number(load.powerKw) + ' kW<br><small>' + (load.unservedKw > 0 ? '未满足 ' + number(load.unservedKw) + ' kW' : load.shed ? '已切除' : load.coordinatedKw > 0 ? '作业协调 −' + number(load.coordinatedKw) + ' kW' : '正常供电') + '</small></strong></div>').join('')
        : device.units.length ? device.units.map((unit, index) => '<div class="stat-row"><span>' + (index + 1) + '号单元</span><strong>' + number(unit.powerKw) + ' kW · ' + (unit.fault ? '故障' : unit.alarm ? '告警' : '正常') + '</strong></div>').join('')
        : '<div class="empty-state">统一储能单元，实时状态见上方面板。</div>';
    } else {
      const r = frame.rectifier;
      explainStep();
      Object.entries({
        'step-1':number(bus.renewableKw)+' kW','step-2':number(r.efficiency*100)+'%',
        'step-3':number(bus.voltageV)+' V',
        'step-4':(storage.mode==='charging'?'充电 ':storage.mode==='discharging'?'放电 ':'待机 ')+signed(storage.powerKw)+' kW',
        'bus-voltage': number(bus.voltageV), 'rectifier-efficiency': number(r.efficiency * 100),
        'thermal-ambient':'环境 '+number(e.ambientTemp)+' ℃',
        'module-temp': number(r.temperatureC) + ' ℃', 'base-temp': number(r.baseTemperatureC) + ' ℃',
        mppt: devices.pv.fault?'支路隔离':devices.pv.powerKw<=.01?'待机':number(r.mpptEfficiency * 100) + '%', protection: r.protectionClosed ? '正常闭合' : '故障支路隔离', heartbeat: number(r.heartbeatMs, 0) + ' ms',
        'balance-check': '平衡误差 ' + number(bus.balanceErrorPct, 4) + '%' + (bus.balanceErrorPct < 1 ? '' : ' · 异常'),
      }).forEach(([key, value]) => put(key, value));
      for(const [name,temp] of [['module-temp',r.temperatureC],['base-temp',r.baseTemperatureC]]){
        right.querySelector('[data-field="'+name+'"]').title='相对环境温升 '+number(temp-e.ambientTemp,2)+' ℃';
      }
      for (const [id, power] of [['wind', devices.wind.powerKw], ['pv', devices.pv.powerKw], ['marine', devices.wave.powerKw + devices.tidal.powerKw], ['storage', storage.powerKw]]) {
        put('port-' + id + '-v', number(bus.voltageV, 1)); const format=id==='storage'?signed:number;
        put('port-' + id + '-a', format(bus.voltageV>0?power * 1000 / bus.voltageV:0)); put('port-' + id + '-p', format(power));
        put('port-' + id + '-mode', id === 'storage' ? power > 0.01 ? '充电' : power < -0.01 ? '放电' : '待机' : power > 0.01 ? '汇入' : '待机');
      }
      const sumRight = bus.totalLoadKw + storage.powerKw + bus.conversionLossKw;
      const kw=id=>number(devices[id].powerKw);
      left.querySelector('#balance-equation').innerHTML =
        '<div>风 '+kw('wind')+'　光 '+kw('pv')+'　浪 '+kw('wave')+'</div>'+
        '<div>流 '+kw('tidal')+'　柴 '+kw('diesel')+'　储能 '+signed(storage.powerKw)+'</div>'+
        '<div>负载 '+number(bus.totalLoadKw)+'　损耗 '+number(bus.conversionLossKw)+'</div>'+
        '<div class="balance-caption">风＋光＋浪＋流＋柴 ＝ 负载＋储能＋损耗</div>'+
        '<strong>'+number(bus.totalGenerationKw,2)+' = '+number(sumRight,2)+' kW</strong>';
    }
    const alarm = right.querySelector('#current-alarm');
    if(alarm){
      const html=renderAlarm(frame,view.state==='DEVICE'?view.deviceId:null,view.unitId);
      if(alarm.dataset.cache!==html){
        alarm.dataset.cache=html;alarm.innerHTML=html;
        const section=right.querySelector('.events .section-heading h2');
        const count=alarm.querySelectorAll('.alarm-banner').length;
        if(section&&view.state==='GRID')section.dataset.count=count>1?String(count):'';
      }
    }
    const logs = right.querySelector('#dispatch-logs');
    if (logs) {
      const key = [frame.ems.logs.at(-1)?.id, frame.ems.logs.length, logFilter,view.deviceId,view.unitId].join(':');
      if (key !== logKey) { logKey = key; logs.innerHTML = renderLogs(frame.ems.logs, { type: view.state === 'DEVICE' ? 'alarm' : logFilter, deviceId:view.state==='DEVICE'?view.unitId||view.deviceId:null }); }
    }
    charts.update(frame, history, hourly);
  }

  setView({ state: 'OVERVIEW', deviceId: null, pen: 0 });
  return { setView, update, setStep, dispose() { abort.abort(); charts?.dispose(); } };
}