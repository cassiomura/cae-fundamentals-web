// The small cube of the Result guide with the arrows of the stress tensor, seen by the camera of the scene: the sums of
// the window's (cae_lab/gui/stress_views.py StressTensorView). Plain arithmetic: Node imports it too.
export const CUBE = { width: 236, height: 226, caption: 26 };
const HALF = 32, NORMAL = 30, SHEAR = 24;                // pixels: half an edge, a normal arrow, a shear arrow
const APART = 0.42;                                      // two shears on one face, side by side
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, by = 1) => a.map((v, i) => v + by * b[i]);
const times = (a, by) => a.map((v) => v * by);

// cube: of the contract (web/README.md, "The Result guide"); camera: the three axes of camera.js
export function cubePicture(cube, camera) {
  const [right, down, depth] = camera, middle = [CUBE.width / 2, CUBE.caption + (CUBE.height - CUBE.caption - 22) / 2 + 4];
  const screen = (place) => [middle[0] + dot(right, place) * HALF, middle[1] + dot(down, place) * HALF];
  const side = (axis) => (dot(axis, depth) >= 0 ? 1 : -1);
  const faces = !cube.whole ? [] : cube.axes.map((axis, i) => {
    const [u, v] = cube.axes.filter((_, k) => k !== i), out = times(axis, side(axis));
    return { points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => screen(add(add(out, u, a), v, b))), opacity: 0.30 + 0.18 * Math.abs(dot(axis, depth)) };
  });
  const arrows = cube.arrows.map((arrow) => {
    const { face, along, sign } = arrow, facing = side(arrow.normal), out = times(arrow.normal, facing);
    let from, to;
    if (face === along) {                                // tension leaves the face, compression comes onto it
      const base = cube.whole ? out : [0, 0, 0], away = NORMAL / HALF;
      [from, to] = sign > 0 ? [base, add(base, out, away)] : [add(base, out, away), base];
    } else {
      const direction = times(cube.axes[along], facing * sign), centre = add(out, cube.axes[3 - face - along], APART);
      from = add(centre, direction, -0.5 * SHEAR / HALF);
      to = add(from, direction, SHEAR / HALF);
    }
    return { from: screen(from), to: screen(to), colour: arrow.colour, width: arrow.width, lit: arrow.lit, label: arrow.lit || face === along ? arrow.label : null };
  });
  return { faces, arrows };
}
