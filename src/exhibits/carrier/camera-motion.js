import { CubicInterpolant,MathUtils,ZeroSlopeEnding } from 'three';

// 秒、绕车偏角、水平距离、镜头高度、注视点的纵向位置和高度。正偏角朝向车尾。
const frames=[
  [0, -55,15.8,1.84,1.25,1.93],
  [4, -44,17.6,1.95,1.80,2.02],
  [8, -24,18.5,2.60,2.60,2.08],
  [11,-10,18.1,2.86,2.85,1.98],
  [15,  3,18.4,2.92,3.38,1.97],
  [19, 24,19.1,3.88,4.30,2.05],
  [22, 39,18.6,4.85,5.40,2.15],
  [26, 51,16.5,5.62,7.30,2.28],
  [32, 59,15.0,5.85,8.45,2.18],
  [37, 57,15.7,5.72,9.30,2.19],
  [41, 53,16.7,5.95,8.70,2.18],
  [45, 49,17.6,6.15,7.50,2.18],
];
// 末端的镜像控制点使收镜速度自然降至零。
const keys=[...frames,[49,...frames.at(-2).slice(1)]];
const track=new CubicInterpolant(keys.map(k=>k[0]),keys.flatMap(k=>k.slice(1)),5);
track.settings={endingStart:ZeroSlopeEnding};
export function sampleTourCamera(pose){
  const [degrees,radius,height,lead,focusHeight]=track.evaluate(pose.t);
  const yaw=MathUtils.degToRad(degrees),focusX=pose.x+lead,focusZ=-.35;
  return {eye:[focusX+radius*Math.sin(yaw),height,focusZ+radius*Math.cos(yaw)],
    target:[focusX,focusHeight,focusZ]};
}
