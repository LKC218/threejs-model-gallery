export const groundY = -5.7;
export const takeoffDuration = 36;
export const cycleDuration = 16;

// X 由机鼻向后，Z 正向为机上左侧。纵横间距取自波音 Rev E 第 99 页。
const noseX = 7.7;
const wingX = noseX + 28.12;
export const gearStations = [
  { id: 'nose', title: '前起落架', kind: 'nose', x: noseX, z: 0, radius: 0.635, track: 0.91,
    description: '双轮并列。抬头时前轮先离地，减震支柱随载荷释放而伸长。' },
  ...[1, -1].flatMap(side => [
    { id: 'wing-' + (side > 0 ? 'l' : 'r'), title: (side > 0 ? '左' : '右') + '翼下主架',
      kind: 'wing', x: wingX, z: side * 5.5, radius: 0.6604, track: 1.19,
      description: '翼下轮架有两根轮轴、四个车轮。可观察轮架倾转、支柱向内折收和轮舱门让位。' },
    { id: 'body-' + (side > 0 ? 'l' : 'r'), title: (side > 0 ? '左' : '右') + '机身主架',
      kind: 'body', x: wingX + 3.07, z: side * 1.92, radius: 0.6604, track: 1.19,
      description: '位于翼下主架后方。四只主轮绕各自轮轴转动，轮架与收放支柱分轴运动。' },
  ]),
];
export const flightPhases = [
  [0, '跑道滑跑'], [9, '抬前轮'], [12, '离地爬升'], [15, '起落架收起'],
  [23, '转入航迹'], [32, '稳定飞行'],
];
export const rigPhases = [[0, '放下姿态'], [1, '收起起落架'], [7, '收入轮舱'], [9, '放下起落架'], [15, '完全放下']];

export const flightSources = {
  footprint: 'https://www.boeing.com/content/dam/boeing/v2/airports/acaps/747-8_Rev_E.pdf#page=99',
  profile: 'https://www.boeing.com/content/dam/boeing/v2/airports/acaps/747-8_Rev_E.pdf#page=18',
  gearPhoto: 'https://commons.wikimedia.org/wiki/File:Boeing_747-8I_landing_gear.jpg',
  takeoff: 'https://www.youtube.com/watch?v=XqfGh4KyEIM',
};
