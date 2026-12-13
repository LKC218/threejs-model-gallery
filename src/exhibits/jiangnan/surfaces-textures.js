import * as THREE from 'three';
import { randomStream } from './specs.js';

const ease = x => x * x * (3 - 2 * x);
const clamp = x => Math.min(1, Math.max(0, x));
const byte = x => Math.min(255, Math.max(0, x + .5)) | 0;
const fract = x => x - Math.floor(x);

// Tileable value noise. Periods in U and V are independent for rain streaks and timber grain.
function octave(dst, n, random, nx, ny, weight) {
  const lattice = new Float32Array(nx * ny);
  for (let i = 0; i < lattice.length; i++) lattice[i] = (random() - .5) * 2 * weight;
  for (let y = 0, k = 0; y < n; y++) {
    const v = ny * y / n, b = Math.floor(v), t = ease(v - b);
    const row = b * nx, next = (b + 1) % ny * nx;
    for (let x = 0; x < n; x++, k++) {
      const u = nx * x / n, a = Math.floor(u), f = ease(u - a), c = (a + 1) % nx;
      const low = lattice[row + a] * (1 - f) + lattice[row + c] * f;
      const high = lattice[next + a] * (1 - f) + lattice[next + c] * f;
      dst[k] += low * (1 - t) + high * t;
    }
  }
  return dst;
}

function field(n, random, bands) {
  const data = new Float32Array(n * n);
  for (const [nx, ny, scale] of bands) octave(data, n, random, nx, ny, scale);
  return data;
}

function texture(bytes, n, color = false) {
  const result = new THREE.DataTexture(bytes, n, n);
  result.wrapS = result.wrapT = THREE.RepeatWrapping;
  result.minFilter = THREE.LinearMipMapLinearFilter;
  result.magFilter = THREE.LinearFilter;
  result.generateMipmaps = true;
  result.anisotropy = 4;
  if (color) result.colorSpace = THREE.SRGBColorSpace;
  result.needsUpdate = true;
  return result;
}

function normalMap(height, n, scale) {
  const bytes = new Uint8Array(n * n * 4);
  const mask = n - 1;
  for (let y = 0, k = 0; y < n; y++) {
    const row = n * y, above = n * ((y + 1) & mask), below = n * ((y - 1) & mask);
    for (let x = 0; x < n; x++, k++) {
      const dx = scale * (height[row + ((x - 1) & mask)] - height[row + ((x + 1) & mask)]);
      const dy = scale * (height[below + x] - height[above + x]);
      const norm = 127 / Math.sqrt(1 + dx * dx + dy * dy);
      bytes[k * 4] = byte(128 + dx * norm);
      bytes[k * 4 + 1] = byte(128 + dy * norm);
      bytes[k * 4 + 2] = byte(128 + norm);
      bytes[k * 4 + 3] = 255;
    }
  }
  return texture(bytes, n);
}

// All building maps span 3 × 3 metres. A common eroded relief drives colour, normal and gloss.
export function masonry() {
  const n = 512, random = randomStream(19960724);
  const coarse = field(n, random, [[5, 4, .62], [9, 12, .38], [20, 24, .25], [48, 50, .14]]);
  const runs = field(n, random, [[20, 4, .52], [54, 6, .36], [131, 9, .26], [249, 20, .14]]);
  const grit = field(n, random, [[42, 45, .46], [96, 91, .32], [200, 224, .27]]);
  const walls = {};
  for (const [kind, base] of Object.entries({
    plaster: [202, 195, 178], brick: [151, 87, 62], concrete: [139, 135, 125],
    wood: [111, 73, 49], tile: [72, 72, 69], moss: [110, 111, 99],
  })) {
    const albedo = new Uint8Array(n * n * 4);
    const properties = new Uint8Array(n * n * 4);
    const relief = new Float32Array(n * n);
    const blocks = Array.from({ length: 12 * 48 }, () => random() - .5);
    const masonryWall = kind === 'moss' || kind === 'brick';
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const noise = random() - .5, g = grit[i], c = coarse[i], streak = runs[i];
        const damage = clamp((c * .72 + g * .43 + noise * .18 - .37) * 8);
        const stain = clamp((streak + .44 * c + .18 * g - .18) * 1.65);
        let light = 12 * c + g * 25 + noise * 28;
        let height = noise * .09 + g * .16 + .09 * c;
        let joint = 0, green = 0, gloss = 0;
        if (masonryWall) {
          const rows = kind === 'moss' ? 25 : 44;
          const yy = y / n * rows + .085 * g + .035 * noise;
          const row = Math.floor(yy);
          const xx = x / n * 12 + (row & 1) * .5 + .036 * g + .017 * noise;
          const block = blocks[((row + rows) % rows) * 12 + ((Math.floor(xx) + 12) % 12)];
          const edge = Math.min((.5 - Math.abs(fract(xx) - .5)) * rows / 12, .5 - Math.abs(fract(yy) - .5));
          joint = clamp((.117 - edge) * 15);
          light += 47 * block - 10 * damage - 30 * stain - 15 * joint;
          height += block * .16 - joint * .55 - .08 * damage;
          green = clamp((c + .43 * g + .16 * noise + .28 * streak + joint * .18 - .08) * 2.5);
          green *= kind === 'moss' ? .9 : .08;
        } else if (kind === 'wood') {
          const u = x / n * 21 + .025 * c + .01 * g;
          const groove = clamp((.045 - Math.abs(fract(u + .5) - .5)) * 30);
          const ring = Math.sin(u * 29 + c * 4 + streak * 8);
          light += ring * 7 + streak * 31 + blocks[Math.floor(fract(u / 21) * 21)] * 33 - groove * 36;
          height = .1 * streak + ring * .036 - groove * .32 + .04 * noise;
          gloss = .14;
        } else if (kind === 'tile') {
          light = light * .62 + c * 16 + streak * 12;
          height *= .7;
          gloss = .23 + .09 * c;
        } else {
          const plaster = kind === 'plaster';
          light -= stain * (plaster ? 52 : 20) + damage * (plaster ? 44 : 18);
          height -= damage * (plaster ? .27 : .1);
          // Spalled lime wash reveals the courses beneath larger damaged areas.
          if (plaster && damage>.15) {
            const v = y/n*41 + .043*g, row = Math.floor(v);
            const u = x/n*12 + (row&1)*.5 + .025*noise;
            const edge = Math.min(fract(v),1-fract(v),3.4*Math.min(fract(u),1-fract(u)));
            const bare = ease(clamp((damage-.15)*1.4));
            const mortar = clamp((.105-edge)*17);
            const brick = blocks[((row+41)%41)*12+((Math.floor(u)+12)%12)];
            light += bare*(-31+brick*42+40*mortar);
            height -= bare*(.12+.43*mortar);
          }
          green = clamp((c - g * .3 + .25 * streak - .4) * 2) * .26;
          gloss = plaster ? .01 : .11;
        }
        relief[i] = height;
        const o = i * 4;
        for (let j = 0; j < 3; j++) {
          let value = base[j] + light;
          if (kind === 'brick') value += joint * (j === 0 ? -20 : j === 1 ? 30 : 48);
          value += green * (j === 0 ? -42 : j === 1 ? -26 : -54);
          albedo[o + j] = byte(value);
        }
        albedo[o + 3] = 255;
        properties[o] = byte(128 + height * 131);
        properties[o + 1] = byte(222 + noise * 23 + g * 25 - gloss * 255 - stain * 22 - green * 33);
        properties[o + 3] = 255;
      }
    }
    walls[kind] = new THREE.MeshStandardMaterial({
      name: 'Jiangnan / ' + kind, map: texture(albedo, n, true), roughnessMap: texture(properties, n),
      normalMap: normalMap(relief, n, 1.26), roughness: 1,
    });
  }
  return walls;
}

// Recursive midpoint displacement with tapering secondary fissures. Torus addressing keeps seams closed.
function fissures(n, random) {
  const cracks = new Float32Array(n * n);
  function fault(x0, y0, x1, y1, width, branch) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    if (len < .85) {
      for (let y = Math.floor(y0 - 2); y <= y0 + 2; y++) {
        for (let x = Math.floor(x0 - 2); x <= x0 + 2; x++) {
          const idx = (y & (n - 1)) * n + (x & (n - 1));
          cracks[idx] = Math.max(cracks[idx], clamp(width + .65 - Math.hypot(x - x0, y - y0)));
        }
      }
      return;
    }
    const shift = (random() - .5) * .49;
    const x = x0 + dx * .5 + dy * shift, y = y0 + dy * .5 - dx * shift;
    fault(x0, y0, x, y, width, branch);
    fault(x, y, x1, y1, width * .95, branch);
    if (branch && len > 13 && random() < .23) {
      const side = random() > .5 ? .35 : -.35;
      fault(x, y, x + dx * .28 + dy * side, y + dy * .28 - dx * side, width * .65, branch - 1);
    }
  }
  for (let k = 0; k < 28; k++) {
    const x = random() * n, y = random() * n;
    fault(x, y, x + (random() - .5) * n * .46, y + (random() - .5) * n * .63, .4 + random(), 2);
  }
  return cracks;
}

export function bitumen() {
  const n = 1024, random = randomStream(81695);
  const grain = field(n, random, [[36, 38, .14], [88, 84, .2], [210, 212, .35], [426, 417, .44]]);
  const basin = field(n, random, [[5, 4, .55], [10, 11, .39], [18, 20, .23], [37, 42, .15], [92, 86, .08], [192, 182, .047]]);
  const repairs = field(n, random, [[3, 5, .63], [8, 9, .37], [37, 52, .09], [230, 220, .05]]);
  const cracks = fissures(n, random);
  const grainBytes = new Uint8Array(n * n * 4), maskBytes = new Uint8Array(n * n * 4);
  for (let i = 0; i < grain.length; i++) {
    grain[i] += (random() - .5) * .67;
  }
  for (let i = 0; i < grain.length; i++) {
    const o = i * 4, wrap = grain.length - 1;
    const pebble = grain[i];
    grainBytes[o] = byte(128 + 80 * (grain[(i - 1) & wrap] - grain[(i + 1) & wrap]));
    grainBytes[o + 1] = byte(128 + 80 * (grain[(i - n) & wrap] - grain[(i + n) & wrap]));
    grainBytes[o + 2] = byte(108 + pebble * 124 + Math.max(0, pebble - .52) * 180);
    grainBytes[o + 3] = byte(147 - pebble * 84 + random() * 45);
    maskBytes[o] = byte(128 + basin[i] * 112);
    maskBytes[o + 1] = byte(128 + repairs[i] * 132);
    maskBytes[o + 2] = byte(cracks[i] * 255);
    maskBytes[o + 3] = byte(128 + grain[i] * 99);
  }
  return { aggregate: texture(grainBytes, n), wear: texture(maskBytes, n) };
}
