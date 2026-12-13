import {
  cabinZones,
  capabilities,
  dimensions,
  exhibits,
  resourceIndex,
  sources,
  viewNames,
} from '../content/data.js';
import { icon } from '../ui/graphics.js';
import { parts } from '../content/parts.js';
import { flightPanel } from './flight-exhibit.js';

const dataButton = (attr, value, label, active) =>
  `<button data-${attr}="${value}" aria-pressed="${active}">${label}</button>`;
const back = `<button class="back" data-mode="exterior">${icon('left', 13)}整机</button>`;
const head = (title, end) => `<div class="panel-top"><h2>${title}</h2>${end}</div>`;
const source = (url, label) =>
  `<a class="source-foot" href="${url}" target="_blank" rel="noopener noreferrer">${icon('book', 15)}${label}<span>↗</span></a>`;
export function partDetail(id) {
  const part = parts.find(item => item.id === id);
  if (!part) return '<p class="panel-copy">点选模型、编号标注或目录，查看部件的位置、用途与外形特征。左右以面向机头为准。</p>';
  return `<h3>${part.title}</h3><dl>${[['位置', part.position], ['用途', part.purpose], ['识别', part.feature]].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}
export function renderPanel({ mode, view, zone, overlay, topic, part }) {
  if (mode === 'flight') return head('飞行观察', back) + flightPanel();
  if (mode === 'exterior') {
    const rows = [
      ['机长', dimensions.length],
      ['翼展', dimensions.span],
      ['标准机身宽度', dimensions.width],
    ];
    return (
      head('机体档案', icon('cube', 19)) +
      `<div class="panel-id"><p class="panel-sub">基础机型</p><h3 class="panel-model">Boeing 747-8I</h3></div><dl class="metrics">${rows.map(([label, n]) => `<div class="metric"><dt>${label}</dt><dd>${n.toFixed(2)}<small>米</small></dd></div>`).join('')}</dl>` +
      source(sources.drawing, '尺寸依据 · 波音 Rev E')
    );
  }
  if (mode === 'parts')
    return head('部件目录', back) +
      `<div class="part-list">${parts.map(p => dataButton('part', p.id, '<b>' + p.number + '</b>' + p.title, part === p.id)).join('')}</div><div id="part-detail" aria-live="polite">${partDetail(part)}</div>`;
  if (mode === 'ortho')
    return (
      head('三视图', back) +
      `<div class="segments">${['side', 'top', 'front'].map((k) => dataButton('view', k, viewNames[k], k === view)).join('')}</div><p class="panel-copy">沿机身三条轴线观察。开启叠图后，红线显示从波音尺寸图独立描取的主要轮廓。</p><div class="panel-section"><button class="overlay-toggle" data-action="overlay" aria-pressed="${overlay}"><span class="swatch"></span>${overlay ? '隐藏' : '显示'}图纸轮廓</button></div><p class="panel-section panel-copy">参照采用基础机型图纸，机体按收起起落架的姿态展示。</p>` +
      source(sources.drawing, '图纸依据 · 第 16 页')
    );
  if (mode === 'cabin') {
    const item = cabinZones.find((o) => o.id === zone),
      choices = cabinZones.filter((o) => o.deck === view);
    return (
      head('双层客舱', back) +
      `<div class="segments">${dataButton('deck', 'main', '主甲板', view === 'main')}${dataButton('deck', 'upper', '上层甲板', view === 'upper')}</div><div class="zone-list">${choices.map((o) => dataButton('zone', o.id, o.title, zone === o.id)).join('')}</div>` +
      (item
        ? `<div><span class="evidence">${item.evidence}</span><p class="panel-copy">${item.description}</p><button class="back panel-section" data-deck="${view}">${icon('left', 12)}返回整层侧剖</button></div>`
        : `<p class="panel-copy">当前甲板的近侧外壳已剖开。选择舱内标记可近看家具。甲板截面参考波音图纸，内部的房间位置、尺度和间隔均为展陈估算。</p>`) +
      source(item?.source || sources.sections, item ? '查看展项来源' : '基础机型 · 客舱横剖面')
    );
  }
  const item = capabilities.find((o) => o.id === topic);
  return (
    head('任务演示', back) +
    `<div class="segments">${capabilities.map((o) => dataButton('topic', o.id, o.title, o.id === topic)).join('')}</div><div><span class="evidence">${item.evidence}</span><p class="panel-copy">${item.description}</p></div>` +
    source(item.source, '公开说明 · 美国空军')
  );
}

export function renderCards() {
  return exhibits
    .map(
      ([id, title, note]) =>
        `<button class="card" data-mode="${id}" aria-pressed="false"><canvas aria-hidden="true"></canvas><span><strong>${title}</strong><small>${note}</small></span>${icon('arrow')}</button>`,
    )
    .join('');
}

export function renderSources() {
  return resourceIndex
    .map(
      ([title, desc, url]) =>
        `<a class="source-row" href="${url}" target="_blank" rel="noopener noreferrer"><span><strong>${title}</strong><small>${desc}</small></span>${icon('external', 16)}</a>`,
    )
    .join('');
}
