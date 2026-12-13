export const spec = {
  center: s => 1.8 * Math.sin(s * .085) + .0008 * s * s,
  height: 1.65, start: -9, end: 53, margin: 1.79,
};
// Lateral offset, distance down lane, eye height, heading to the right, elevation (degrees).
export const views = {
  entry: [-.36, -.75, 1.65, 8, 3],
  lane: [.5, 10.3, 1.65, -1, -4],
  water: [-.6, 1.4, .29, 11, -5],
  wires: [-1.15, 1, 1.65, 26, 45],
  shop: [1.48, 6, 1.6, -62, 3],
  window: [-1.35, 8.9, 1.6, 64, 9],
  bike: [-.1, 1.2, 1.15, 49, -12],
  car: [-.75, 22, 1.35, 7, -5],
  turn: [-1.3, 13.8, 1.65, 77, 0],
  back: [.7, 17, 1.65, 189, 1],
};
export function randomStream(seed) {
  return () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
}
