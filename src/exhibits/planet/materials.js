import * as T from 'three';

function hash(x, y, seed) {
  let n = Math.imul(x + 37 * seed, 374761393) + Math.imul(y + seed, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// 周期格点让纸纤维和木纹能跨过纹理边界连续平铺。
function noise(u, v, nx, ny, seed) {
  const x = u * nx, y = v * ny;
  const ix = Math.floor(x), iy = Math.floor(y);
  const at = (a, b) => hash(((ix + a) % nx + nx) % nx, ((iy + b) % ny + ny) % ny, seed);
  const fade = t => t * t * (3 - 2 * t);
  return T.MathUtils.lerp(T.MathUtils.lerp(at(0, 0), at(1, 0), fade(x - ix)),
    T.MathUtils.lerp(at(0, 1), at(1, 1), fade(x - ix)), fade(y - iy));
}

function grainTexture(kind) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const fine = hash(x, y, 5), broad = noise(u, v, 5, 5, 8);
      let shade;
      if (kind === '木') {
        const warped = v + 0.07 * noise(u, v, 3, 4, 2);
        const line = noise(u, warped, 3, 75, 23);
        shade = 226 + 13 * line + 8 * noise(u, warped, 2, 22, 1) + 5 * fine;
      } else if (kind === '软木') {
        const fleck = noise(u, v, 80, 75, 12);
        shade = 183 + 52 * fine + 20 * broad + 20 * fleck - (fleck < 0.27 ? 24 : 0);
      } else if (kind === '纸浆') {
        const pulp=noise(u,v,26,32,21), fiber=noise(u+0.032*broad,v,41,86,4);
        const base = 196 + 20*broad + 19*pulp + 21*fine + 16*fiber - 52*Math.max(0,0.57-fiber);
        shade = 240 + 0.42*(base-240);
      } else {
        shade = 224 + 17 * fine + 10 * broad + 5 * noise(u, v, 49, 57, 5);
      }
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = T.MathUtils.clamp(Math.round(shade), 0, 255);
      data[i + 3] = 255;
    }
  }
  const texture = new T.DataTexture(data, size, size, T.RGBAFormat);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function createMaterials() {
  const paper = grainTexture('纸'), wood = grainTexture('木'), cork = grainTexture('软木');
  const pulp = grainTexture('纸浆');
  pulp.repeat.set(2/3,2/3);
  const matte = (name, color, map = paper, roughness = 0.91, metalness = 0) =>
    new T.MeshStandardMaterial({name, color, map, roughness, metalness});
  const ribbon=matte('米白纸带','#fffefb');
  ribbon.vertexColors=true;
  ribbon.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight=mix(1.65*diffuseColor.rgb,outgoingLight,0.23);\n#include <opaque_fragment>');
  };
  return {
    wood: matte('蜜色榉木', '#ddb68d', wood),
    lightWood: matte('浅木切面', '#edc79c', wood),
    cabinet: matte('樱桃木柜体', '#b78771', wood),
    drawer: matte('蜂蜜色屉面', '#dfb888', wood),
    lowerDrawer: matte('暖木色下屉面', '#cea177', wood),
    inside: matte('抽屉内木', '#bb895b', wood),
    cork: matte('软木板', '#c99681', cork),
    handle: matte('木拉手', '#976346', wood),
    notes: ['#f4dc91','#c2caa1','#fff3e2','#efce86'].map((c,i)=>matte('便签'+(i+1),c)),
    pin: matte('砖红图钉', '#c54b38', null, 0.57),
    ivory: ribbon,
    safe: matte('蓝灰烤漆', '#788aa9'), door: matte('门板蓝漆', '#8190ac'),
    gap: matte('门框暗边', '#465266'), metal: matte('灰锡旋钮', '#bcb7bc', paper, 0.45, 0.18),
    plate: matte('宽盘面暖灰金属', '#8b96a6', paper, 0.54, 0.23),
    dial: matte('旋钮石墨灰斜肩', '#999da9', paper, 0.60, 0.14),
    dialFace: matte('细磨纹浅灰端面', '#c3cbd7', wood, 0.54, 0.17),
    rose: matte('粉色球心', '#e99cae', pulp), belt: matte('莓红纸层', '#d48099', pulp),
    south: matte('深玫瑰纸层', '#c47a93', pulp), blush: matte('浅樱色纸层', '#f6bfc2', pulp),
    spot: matte('椭圆粉斑', '#eca6b3', pulp), peach: matte('蜜桃色纸层', '#f8bcaf', pulp)
  };
}

