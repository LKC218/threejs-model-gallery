import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { buildWasherAssembly } from '../../src/exhibits/washer/model.js';
import { ENVELOPE_MM, MM, threeToBlender } from '../../src/exhibits/washer/specs.js';

test('小鹏 MONA M03 洗涤壶与泵总成：导出节点树、面数预算、无NaN/负缩放及Blender对接精度', () => {
  const asm = buildWasherAssembly();
  assert.equal(asm.root.name, 'WasherAssembly_Root');

  const childNames = asm.root.children.map(c => c.name);
  assert.deepEqual(childNames, [
    'WasherTank_Body',
    'WasherPump_Motor',
    'WasherHose_TankSection',
    'WasherHose_EngineBaySection',
  ]);

  // 默认壶身必做段审计
  const auditTank = asm.audit();
  assert.equal(auditTank.nanVertices, 0, '不应存在 NaN/Infinity 顶点');
  assert.equal(auditTank.negativeScaleMeshes, 0, '不应存在负缩放网格');
  assert.equal(auditTank.safetyPass, true, '壶体 +X 与 -Y 应严格在 BVH 安全边界内');
  assert.equal(auditTank.trisInBudget, true, `必做段三角面 ${auditTank.visibleTris} 应在 8000~18000 内`);
  assert.equal(auditTank.allPass, true);

  // 启用前舱延伸段审计
  asm.setEngineBayVisible(true);
  const auditFull = asm.audit();
  assert.equal(auditFull.trisInBudget, true, `全管段三角面 ${auditFull.visibleTris} 应在 8000~18000 内`);
  assert.equal(auditFull.allPass, true);

  // 校验顶部加液管圆柱承接口对齐 Blender 世界坐标 (-0.710, -1.944, 0.470)
  const fillerBlender = threeToBlender(
    ENVELOPE_MM.filler.x * MM,
    ENVELOPE_MM.filler.yTop * MM,
    ENVELOPE_MM.filler.z * MM,
  );
  assert.ok(Math.abs(fillerBlender.x - (-0.710)) < 1e-4);
  assert.ok(Math.abs(fillerBlender.y - (-1.944)) < 1e-4);
  assert.ok(Math.abs(fillerBlender.z - 0.470) < 1e-4);
});

test('洗涤泵底面贴合底托板且与护框外侧护翼保持正净距，前侧带孔卡扣耳无悬浮', () => {
  const asm = buildWasherAssembly();
  asm.root.updateWorldMatrix(true, true);

  const boxOf = (name) => {
    const obj = asm.root.getObjectByName(name);
    assert.ok(obj, `未找到节点 ${name}`);
    return new T.Box3().setFromObject(obj, true);
  };

  const pumpBarrel = boxOf('Pump_MotorBarrel');
  const bottomTray = boxOf('PumpCage_BottomTray');
  const leftWing = boxOf('PumpCage_OutboardLeftWing');
  const rightWing = boxOf('PumpCage_OutboardRightWing');
  const frontBridge = boxOf('FrontEar_RootBridge');
  const tankShell = boxOf('TankShell_Main');

  // 泵底面落在 y = -102mm，精确贴合底托板顶面（允许 0.2mm 倒角公差）
  assert.ok(Math.abs(pumpBarrel.min.y - bottomTray.max.y) <= 0.3 * MM);

  // 泵体最外缘 (-X) 与护框左右护翼内壁 (+X) 保持正净距，无穿插
  const gapLeftMm = (pumpBarrel.min.x - leftWing.max.x) / MM;
  const gapRightMm = (pumpBarrel.min.x - rightWing.max.x) / MM;
  assert.ok(gapLeftMm > 1.5, `泵体与左护翼净距应 >1.5mm，实测 ${gapLeftMm.toFixed(2)}mm`);
  assert.ok(gapRightMm > 1.5, `泵体与右护翼净距应 >1.5mm，实测 ${gapRightMm.toFixed(2)}mm`);

  // 前侧卡扣耳根部承托壁实体嵌入主壳体前壁（无悬浮）
  assert.ok(frontBridge.intersectsBox(tankShell), '前侧卡扣耳应与主壳体实体衔接无悬浮');
});
