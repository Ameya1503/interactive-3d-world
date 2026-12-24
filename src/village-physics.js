// Adapted from the MIT-licensed Duomaomao single-player physics implementation.
// See ASSET_NOTICES.md and public/assets/models/duomaomao/LICENSE-duomaomao-assets.txt.

export const PLAYER_RADIUS = 0.27;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function localPoint(point, frame) {
  const dx = point.x - frame.x, dz = point.z - frame.z;
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
function toWorld(point, frame) {
  return {
    x: frame.x + point.x * Math.cos(frame.yaw) + point.z * Math.sin(frame.yaw),
    z: frame.z - point.x * Math.sin(frame.yaw) + point.z * Math.cos(frame.yaw)
  };
}
function overlaps(point, solid, radius) {
  if (solid.kind === 'circle') return distance(point, solid) < solid.radius + radius - 1e-6;
  const local = localPoint(point, solid);
  const dx = local.x - clamp(local.x, -solid.halfX, solid.halfX);
  const dz = local.z - clamp(local.z, -solid.halfZ, solid.halfZ);
  return dx * dx + dz * dz < radius * radius - 1e-7;
}
function onBridge(point, world, radius) {
  if (!world.bridge) return false;
  const local = localPoint(point, world.bridge);
  // The source collision lane was intentionally very narrow for its smaller animal
  // avatars. Cyril's wider dress silhouette made it feel like an invisible barrier
  // whenever she approached the deck slightly diagonally. Keep the water blocked,
  // but let her use the full visible bridge surface.
  return Math.abs(local.x) <= world.bridge.halfLength + .18
    && Math.abs(local.z) <= world.bridge.halfWidth - radius + .16;
}
function inWater(point, world, radius) {
  if (!world.pond) return false;
  const x = (point.x - world.pond.x) / (world.pond.radiusX + radius);
  const z = (point.z - world.pond.z) / (world.pond.radiusZ + radius);
  return x * x + z * z < 1 && !onBridge(point, world, radius);
}
function isWalkable(point, world, radius) {
  return Number.isFinite(point.x) && Number.isFinite(point.z)
    && Math.hypot(point.x, point.z) <= world.radius - radius + 1e-6
    && !inWater(point, world, radius)
    && !world.solids.some(solid => overlaps(point, solid, radius));
}
function pushOut(point, solid, radius) {
  if (!overlaps(point, solid, radius)) return point;
  if (solid.kind === 'circle') {
    const dx = point.x - solid.x, dz = point.z - solid.z, length = Math.hypot(dx, dz), r = solid.radius + radius + .0001;
    return length > 1e-8 ? { x: solid.x + dx / length * r, z: solid.z + dz / length * r } : { x: solid.x + r, z: solid.z };
  }
  const local = localPoint(point, solid);
  const nearX = clamp(local.x, -solid.halfX, solid.halfX), nearZ = clamp(local.z, -solid.halfZ, solid.halfZ);
  const dx = local.x - nearX, dz = local.z - nearZ, length = Math.hypot(dx, dz);
  if (length > 1e-8) return toWorld({ x: nearX + dx / length * (radius + .0001), z: nearZ + dz / length * (radius + .0001) }, solid);
  if (solid.halfX - Math.abs(local.x) < solid.halfZ - Math.abs(local.z)) local.x = (local.x < 0 ? -1 : 1) * (solid.halfX + radius + .0001);
  else local.z = (local.z < 0 ? -1 : 1) * (solid.halfZ + radius + .0001);
  return toWorld(local, solid);
}
function resolveStep(from, wanted, world, radius) {
  let point = wanted;
  for (let pass = 0; pass < 4; pass++) {
    for (const solid of world.solids) point = pushOut(point, solid, radius);
    const length = Math.hypot(point.x, point.z), limit = world.radius - radius;
    if (length > limit) point = { x: point.x / length * limit, z: point.z / length * limit };
  }
  return isWalkable(point, world, radius) ? point : from;
}

export function movePlayer(from, delta, world, radius = world?.playerRadius ?? PLAYER_RADIUS) {
  if (!world || ![delta.x, delta.z].every(Number.isFinite)) return { ...from };
  const length = Math.hypot(delta.x, delta.z), count = Math.max(1, Math.ceil(length / .07));
  let point = { ...from };
  for (let index = 0; index < count; index++) {
    const next = { x: point.x + delta.x / count, z: point.z + delta.z / count };
    let moved = resolveStep(point, next, world, radius);
    if (distance(moved, point) < 1e-8 && inWater(next, world, radius)) {
      const slideX = resolveStep(point, { x: next.x, z: point.z }, world, radius);
      const slideZ = resolveStep(point, { x: point.x, z: next.z }, world, radius);
      moved = distance(slideX, point) > distance(slideZ, point) ? slideX : slideZ;
    }
    point = moved;
  }
  return point;
}

export function groundHeight(point, world) {
  if (!world || !onBridge(point, world, 0)) return .075;
  const x = Math.abs(localPoint(point, world.bridge).x);
  return x > 2.57 ? .075 : .17 + .57 * Math.max(0, 1 - (x / 2.475) ** 2);
}
