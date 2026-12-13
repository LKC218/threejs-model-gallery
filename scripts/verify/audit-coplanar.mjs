import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

function polyArea(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) * 0.5;
}

function ensureCCW(t) {
  const c = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
  return c >= 0 ? t : [t[0], t[2], t[1]];
}

function clipPoly(subject, clip) {
  let output = subject;
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const input = output;
    output = [];
    if (!input.length) break;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const inside = (p) => ex * (p[1] - a[1]) - ey * (p[0] - a[0]) >= -1e-9;
    const intersect = (p1, p2) => {
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const denom = dx * ey - dy * ex;
      if (Math.abs(denom) < 1e-12) return p1;
      const t = ((a[0] - p1[0]) * ey - (a[1] - p1[1]) * ex) / denom;
      return [p1[0] + t * dx, p1[1] + t * dy];
    };
    let s = input[input.length - 1];
    for (const e of input) {
      const eIn = inside(e);
      const sIn = inside(s);
      if (eIn) {
        if (!sIn) output.push(intersect(s, e));
        output.push(e);
      } else if (sIn) {
        output.push(intersect(s, e));
      }
      s = e;
    }
  }
  return output;
}

function overlapArea2D(t1, t2) {
  const p = clipPoly(ensureCCW(t1), ensureCCW(t2));
  return p.length < 3 ? 0 : polyArea(p);
}

function runClipperSelfTests() {
  const u1 = overlapArea2D([[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]]);
  const u2 = overlapArea2D([[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [0, 1]]);
  const u3 = overlapArea2D([[0, 0], [2, 0], [0, 2]], [[0, 0], [1, 0], [0, 1]]);
  const u4 = overlapArea2D([[0, 0], [1, 0], [0, 1]], [[2, 2], [3, 2], [2, 3]]);
  if (Math.abs(u1) > 1e-9 || Math.abs(u2 - 0.5) > 1e-9 || Math.abs(u3 - 0.5) > 1e-9 || Math.abs(u4) > 1e-9) {
    throw new Error(`2D clipper self-test failed: ${JSON.stringify({ u1, u2, u3, u4 })}`);
  }
}

function parseArgs(argv) {
  let htmlPath = null;
  let shotsDir = null;
  let jsonOnly = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--shots') shotsDir = argv[++i];
    else if (arg === '--json') jsonOnly = true;
    else if (!htmlPath) htmlPath = arg;
  }
  if (!htmlPath) {
    console.error('Usage: node scripts/verify/audit-coplanar.mjs <htmlPath> [--shots <dir>] [--json]');
    process.exit(1);
  }
  return { htmlPath: path.resolve(htmlPath), shotsDir: shotsDir ? path.resolve(shotsDir) : null, jsonOnly };
}

function analyzeGlbCoplanar(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8').trim());
  const binStart = 20 + jsonLen + 8;

  const parentOf = new Map();
  gltf.nodes.forEach((n, idx) => {
    if (n.children) n.children.forEach((c) => parentOf.set(c, idx));
  });
  const nodePath = (idx) => {
    const parts = [];
    for (let cur = idx; cur !== undefined; cur = parentOf.get(cur)) parts.unshift(gltf.nodes[cur].name);
    return parts.join('/');
  };

  const tris = [];
  const meshStats = [];
  let degCount = 0;

  gltf.nodes.forEach((node, nIdx) => {
    if (node.mesh === undefined) return;
    const mesh = gltf.meshes[node.mesh];
    const prim = mesh.primitives[0];
    const acc = gltf.accessors[prim.attributes.POSITION];
    const bv = gltf.bufferViews[acc.bufferView];
    const matName = gltf.materials[prim.material]?.name || 'unknown';
    const f32 = new Float32Array(buf.buffer, buf.byteOffset + binStart + bv.byteOffset, acc.count * 3);
    const fullPath = nodePath(nIdx);
    const group = fullPath.split('/').find((s) => /^0[1-6]_/.test(s)) || 'none';
    const meshId = meshStats.length;
    const triStart = tris.length;

    for (let i = 0; i < acc.count; i += 3) {
      const ax = f32[i * 3], ay = f32[i * 3 + 1], az = f32[i * 3 + 2];
      const bx = f32[(i + 1) * 3], by = f32[(i + 1) * 3 + 1], bz = f32[(i + 1) * 3 + 2];
      const cx = f32[(i + 2) * 3], cy = f32[(i + 2) * 3 + 1], cz = f32[(i + 2) * 3 + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-8) {
        degCount++;
        continue;
      }
      const unx = nx / len, uny = ny / len, unz = nz / len;
      let sign = 1;
      if (Math.abs(unx) > 1e-3) sign = unx > 0 ? 1 : -1;
      else if (Math.abs(uny) > 1e-3) sign = uny > 0 ? 1 : -1;
      else sign = unz >= 0 ? 1 : -1;
      const cnx = unx * sign, cny = uny * sign, cnz = unz * sign;
      const cd = cnx * ax + cny * ay + cnz * az;
      const isGroundUnderside = uny < -0.99 && Math.max(ay, by, cy) < 0.02;
      tris.push({
        meshId, ax, ay, az, bx, by, bz, cx, cy, cz,
        nx: unx, ny: uny, nz: unz, cnx, cny, cnz, cd, isGroundUnderside,
        minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
        minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy),
        minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
      });
    }
    meshStats.push({ meshId, name: mesh.name, path: fullPath, group, matName, triCount: tris.length - triStart });
  });

  const buckets = new Map();
  const N_SCALE = 25;
  const D_STEP = 0.015;
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i];
    const key = `${Math.round(t.cnx * N_SCALE)},${Math.round(t.cny * N_SCALE)},${Math.round(t.cnz * N_SCALE)},${Math.floor(t.cd / D_STEP)}`;
    let arr = buckets.get(key);
    if (!arr) { arr = []; buckets.set(key, arr); }
    arr.push(i);
  }

  const visPairs = new Map();
  const groundPairs = new Map();
  const oppPairs = new Map();
  const visTris = new Set();
  let visTotalArea = 0, visHardArea = 0, groundTotalArea = 0, oppTotalArea = 0;

  const MAX_GAP = 0.008;
  const EXACT_GAP = 0.0015;
  const MIN_DOT = 0.9985;

  const record = (map, a, b, ov, avgD) => {
    const m1 = Math.min(a.meshId, b.meshId);
    const m2 = Math.max(a.meshId, b.meshId);
    const pk = `${m1}|${m2}`;
    let r = map.get(pk);
    if (!r) {
      r = {
        m1, m2, intra: m1 === m2,
        area: 0, exactArea: 0, count: 0, exactCount: 0,
        minGap: Infinity, maxGap: 0,
        normal: [a.nx, a.ny, a.nz],
        pos: [(a.ax + a.bx + a.cx) / 3, (a.ay + a.by + a.cy) / 3, (a.az + a.bz + a.cz) / 3],
      };
      map.set(pk, r);
    }
    r.area += ov;
    r.count++;
    if (avgD <= EXACT_GAP) { r.exactArea += ov; r.exactCount++; }
    if (avgD < r.minGap) r.minGap = avgD;
    if (avgD > r.maxGap) r.maxGap = avgD;
  };

  const checkPair = (i, j) => {
    const a = tris[i], b = tris[j];
    if (a.maxX < b.minX - MAX_GAP || b.maxX < a.minX - MAX_GAP) return;
    if (a.maxY < b.minY - MAX_GAP || b.maxY < a.minY - MAX_GAP) return;
    if (a.maxZ < b.minZ - MAX_GAP || b.maxZ < a.minZ - MAX_GAP) return;

    const dot = a.nx * b.nx + a.ny * b.ny + a.nz * b.nz;
    if (Math.abs(dot) < MIN_DOT) return;

    const da = a.nx * a.ax + a.ny * a.ay + a.nz * a.az;
    const d1 = Math.abs(a.nx * b.ax + a.ny * b.ay + a.nz * b.az - da);
    const d2 = Math.abs(a.nx * b.bx + a.ny * b.by + a.nz * b.bz - da);
    const d3 = Math.abs(a.nx * b.cx + a.ny * b.cy + a.nz * b.cz - da);
    if (Math.max(d1, d2, d3) > MAX_GAP) return;
    const avgD = (d1 + d2 + d3) / 3;

    let ux, uy, uz;
    if (Math.abs(a.nx) < 0.9) { ux = 0; uy = -a.nz; uz = a.ny; }
    else { ux = -a.nz; uy = 0; uz = a.nx; }
    const ul = Math.hypot(ux, uy, uz);
    ux /= ul; uy /= ul; uz /= ul;
    const vx = a.ny * uz - a.nz * uy;
    const vy = a.nz * ux - a.nx * uz;
    const vz = a.nx * uy - a.ny * ux;
    const p2 = (x, y, z) => [x * ux + y * uy + z * uz, x * vx + y * vy + z * vz];
    const ov = overlapArea2D(
      [p2(a.ax, a.ay, a.az), p2(a.bx, a.by, a.bz), p2(a.cx, a.cy, a.cz)],
      [p2(b.ax, b.ay, b.az), p2(b.bx, b.by, b.bz), p2(b.cx, b.cy, b.cz)],
    );
    if (ov < 1e-5) return;

    if (dot > 0) {
      if (a.isGroundUnderside && b.isGroundUnderside) {
        groundTotalArea += ov;
        record(groundPairs, a, b, ov, avgD);
      } else {
        visTotalArea += ov;
        if (avgD <= EXACT_GAP) visHardArea += ov;
        visTris.add(i);
        visTris.add(j);
        record(visPairs, a, b, ov, avgD);
      }
    } else {
      oppTotalArea += ov;
      record(oppPairs, a, b, ov, avgD);
    }
  };

  const parsed = [...buckets.keys()].map((k) => {
    const [kx, ky, kz, kd] = k.split(',').map(Number);
    return { k, kx, ky, kz, kd, arr: buckets.get(k) };
  });
  for (const b of parsed) {
    const arr = b.arr;
    for (let p = 0; p < arr.length; p++) {
      for (let q = p + 1; q < arr.length; q++) checkPair(arr[p], arr[q]);
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (let dd = -1; dd <= 1; dd++) {
            if (!dx && !dy && !dz && !dd) continue;
            const nk = `${b.kx + dx},${b.ky + dy},${b.kz + dz},${b.kd + dd}`;
            if (nk <= b.k) continue;
            const a2 = buckets.get(nk);
            if (!a2) continue;
            for (let p = 0; p < arr.length; p++) {
              for (let q = 0; q < a2.length; q++) checkPair(arr[p], a2[q]);
            }
          }
        }
      }
    }
  }

  const fmtList = (map, limit, sortByHard = false) =>
    [...map.values()]
      .sort((a, b) => (sortByHard ? b.exactArea - a.exactArea || b.area - a.area : b.area - a.area))
      .slice(0, limit)
      .map((r) => ({
        meshA: meshStats[r.m1].name,
        groupA: meshStats[r.m1].group,
        meshB: r.intra ? '(SELF)' : meshStats[r.m2].name,
        groupB: r.intra ? meshStats[r.m1].group : meshStats[r.m2].group,
        areaM2: Number(r.area.toFixed(4)),
        hardAreaM2: Number(r.exactArea.toFixed(4)),
        triPairs: r.count,
        minGapMm: Number((r.minGap * 1000).toFixed(2)),
        maxGapMm: Number((r.maxGap * 1000).toFixed(2)),
        normal: r.normal.map((v) => Number(v.toFixed(2))),
        pos: r.pos.map((v) => Number(v.toFixed(2))),
      }));

  return {
    totalMeshes: meshStats.length,
    totalTris: tris.length,
    degenerateTris: degCount,
    visibleSameNormalOverlaps: {
      totalPairs: visPairs.size,
      trianglesInvolved: visTris.size,
      hardAreaM2: Number(visHardArea.toFixed(4)),
      totalAreaM2: Number(visTotalArea.toFixed(4)),
      top30: fmtList(visPairs, 30, true),
      topByTotal: fmtList(visPairs, 25, false),
    },
    groundUndersideOverlaps: {
      totalPairs: groundPairs.size,
      totalAreaM2: Number(groundTotalArea.toFixed(4)),
      top15: fmtList(groundPairs, 15, false),
    },
    oppositeNormalInternalContacts: {
      totalPairs: oppPairs.size,
      totalAreaM2: Number(oppTotalArea.toFixed(4)),
    },
  };
}

async function main() {
  runClipperSelfTests();
  const { htmlPath, shotsDir, jsonOnly } = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`HTML file not found: ${htmlPath}`);
  }

  let browser;
  for (const ch of ['chrome', 'msedge']) {
    try {
      browser = await chromium.launch({
        channel: ch,
        headless: true,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      });
      break;
    } catch {}
  }
  if (!browser) throw new Error('Could not launch chrome or msedge');

  const pageErrors = [];
  const consoleErrors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  const fileUrl = `${pathToFileURL(htmlPath).href}?capture=1`;
  const t0 = Date.now();
  await page.goto(fileUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('duskhead')?.dataset?.ready === 'true', { timeout: 90000 });
  const readyMs = Date.now() - t0;

  const runtime = await page.evaluate(async () => {
    const dbg = window.__DUSKHEAD_DEBUG__;
    const texAudit = dbg.getTextureAudit();
    const parts = {};
    for (const p of ['ensemble', 'tavern', 'gatehouse', 'watchtower']) {
      dbg.setPart(p, true);
      parts[p] = {
        audit: dbg.getAudit(),
        glb: dbg.testExportGLB(),
      };
    }
    dbg.setPart('ensemble', true);
    dbg.setExplode(1.0);
    const explodedAudit = dbg.getAudit();
    dbg.setExplode(0);

    let capturedBlob = null;
    const origCreate = URL.createObjectURL;
    const origAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => { capturedBlob = blob; return 'blob:audit'; };
    HTMLAnchorElement.prototype.click = () => {};
    try {
      document.getElementById('export-glb').click();
    } finally {
      URL.createObjectURL = origCreate;
      HTMLAnchorElement.prototype.click = origAnchorClick;
    }
    if (!capturedBlob) throw new Error('GLB export click produced no blob');
    const buf = await capturedBlob.arrayBuffer();
    const u8 = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < u8.length; i += 0x8000) {
      bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    }
    return {
      texAudit: { count: texAudit.textures.length, allPass: texAudit.allPass },
      parts,
      explodedAllPass: explodedAudit.allPass,
      glbBase64: btoa(bin),
    };
  });

  if (shotsDir) {
    fs.mkdirSync(shotsDir, { recursive: true });
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setPart('ensemble', true);
      window.__DUSKHEAD_DEBUG__.setExplode(0);
      window.__DUSKHEAD_DEBUG__.setChannel('beauty');
    });
    for (const v of ['hero', 'tavern', 'bridge', 'roof', 'tower', 'rear']) {
      await page.evaluate((viewName) => {
        window.__DUSKHEAD_DEBUG__.setView(viewName);
      }, v);
      await page.waitForTimeout(80);
      await page.screenshot({ path: path.join(shotsDir, `${v}.png`) });
    }
    await page.evaluate(() => {
      window.__DUSKHEAD_DEBUG__.setView('hero');
      window.__DUSKHEAD_DEBUG__.setChannel('clay');
    });
    await page.waitForTimeout(80);
    await page.screenshot({ path: path.join(shotsDir, 'clay.png') });
  }

  await browser.close();

  const glbBuf = Buffer.from(runtime.glbBase64, 'base64');
  const coplanar = analyzeGlbCoplanar(glbBuf);

  const builtInPass =
    runtime.texAudit.allPass &&
    runtime.explodedAllPass &&
    Object.values(runtime.parts).every((p) => p.audit.allPass && p.glb.pass);

  const report = {
    file: htmlPath,
    readyMs,
    pageErrors,
    consoleErrors,
    builtInPass,
    texAudit: runtime.texAudit,
    partsSummary: Object.fromEntries(
      Object.entries(runtime.parts).map(([k, v]) => [
        k,
        {
          allPass: v.audit.allPass,
          visibleTris: v.audit.visibleTris,
          groundOffset: v.audit.groundOffset,
          archClearance: v.audit.archAudit.measuredClearance,
          nanVertices: v.audit.nanVertices,
          negativeScaleMeshes: v.audit.negativeScaleMeshes,
          glbPass: v.glb.pass,
          glbBytes: v.glb.byteLength,
        },
      ]),
    ),
    coplanar,
  };

  if (jsonOnly) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`Audit File: ${report.file}`);
  console.log(`Ready: ${report.readyMs}ms | BuiltInPass: ${report.builtInPass} | PageErrors: ${pageErrors.length} | ConsoleErrors: ${consoleErrors.length}`);
  console.log(`Meshes: ${coplanar.totalMeshes} | Tris: ${coplanar.totalTris} | Degenerate: ${coplanar.degenerateTris}`);
  console.log(
    `Visible Coplanar: ${coplanar.visibleSameNormalOverlaps.totalPairs} pairs | ${coplanar.visibleSameNormalOverlaps.trianglesInvolved} tris | Hard(<=1.5mm): ${coplanar.visibleSameNormalOverlaps.hardAreaM2.toFixed(4)} m2 | Total(<=8mm): ${coplanar.visibleSameNormalOverlaps.totalAreaM2.toFixed(4)} m2`,
  );
  console.log(
    `Ground y=0 Overlaps: ${coplanar.groundUndersideOverlaps.totalPairs} pairs | ${coplanar.groundUndersideOverlaps.totalAreaM2.toFixed(4)} m2`,
  );
  console.log(
    `Opposite Contacts (ref): ${coplanar.oppositeNormalInternalContacts.totalPairs} pairs | ${coplanar.oppositeNormalInternalContacts.totalAreaM2.toFixed(4)} m2`,
  );
  console.log('\n--- Top Visible Coplanar Pairs (by hard) ---');
  for (const r of coplanar.visibleSameNormalOverlaps.top30) {
    console.log(
      `  hard=${r.hardAreaM2.toFixed(4)}m2 tot=${r.areaM2.toFixed(4)}m2 (${r.triPairs}p, ${r.minGapMm}-${r.maxGapMm}mm) @[${r.pos.join(',')}] n=[${r.normal.join(',')}] : ${r.meshA}[${r.groupA}] <-> ${r.meshB}[${r.groupB}]`,
    );
  }
  console.log('\n--- Top Visible Near/Total Coplanar Pairs (by tot) ---');
  for (const r of coplanar.visibleSameNormalOverlaps.topByTotal) {
    console.log(
      `  tot=${r.areaM2.toFixed(4)}m2 hard=${r.hardAreaM2.toFixed(4)}m2 (${r.triPairs}p, ${r.minGapMm}-${r.maxGapMm}mm) @[${r.pos.join(',')}] n=[${r.normal.join(',')}] : ${r.meshA}[${r.groupA}] <-> ${r.meshB}[${r.groupB}]`,
    );
  }
  console.log('\n--- Top Ground y=0 Overlaps ---');
  for (const r of coplanar.groundUndersideOverlaps.top15) {
    console.log(`  tot=${r.areaM2.toFixed(4)}m2 (${r.triPairs}p) @[${r.pos.join(',')}] : ${r.meshA} <-> ${r.meshB}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
