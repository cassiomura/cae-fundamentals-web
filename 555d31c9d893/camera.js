/*
 * CAE Fundamentals, the web version: the camera of the scene as arithmetic, the sums of cae_lab/scene/camera.py in the
 * same order (tests/test_web_scene.py compares the two on the same points). No page here: Node imports it too.
 *
 * A parallel projection. The three axes of a camera are the screen's right, the screen's down and the depth, which grows
 * to the viewer: right x up = toward the viewer, as X x Y = Z. A point of the screen is [x, y] in pixels, y downwards.
 *
 * The camera of the scene:  {axes, center, zoom, pan: [x, y], width, height, length}
 * What project() needs:     {axes, center, scale, x0, y0}  (frameOf makes it from the first)
 */

const rad = (degrees) => degrees * (Math.PI / 180);

/** The standard views: [azimuth, elevation]. */
export const VIEWS = {
  Isometric: [rad(-34), rad(28)], Top: [0, Math.PI / 2], Bottom: [0, -Math.PI / 2], Front: [0, 0],
  Back: [Math.PI, 0], Right: [Math.PI / 2, 0], Left: [-Math.PI / 2, 0],
};
export const ZOOM_LIMITS = [0.05, 30];            // by the hand
export const FIT_LIMITS = [0.15, 4];              // by the fit
export const FORCE_ARROW = 0.85;                  // the length of a force's arrow, in reference lengths of the bench

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** The axes of a camera that only turned about the vertical (azimuth) and leaned (elevation). */
export function viewAxes(azimuth, elevation) {
  const c = Math.cos(azimuth), s = Math.sin(azimuth), p = Math.sin(elevation), q = Math.cos(elevation);
  return [[c, s, 0], [s * p, -c * p, -q], [s * q, -c * q, p]];
}

/** Pixels per unit of length: at zoom 1 the scene is 6.8 x 5.4 reference lengths. */
export function screenScale(width, height, zoom, length) {
  return (Math.min(width / 6.8, height / 5.4) * zoom) / length;
}

/** What every projection of one picture shares. */
export function frameOf(camera) {
  return {
    axes: camera.axes, center: camera.center, scale: screenScale(camera.width, camera.height, camera.zoom, camera.length),
    x0: camera.width / 2 + camera.pan[0], y0: camera.height / 2 + camera.pan[1],
  };
}

/** Positions [x, y, z] on the screen: [x, y, depth] each. */
export function project(points, camera) {
  const { axes: [a, b, depth], center, scale, x0, y0 } = camera.scale === undefined ? frameOf(camera) : camera;
  return points.map((position) => {
    const x = position[0] - center[0], y = position[1] - center[1], z = position[2] - center[2];
    return [x0 + (a[0] * x + a[1] * y + a[2] * z) * scale, y0 + (b[0] * x + b[1] * y + b[2] * z) * scale,
            depth[0] * x + depth[1] * y + depth[2] * z];
  });
}

/** The position that project() puts at the point [x, y] of the screen with this depth. */
export function unproject([x, y], depth, frame) {
  const u = (x - frame.x0) / frame.scale, v = (y - frame.y0) / frame.scale, [a, b, d] = frame.axes;
  return [0, 1, 2].map((i) => frame.center[i] + a[i] * u + b[i] * v + d[i] * depth);
}

/** The axes turned by an angle (its cosine and sine) about a unit axis given in camera coordinates. */
function turned(axes, axis, cosine, sine) {
  const columns = [0, 1, 2].map((k) => {
    const column = [axes[0][k], axes[1][k], axes[2][k]];
    const product = cross(axis, column), parallel = dot(axis, column) * (1 - cosine);
    return [0, 1, 2].map((i) => column[i] * cosine + product[i] * sine + axis[i] * parallel);
  });
  return [0, 1, 2].map((i) => columns.map((column) => column[i]));
}

/** The axes after a drag from start to end: an arcball, a complete rotation, roll included (null: it turned nothing). */
export function orbit(axes, start, end, width, height) {
  const radius = Math.min(width, height) / 2;
  const sphere = (point) => {
    const x = (point[0] - width / 2) / radius, y = (point[1] - height / 2) / radius, length = Math.hypot(x, y);
    return length <= 1 ? [x, y, Math.sqrt(Math.max(0, 1 - length * length))] : [x / length, y / length, 0];
  };
  const a = sphere(start), b = sphere(end), axis = cross(a, b), sine = Math.sqrt(dot(axis, axis));
  if (sine < 1e-12) return null;
  return turned(axes, axis.map((v) => v / sine), clamp(dot(a, b), -1, 1), sine);
}

/** The zoom and the pan after a zoom that keeps the point `anchor` of the screen where it is. */
export function zoomAbout(zoom, pan, factor, anchor, width, height) {
  const next = clamp(zoom * factor, ...ZOOM_LIMITS), origin = [width / 2, height / 2];
  return [next, [0, 1].map((i) => (pan[i] + origin[i] - anchor[i]) * (next / zoom) + anchor[i] - origin[i])];
}

/** Where the arrow of a nodal force ends. */
export function forceTip(position, force, length) {
  const magnitude = Math.sqrt(dot(force, force));
  return position.map((x, i) => x + (force[i] / magnitude) * FORCE_ARROW * length);
}

/** The center and the zoom that show the positions, leaving `margins` pixels free across and down. */
export function fit(positions, axes, width, height, length, margins) {
  const range = (values) => {
    let low = Infinity, high = -Infinity;
    for (const value of values) { low = Math.min(low, value); high = Math.max(high, value); }
    return [low, high];
  };
  const center = [0, 1, 2].map((i) => { const [low, high] = range(positions.map((p) => p[i])); return (low + high) / 2; });
  const extent = (axis) => {
    const [low, high] = range(positions.map((p) => dot(axis, p.map((v, i) => v - center[i]))));
    return Math.max(0.1 * length, high - low);
  };
  const scale = screenScale(width, height, 1, length);
  return [center, clamp(Math.min((width - margins[0]) / extent(axes[0]) / scale, (height - margins[1]) / extent(axes[1]) / scale),
                        ...FIT_LIMITS)];
}

/** The axes `share` of the way from one camera to another, by one turn about one axis (a camera's flight). */
export function axesBetween(from, to, share) {
  if (share >= 1) return to;
  // R = to . from^T turns `from` into `to`, in camera coordinates
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(to[i], from[j])));
  const cosine = clamp((R[0][0] + R[1][1] + R[2][2] - 1) / 2, -1, 1), angle = Math.acos(cosine);
  if (angle < 1e-9) return to;
  let axis = [R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]];
  if (Math.PI - angle < 1e-4) {                    // half a turn: the axis is in R + I, not in R - R^T
    const k = [0, 1, 2].reduce((best, i) => (R[i][i] > R[best][best] ? i : best), 0);
    axis = [0, 1, 2].map((i) => R[i][k] + (i === k ? 1 : 0));
  }
  const norm = Math.sqrt(dot(axis, axis));
  return turned(from, axis.map((v) => v / norm), Math.cos(share * angle), Math.sin(share * angle));
}
