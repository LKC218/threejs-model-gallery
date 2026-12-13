// 左右均按机上面向机头的方向标识。编号供画面引线和部件目录共用。
export const parts = [
  { id: 'body', title: '机身', position: '沿飞机中心线，从机鼻延伸至机尾。', purpose: '容纳驾驶舱、客舱和货舱，并连接机翼与尾翼。', feature: '前段抬高的机背，勾勒出 747 双层客舱的轮廓。' },
  ...['left', 'right'].map(side => ({
    id: 'wing-' + side, title: (side === 'left' ? '左' : '右') + '主翼',
    position: '从机身中段向' + (side === 'left' ? '左' : '右') + '侧伸展。',
    purpose: '前进时产生升力，后缘的襟翼可在起降阶段增加升力。',
    feature: '前缘明显后掠，翼尖向后延伸；下方可见两台发动机。'
  })),
  ...['左翼外侧', '左翼内侧', '右翼内侧', '右翼外侧'].map((location, i) => ({
    id: 'engine-' + (i + 1), title: (i + 1) + ' 号发动机',
    position: location + '，吊挂在主翼前下方。',
    purpose: '风扇和核心机共同加速气流，产生向前的推力。',
    feature: '从前方可见金属进气唇口和扇叶，从后方可辨认短舱的锯齿状边缘。'
  })),
  ...['left', 'right'].map(side => ({
    id: 'stab-' + side, title: (side === 'left' ? '左' : '右') + '水平尾翼',
    position: '位于机尾' + (side === 'left' ? '左' : '右') + '侧。',
    purpose: '帮助维持俯仰稳定，并配合后缘升降舵调节机头姿态。',
    feature: '轮廓类似缩小的后掠机翼，位于主翼后方。'
  })),
  { id: 'fin', title: '垂直尾翼', position: '立于机尾中心线上方。', purpose: '提供航向稳定性，后缘方向舵用于控制偏航。', feature: '高耸的后掠轮廓，两侧绘有旗帜。' }
].map((part, i) => ({ ...part, number: String(i + 1).padStart(2, '0') }));
