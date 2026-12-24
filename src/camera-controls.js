export const DEFAULT_CAMERA_DISTANCE = 13.8;

// Input state is independent of rendering, so overlays cannot leave a drag or
// wheel gesture running behind them. A close restores the view from before it.
export function createCameraControls(now = () => performance.now(), options = {}) {
  const defaultDistance = options.defaultDistance ?? DEFAULT_CAMERA_DISTANCE;
  const minDistance = options.minDistance ?? 11.8;
  const maxDistance = options.maxDistance ?? 18;
  const state = { yaw: 0, targetYaw: 0, distance: defaultDistance };
  const overlays = new Set();
  let pointer = null, savedView = null, wheelBlockedUntil = 0;
  function cancelPointer() { pointer = null; }
  return {
    state,
    get blocked() { return overlays.size > 0; },
    get pointerId() { return pointer?.id ?? null; },
    suspend(id) {
      if (!overlays.size) {
        savedView = { yaw: state.yaw, distance: state.distance };
        state.targetYaw = state.yaw;
      }
      overlays.add(id);
      cancelPointer();
    },
    resume(id) {
      if (!overlays.delete(id)) return;
      if (!overlays.size && savedView) {
        Object.assign(state, savedView, { targetYaw: savedView.yaw });
        savedView = null;
      }
      // Trackpads can send inertial scroll events after the overlay disappears.
      wheelBlockedUntil = now() + 900;
      cancelPointer();
    },
    beginPointer(event) {
      if (pointer && event.pointerType === 'touch') pointer.moved = Math.max(8, pointer.moved);
      // A second finger may rotate while the first holds the joystick. Never
      // let another canvas pointer steal a drag already in progress.
      if (overlays.size || pointer || event.button !== 0 || (event.isPrimary === false && event.pointerType !== 'touch')) return false;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, moved: 0 };
      return true;
    },
    movePointer(event) {
      if (!pointer || pointer.id !== event.pointerId || overlays.size) return false;
      if (event.pointerType === 'mouse' && event.buttons === 0) { cancelPointer(); return false; }
      pointer.moved = Math.max(pointer.moved, Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y));
      if (pointer.moved > 7) state.targetYaw -= (event.clientX - pointer.lastX) * .007;
      pointer.lastX = event.clientX;
      return true;
    },
    endPointer(event) {
      if (!pointer || pointer.id !== event.pointerId) return false;
      const click = !overlays.size && pointer.moved <= 7
        && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) <= 7;
      cancelPointer();
      return click;
    },
    cancelPointer,
    nudgeZoom(direction) {
      if (overlays.size) return;
      state.distance = Math.max(minDistance, Math.min(maxDistance, state.distance + direction * .8));
    },
    zoom(event, worldActive) {
      if (!worldActive || overlays.size || now() < wheelBlockedUntil || event.ctrlKey) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 600 : 1;
      const delta = Math.max(-100, Math.min(100, event.deltaY * unit));
      state.distance = Math.max(minDistance, Math.min(maxDistance, state.distance + delta * .005));
    },
    reset() {
      if (overlays.size) return;
      state.targetYaw = state.yaw + Math.atan2(Math.sin(-state.yaw), Math.cos(-state.yaw));
      state.distance = defaultDistance;
      wheelBlockedUntil = now() + 900;
      cancelPointer();
    },
    step(dt) {
      if (!overlays.size) state.yaw += (state.targetYaw - state.yaw) * (1 - Math.exp(-8 * dt));
    },
  };
}
