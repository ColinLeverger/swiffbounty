// Generic: tap picking in screen space. Returns the index of the 3D point
// nearest to the tap (CSS pixels), or -1 when none is within `radius`.
// points: array of THREE.Vector3 (world), the first `n` are live; `tmp` is a scratch Vector3.
export function pick(camera, points, n, cx, cy, radius, tmp) {
  let best = -1, bd = radius;
  for (let i = 0; i < n; i++) {
    const s = toScreen(camera, points[i], tmp);
    if (!s) continue;
    const d = Math.hypot(s.x - cx, s.y - cy);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// screen position (CSS pixels) of a world point, null when behind the camera
export function toScreen(camera, p, tmp) {
  tmp.copy(p).project(camera);
  if (tmp.z > 1) return null;
  return { x: (tmp.x * 0.5 + 0.5) * window.innerWidth, y: (0.5 - tmp.y * 0.5) * window.innerHeight };
}
