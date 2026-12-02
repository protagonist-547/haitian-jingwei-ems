/** 本地图表：四态切换时销毁旧实例，所有曲线只使用统一仿真帧与真实推进的历史。 */
import * as echarts from '../../vendor/echarts/echarts.esm.min.js';
import { CONFIG, COLORS, DEVICE_META } from '../config.js';
import { windPower, pvPower, wavePower, tidalPower, platformLoads } from '../sim/devices.js';
import { number } from './alerts.js';

const sourceIds = ['wind', 'pv', 'wave', 'tidal', 'diesel'];
const textColor = '#8eacbc';
const gridColor = '#264353';

/** 通用坐标图，单位写在坐标轴上，关闭数据过渡避免高倍速累积动画。 */
function coordinateOption(xName, yName = 'kW') {
  return {
    animation: false,
    textStyle: { fontFamily: 'Microsoft YaHei', color: textColor, fontSize: 10 },
    grid: { left: 39, right: 16, top: 28, bottom: 28 },
    tooltip: { trigger: 'axis', confine: true, backgroundColor: '#071c2ef5', borderColor: '#315d6e', textStyle: { color: '#d5e7ef', fontSize: 11 }, valueFormatter: value => number(value) },
    xAxis: { type: 'value', name: xName, nameLocation: 'middle', nameGap: 21, nameTextStyle: { fontSize: 9 }, axisLine: { lineStyle: { color: gridColor } }, axisLabel: { color: textColor, fontSize: 9 }, splitLine: { show: false } },
    yAxis: { type: 'value', name: yName, nameTextStyle: { color: textColor, fontSize: 9 }, axisLabel: { color: textColor, fontSize: 9 }, splitLine: { lineStyle: { color: gridColor, opacity: 0.35 } } },
  };
}

/** 环形图的剩余空间只是刻度，不是另一个能源来源。 */
function socOption(frame) {
  const soc = frame.storage.soc * 100;
  const color = soc < 20 ? COLORS.alarm : COLORS.storage;
  return {
    animation: false,
    series: [{ type: 'pie', radius: ['73%', '88%'], center: ['50%', '50%'], startAngle: 90, silent: true, label: { show: false }, data: [{ value: soc, itemStyle: { color } }, { value: 100 - soc, itemStyle: { color: '#173c48' } }] }],
    graphic: [
      { type: 'text', left: 'center', top: '35%', style: { text: number(soc) + '%', fill: '#dceef3', font: '27px Bahnschrift, sans-serif' } },
      { type: 'text', left: 'center', top: '64%', style: { text: '储能电量', fill: textColor, font: '10px Microsoft YaHei' } },
    ],
  };
}

/** 分钟级能源构成，横轴表示连续推演小时，场景切时不会令曲线回退。 */
function energyOption(frame, hourly) {
  const option = coordinateOption('已推演小时');
  option.legend = { top: 0, itemWidth: 9, itemHeight: 5, textStyle: { color: textColor, fontSize: 9 }, data: [...sourceIds.map(id => DEVICE_META[id].name.replace('机组', '').replace('装置', '').replace('阵列', '')), '负载'] };
  option.grid.top = 48;
  option.grid.right = 9;
  option.series = sourceIds.map(id => ({
    name: DEVICE_META[id].name.replace('机组', '').replace('装置', '').replace('阵列', ''),
    type: 'line', stack: '发电', showSymbol: false,
    lineStyle: { width: 1, color: COLORS[id] }, itemStyle: { color: COLORS[id] },
    areaStyle: { color: COLORS[id], opacity: 0.25 },
    data: hourly.map(sample => [(sample.simTimeSec - CONFIG.clock.initialHour * 3600) / 3600, sample[id]]),
  }));
  option.series.push({ name: '负载', type: 'line', showSymbol: false, lineStyle: { color: COLORS.loads, width: 1.5, type: 'dashed' }, itemStyle: { color: COLORS.loads }, data: hourly.map(sample => [(sample.simTimeSec - CONFIG.clock.initialHour * 3600) / 3600, sample.load]) });
  return option;
}

/** 储能充放电在同一时刻只出现在母线的一侧，避免桑基图形成循环。 */
function sankeyOption(frame) {
  const nodes = [{ name: '直流母线', itemStyle: { color: '#a8d6e0' } }];
  const links = [];
  const add = (name, value, color, incoming) => {
    if (value <= 0.001) return;
    nodes.push({ name, itemStyle: { color } });
    links.push({ source: incoming ? name : '直流母线', target: incoming ? '直流母线' : name, value });
  };
  sourceIds.forEach(id => {
    const device = frame.devices.find(item => item.id === id);
    add({ wind: '风电', pv: '光伏', wave: '波浪', tidal: '海流', diesel: '柴油' }[id], device.powerKw, COLORS[id], true);
  });
  if (frame.storage.powerKw < 0) add('储能放电', -frame.storage.powerKw, COLORS.storage, true);
  else add('储能充电', frame.storage.powerKw, COLORS.storage, false);
  frame.loads.forEach(load => add(load.name.replace('系统', '').replace('机器人', '').replace('与卫星通信', '通信').replace('平台与航标', ''), load.powerKw, COLORS.loads, false));
  add('变换损耗', frame.bus.conversionLossKw, '#67849b', false);
  return {
    animation: false,
    tooltip: { trigger: 'item', confine: true, formatter: item => (item.dataType === 'edge' ? item.data.source + ' → ' + item.data.target : item.name) + '：' + number(item.value) + ' kW' },
    series: [{ type: 'sankey', left: 5, right: 68, top: 5, bottom: 5, nodeWidth: 8, nodeGap: 10, layoutIterations: 12, data: nodes, links, draggable: false, emphasis: { focus: 'adjacency' }, label: { color: '#a4c1d0', fontSize: 9 }, lineStyle: { color: 'source', opacity: 0.34, curveness: 0.5 }, itemStyle: { borderWidth: 0 } }],
  };
}

/** 秒级功率曲线同时标记均值与超过额定30%变化量的参考告警区。 */
function powerOption(frame, history, deviceId) {
  const device = frame.devices.find(item => item.id === deviceId);
  const points = history.map(sample => [(sample.simTimeSec - frame.simTimeSec) / 60, sample.power[deviceId]]);
  const mean = points.reduce((sum, point) => sum + point[1], 0) / Math.max(1, points.length);
  const threshold = device.ratedKw * CONFIG.ems.changeThreshold;
  const option = coordinateOption('距当前 / 分钟');
  option.xAxis.min = -10; option.xAxis.max = 0;
  option.series = [{ name: device.name, type: 'line', showSymbol: points.length === 1, symbolSize: 4, lineStyle: { color: device.alarm ? COLORS.alarm : COLORS[deviceId], width: 1.5 }, itemStyle: { color: COLORS[deviceId] }, data: points,
    markLine: { silent: true, symbol: 'none', label: { formatter: '均值 ' + number(mean), position: 'insideEndTop', color: '#86a7b8', fontSize: 9 }, lineStyle: { color: '#718a9b', type: 'dashed' }, data: [{ yAxis: mean }] },
    markArea: { silent: true, label: { show: false }, itemStyle: { color: '#ef44440c' }, data: [[{ yAxis: mean + threshold }, { yAxis: Math.max(device.ratedKw, mean + threshold) }], [{ yAxis: Math.min(0, mean - threshold) }, { yAxis: mean - threshold }]] },
  }];
  return option;
}

/** 直接复用发电公式绘制理论曲线；实际工作点含空间差、故障与限功率。 */
function characteristicOption(frame, deviceId) {
  const e = frame.environment;
  const device = frame.devices.find(item => item.id === deviceId);
  const line = [];
  let xName, x, secondary = null;
  if (deviceId === 'wind') {
    xName = '风速 / m·s⁻¹'; x = e.windSpeed;
    for (let v = 0; v <= 28; v += 0.25) line.push([v, CONFIG.wind.count * windPower(v)]);
  } else if (deviceId === 'pv') {
    xName = '辐照度 / W·m⁻²'; x = e.irradiance;
    for (let g = 0; g <= 1100; g += 25) line.push([g, pvPower(g, e.ambientTemp + CONFIG.pv.temperatureRisePerIrradiance * g)]);
  } else if (deviceId === 'wave') {
    xName = '有效波高 / m'; x = e.waveHeight;
    for (let h = 0; h <= 5.5; h += 0.1) line.push([h, CONFIG.wave.count * wavePower(h, e.wavePeriod)]);
  } else if (deviceId === 'tidal') {
    xName = '海流速度 / m·s⁻¹'; x = e.tidalVelocity;
    for (let u = 0; u <= 2.5; u += 0.05) line.push([u, CONFIG.tidal.count * tidalPower(u)]);
  } else if (deviceId === 'storage') {
    xName = '储能电量 / %'; x = frame.storage.soc * 100;
    const low = CONFIG.storage.minSoc * 100, high = CONFIG.storage.maxSoc * 100, limit = CONFIG.storage.maxPowerKw;
    line.push([low, limit], [high - 0.001, limit], [high, 0]);
    secondary = [[low, 0], [low + 0.001, -limit], [high, -limit]];
  } else if (deviceId === 'diesel') {
    xName = '在运机组 / 台'; x = Number(frame.diesel.unit1.running) + Number(frame.diesel.unit2.running);
    line.push([0, 0], [1, CONFIG.diesel.unitKw], [2, CONFIG.diesel.unitKw * 2]);
  } else {
    xName = '日内时刻 / 小时'; x = e.hour;
    for (let h = 0; h <= 24; h += 0.1) line.push([h, platformLoads({ hour: h }, { peak: false }, 0).reduce((sum, load) => sum + load.requestedKw, 0)]);
  }
  const option = coordinateOption(xName);
  option.series = [{ name: deviceId === 'storage' || deviceId === 'diesel' ? '运行边界' : deviceId === 'loads' ? '非高峰典型负载' : '理论出力', type: 'line', showSymbol: false, lineStyle: { color: COLORS[deviceId], width: 1.5 }, data: line },
    { name: '当前工作点', type: 'scatter', symbolSize: 9, itemStyle: { color: device.alarm ? COLORS.alarm : '#d7f7fb', borderColor: COLORS[deviceId], borderWidth: 2 }, data: [[x, device.powerKw]] }];
  if (secondary) option.series.push({ name: '放电边界', type: 'line', showSymbol: false, lineStyle: { color: COLORS.storage, type: 'dashed' }, data: secondary });
  if (deviceId === 'diesel') { option.xAxis.min = 0; option.xAxis.max = 2; option.xAxis.minInterval = 1; }
  return option;
}

/** 750 V曲线显示设计参考带；若失电则保留0 V，不能人为截断异常。 */
function busOption(frame, history) {
  const option = coordinateOption('距当前 / 分钟', 'V');
  option.xAxis.min = -10; option.xAxis.max = 0;
  option.yAxis.min = history.some(sample => sample.busVoltage < CONFIG.bus.voltageV - CONFIG.bus.maxVoltageDeviationV) ? 0 : CONFIG.bus.voltageV - CONFIG.bus.maxVoltageDeviationV;
  option.yAxis.max = CONFIG.bus.voltageV + CONFIG.bus.maxVoltageDeviationV;
  option.series = [{ name: '直流母线', type: 'line', showSymbol: history.length === 1, symbolSize: 4, lineStyle: { color: COLORS.wind, width: 1.5 }, data: history.map(sample => [(sample.simTimeSec - frame.simTimeSec) / 60, sample.busVoltage]),
    markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: '#6e9ba5', type: 'dashed' }, data: [{ yAxis: CONFIG.bus.voltageV }] },
    markArea: { silent: true, label: { show: false }, itemStyle: { color: '#22d3ee08' }, data: [[{ yAxis: CONFIG.bus.voltageV - CONFIG.bus.maxVoltageDeviationV }, { yAxis: CONFIG.bus.voltageV + CONFIG.bus.maxVoltageDeviationV }]] },
  }];
  return option;
}

/** 图表实例仅随视图创建；ResizeObserver处理侧栏尺寸变化并在退出时释放。 */
export function createCharts(view) {
  const charts = new Map();
  const observer = new ResizeObserver(entries => entries.forEach(entry => {
    const chart = charts.get(entry.target.dataset.chart);
    if (chart && entry.contentRect.width > 0) chart.resize();
  }));
  document.querySelectorAll('[data-chart]').forEach(element => {
    charts.set(element.dataset.chart, echarts.init(element, null, { renderer: 'canvas', devicePixelRatio: Math.min(devicePixelRatio, 2) }));
    observer.observe(element);
  });
  return {
    update(frame, history, hourly) {
      charts.forEach((chart, id) => {
        const option = id === 'soc' ? socOption(frame) : id === 'energy' ? energyOption(frame, hourly)
          : id === 'sankey' ? sankeyOption(frame) : id === 'power' ? powerOption(frame, history, view.deviceId)
          : id === 'characteristic' ? characteristicOption(frame, view.deviceId) : busOption(frame, history);
        chart.setOption(option, { notMerge: true, lazyUpdate: true });
      });
    },
    dispose() { observer.disconnect(); charts.forEach(chart => chart.dispose()); charts.clear(); },
    resize() { charts.forEach(chart => chart.resize()); },
  };
}