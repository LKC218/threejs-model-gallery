import { flightSources } from './flight.js';

export const dimensions = { length: 76.25, span: 68.4, width: 6.50 };

export const sources = {
  drawing: 'https://www.boeing.com/content/dam/boeing/v2/airports/acaps/747-8_Rev_E.pdf#page=16',
  sections: 'https://www.boeing.com/content/dam/boeing/v2/airports/acaps/747-8_Rev_E.pdf#page=22',
  cad: 'https://www.boeing.com/content/dam/boeing/v2/airports/dwgs/7478p.zip',
  photo: 'https://www.dvidshub.net/image/10035005/potus-lands-mcconnell',
  oblique: 'https://www.dvidshub.net/image/10008603/us-president-donald-j-trump-visits-syracuse-ny',
  video: 'https://www.dvidshub.net/video/1013476/president-trump-departs-andrews-aboard-new-air-force-one',
  cabinPhoto: 'https://x.com/StevenCheung47/status/2072307262878540001',
  cabin: 'https://www.airandspaceforces.com/new-bridge-air-force-one-qatar-first-flight-with-trump/',
  mission: 'https://www.dvidshub.net/news/568240/vc-25b-bridge-aircraft-arrives-at-joint-base-andrews-begins-commissioning-flights',
};

// 从波音 Rev E 第 16 页正投影取样，并以第 22 页的截面宽度校核。
// 各站位依次为距机鼻、半宽、机腹高度、机背高度和上层轮廓收窄系数。
export const fuselage = [
  [0, 0, 0, 0, 0],
  [0.27, .42, -.51, .49, 0],
  [.80, .96, -.90, 1.02, .07],
  [1.56, 1.42, -1.26, 1.50, .12],
  [2.52, 1.78, -1.78, 1.98, .18],
  [3.85, 2.12, -2.22, 2.62, .29],
  [5.49, 2.425, -2.66, 3.71, .30],
  [7.20, 2.70, -2.95, 4.30, .29],
  [9, 2.92, -3.18, 4.46, .30],
  [12, 3.15, -3.42, 4.48, .31],
  [16, 3.25, -3.50, 4.48, .31],
  [23, 3.25, -3.56, 4.48, .31],
  [26, 3.25, -3.55, 4.38, .30],
  [29, 3.25, -3.54, 4.11, .29],
  [32, 3.25, -3.54, 3.83, .24],
  [34.5, 3.25, -3.54, 3.55, .10],
  [37, 3.25, -3.54, 3.49, 0],
  [49, 3.25, -3.54, 3.49, 0],
  [56, 3.22, -2.71, 3.49, 0],
  [60, 3.01, -1.92, 3.50, 0],
  [64, 2.46, -1.01, 3.51, 0],
  [68, 1.64, -.03, 3.40, 0],
  [71, 1.02, .66, 3.16, 0],
  [73.2, .60, 1.18, 3.10, 0],
  [74.22, .36, 1.48, 3.02, 0],
  [75.0, .12, 2.60, 2.95, 0],
  [75.4, 0, 2.88, 2.88, 0],
];

// 翼展站位、前缘、后缘、弦线标高、最大厚度。翼尖厚度为展示估算。
export const wing = [
  [1.8, 22.8, 38.1, -2.0, 2.12],
  [3.22, 24.6, 38.0, -1.70, 1.75],
  [7, 27.9, 39.1, -1.17, 1.37],
  [11.93, 32.3, 40.7, -.70, 1.05],
  [16.3, 36.3, 43.25, -.25, .76],
  [21.18, 40.6, 46.4, .20, .55],
  [27, 45.7, 50.1, .77, .33],
  [31, 49.5, 52.6, 1.11, .17],
  [33.55, 50.9, 54.8, 1.40, .08],
  [34.2, 51.94, 55.34, 1.57, .035],
];

export const stabilizer = [
  [0.9, 63.15, 74.5, 1.73, .91],
  [2.28, 64.4, 73.4, 1.91, .80],
  [6.4, 68.4, 74.8, 2.56, .42],
  [10.995, 72.9, 75.32, 3.05, .10],
];

export const fin = [
  [3.05, 58.3, 72.15, 0, .87],
  [4.1, 61.3, 72.56, 0, .82],
  [7.0, 64.9, 73.8, 0, .60],
  [10.4, 69.25, 75.18, 0, .38],
  [13.26, 72.56, 76.25, 0, .19],
];

export const engines = [
  { x: 27.25, y: -3.15, z: 11.93, length: 7.76, radius: 1.73, pylonFront: 31.8, pylonBack: 38.4 },
  { x: 35.86, y: -2.01, z: 21.18, length: 7.76, radius: 1.72, pylonFront: 40.0, pylonBack: 46.0 },
];

export const cabinZones = [
  { id: 'lounge', deck: 'main', title: '会谈区', x: 15.6, z: 0, evidence: '照片参考',
    description: '用首航公开影像中的圆桌、浅色座椅和木饰面构建会谈空间。房间在模型中的位置和尺寸为展示估算。', source: sources.cabin },
  { id: 'work', deck: 'main', title: '办公区', x: 28.6, z: 0, evidence: '功能示意',
    description: '以桌椅和工作台表现飞行期间的办公用途。家具、隔墙和房间位置均为展陈布置。', source: sources.mission },
  { id: 'guest', deck: 'main', title: '随行区', x: 45.8, z: 0, evidence: '功能示意',
    description: '用成排座椅表现随行人员的乘坐空间。座椅数量、分区和尺寸均为展示估算。', source: sources.mission },
  { id: 'service', deck: 'main', title: '客舱服务', x: 58.3, z: 0, evidence: '功能示意',
    description: '用服务台和收纳柜展示大型客舱的一般服务功能。', source: sources.sections },
  { id: 'upper', deck: 'upper', title: '上层客舱', x: 17.2, z: 0, evidence: '功能示意',
    description: '上层甲板的位置依据 747-8I 剖面估算。座椅和隔断用来说明双层客舱的空间关系。', source: sources.sections },
];

export const capabilities = [
  { id: 'comms', title: '安全任务通信', evidence: 'Bridge · 公开说明', source: sources.mission,
    description: '美国空军将安全任务通信列为 Bridge 的核心要求。动线以抽象的连接状态表现空中与地面的联系。' },
  { id: 'continuity', title: '空中指挥连续性', evidence: 'Bridge · 公开说明', source: sources.mission,
    description: '在飞行期间维持总统履职与联络能力。动画用状态卡说明任务连续性。' },
  { id: 'protection', title: '航空器自我防护', evidence: '通用科普', source: sources.mission,
    description: '用三个通用安全目标说明航空器自我防护的用途。图中展示乘员安全、航空器安全和任务保障。' },
];

export const exhibits = [
  ['flight', '起飞演示', '从滑跑到爬升，近看起落架收放'],
  ['parts', '部件拆解', '分开机体，点选部件看说明'],
  ['ortho', '三视图', '从三个方向校核轮廓'],
  ['cabin', '双层客舱', '展开侧剖，查看舱内空间'],
  ['mission', '任务演示', '了解空中履职与安全保障'],
];
export const viewNames = {
  exterior: '整机外观',
  flight: '起飞演示',
  parts: '部件拆解',
  side: '侧视图',
  top: '俯视图',
  front: '正视图',
  main: '主甲板侧剖',
  upper: '上层甲板侧剖',
};
export const resourceIndex = [
  ['波音 · 尺寸三视图', 'Rev E，PDF 第 16 页（印刷页 2-5）', sources.drawing],
  ['波音 · 客舱横剖面', 'PDF 第 21–23 页，标准机身宽度见第 22 页', sources.sections],
  ['波音 · 747-8I 三视图 CAD', 'ZIP 内含 7478p3vue.dwg', sources.cad],
  ['美国空军 · Bridge 项目说明', '过渡任务、安全通信及与正式换代项目的关系', sources.mission],
  ['DVIDS · 麦康奈尔实机照片', '2026 年 10 月，机身涂装与总体外形', sources.photo],
  ['DVIDS · 锡拉丘兹实机照片', '2026 年 10 月，机身文字、尾旗与短舱', sources.oblique],
  ['美国空军 · 首次载总统飞行视频', '2026 年 7 月 1 日，机身近景、滑行与起飞', sources.video],
  ['首航 · 会谈区原始照片', '斯蒂文·张发布，圆桌、座椅与窗边陈设', sources.cabinPhoto],
  ['《空天力量》· 首航报道', '含首航内饰照片的原帖入口', sources.cabin],
  ['波音 · 起落架足迹', 'PDF 第 99 页，轮组布置、轮距、轴距与轮胎规格', flightSources.footprint],
  ['波音 · 地面间隙', 'PDF 第 18 页，747-8 客机的地面姿态与净空范围', flightSources.profile],
  ['747-8I 原型机 · 起落架实拍', '从机腹向后拍摄的主轮布置与支柱外观', flightSources.gearPhoto],
  ['波音 · 747-8I 首飞', '基础机型滑跑、离地与爬升的姿态参考', flightSources.takeoff],
];
