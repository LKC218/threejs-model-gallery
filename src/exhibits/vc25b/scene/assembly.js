import { Color, Vector3 } from 'three';

// 锚点、位移都是展陈坐标；始终从合拢基准求值，往返拖动不会累积误差。
export function createAssembly() {
  const parts = new Map();
  const meshParts = new Map();
  const highlighted = new Map();
  const finishes = new Map();
  const accentColor = new Color('#d47336');
  let selected = null;

  function register(id, node, anchor, offset) {
    parts.set(id, {
      node,
      origin: node.position.clone(),
      anchor: new Vector3(...anchor),
      offset: new Vector3(...offset),
    });
    node.traverse(child => {
      if (child.isMesh) meshParts.set(child, id);
    });
  }
  function setAmount(amount) {
    const t = Math.min(1, Math.max(0, amount / 100));
    for (const { node, origin, offset } of parts.values()) {
      node.position.copy(origin).addScaledVector(offset, t);
    }
  }
  function select(id) {
    if (selected === id) return;
    for (const [mesh, original] of finishes) mesh.material = original;
    finishes.clear();
    selected = id;
    if (!id) return;
    parts.get(id).node.traverse(mesh => {
      if (!mesh.isMesh) return;
      const original = mesh.material;
      if (!highlighted.has(original)) {
        const accent = original.clone();
        accent.color.lerp(accentColor, 0.65);
        accent.emissive.set('#a24016');
        accent.emissiveIntensity = 0.26;
        highlighted.set(original, accent);
      }
      finishes.set(mesh, original);
      mesh.material = highlighted.get(original);
    });
  }
  function worldAnchor(id, target) {
    const { node, anchor } = parts.get(id);
    return node.localToWorld(target.copy(anchor));
  }
  return {
    register, setAmount, select, worldAnchor, parts, meshParts,
    dispose() {
      select(null);
      for (const mat of highlighted.values()) mat.dispose();
    },
  };
}
