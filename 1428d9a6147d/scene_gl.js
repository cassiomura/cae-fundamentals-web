/*
 * CAE Fundamentals, the web version: what the scene draws in WebGL2: the grid, the axes of the elements, the tubes
 * around them and the faces of a shell or a solid. It knows no view: scene.js gives it arrays and a camera's frame.
 *
 * A field is coloured per fragment: the interpolated value looks for its band among the legend's edges
 * (edges[i] <= value < edges[i + 1], the last band its upper edge too), so that no colour is ever a mix of two.
 */

/** This browser (or this machine) has no WebGL2: the page says so instead of a scene. */
export class NoWebGL2 extends Error {
  constructor() { super("WebGL2 is not available"); this.name = "NoWebGL2"; }
}

const MAX_BANDS = 32;

// Where a point is on the screen: camera.js's project(), in CSS pixels, then in WebGL's own coordinates.
const CAMERA = `
uniform vec3 u_right, u_down, u_depth, u_center;
uniform vec2 u_origin, u_size;
uniform float u_scale, u_range, u_factor;
vec3 project(vec3 position) {
  vec3 p = position - u_center;
  return vec3(u_origin + vec2(dot(u_right, p), dot(u_down, p)) * u_scale, dot(u_depth, p));
}
vec4 clip(vec3 point) {
  return vec4(point.x / u_size.x * 2.0 - 1.0, 1.0 - point.y / u_size.y * 2.0, -point.z / u_range, 1.0);
}`;

const BANDS = `
uniform int u_bands;                      // 0: no field, the colour of the element
uniform float u_edges[${MAX_BANDS + 1}];
uniform vec3 u_colours[${MAX_BANDS}];
vec3 bandColour(float value) {
  int band = 0;
  if (u_edges[u_bands] > u_edges[0]) {    // a constant field: the first band, as in the window
    for (int i = 1; i < u_bands; i++) if (value >= u_edges[i]) band = i;
  }
  return u_colours[band];
}`;

const SURFACE_VERTEX = `#version 300 es
precision highp float;
in vec3 a_position, a_translation, a_normal, a_colour;
in float a_value;
out float v_value, v_facing;
out vec3 v_colour, v_normal;
${CAMERA}
void main() {
  gl_Position = clip(project(a_position + u_factor * a_translation));
  v_value = a_value;
  v_facing = dot(a_normal, u_depth);
  v_normal = v_facing < 0.0 ? -a_normal : a_normal;      // a face shows either side
  v_colour = a_colour;
}`;

const SURFACE_FRAGMENT = `#version 300 es
precision highp float;
in float v_value, v_facing;
in vec3 v_colour, v_normal;
uniform float u_opacity, u_pale, u_unlit;   // u_unlit: how much of the face's own colour, with no light on it
uniform bool u_flat;                      // a flat face: the window's shade, and no shade at all over a field
out vec4 colour;
${BANDS}
void main() {
  float facing = clamp(v_facing, 0.0, 1.0);
  vec3 seen;
  if (u_flat) {
    float light = 0.5 + 0.36 * max(0.0, dot(v_normal, vec3(0.3, -0.4, 0.85)));
    seen = u_bands > 0 ? bandColour(v_value) : mix(mix(min(v_colour * light + 20.0 / 255.0, 1.0), v_colour, u_unlit), vec3(1.0), u_pale);
  } else if (u_bands > 0) {
    // The legend's own colour; only the rim that turns away is darker, so that the tube still looks round
    seen = bandColour(v_value) * mix(0.6, 1.0, smoothstep(0.05, 0.5, facing));
  } else {
    seen = mix(min(v_colour * 0.85 + 20.0 / 255.0, 1.0), vec3(1.0), u_pale) * mix(0.63, 1.12, facing);     // the window's glass
  }
  colour = vec4(seen * u_opacity, u_opacity);
  if (!u_flat && u_bands == 0 && u_opacity < 1.0) {        // the glass's outline: a pixel of the text's colour where it turns away
    float turned = v_facing * v_facing, rim = 0.27 * (1.0 - smoothstep(0.4, 1.4, turned / max(fwidth(turned), 1e-6)));
    colour = colour * (1.0 - rim) + vec4(vec3(0.93), 1.0) * rim;
  }
}`;

// A line of u_width pixels whatever the zoom: a rectangle around the segment, on the screen.
const STROKE_VERTEX = `#version 300 es
precision highp float;
in vec3 a_from, a_to, a_fromMove, a_toMove, a_colour;
in vec2 a_values;
uniform float u_width, u_lift;            // u_lift: pixels nearer the viewer, so that a face does not cut its own edges
out float v_value, v_along;
out vec3 v_colour;
${CAMERA}
void main() {
  vec3 from = project(a_from + u_factor * a_fromMove), to = project(a_to + u_factor * a_toMove);
  float end = float(gl_VertexID & 1), side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 line = to.xy - from.xy;
  float size = max(length(line), 1e-6);
  vec2 unit = line / size;
  vec3 point = mix(from, to, end);
  point.xy += vec2(-unit.y, unit.x) * side * u_width * 0.5 + unit * (end * 2.0 - 1.0) * 0.25;
  point.z += u_lift / u_scale;
  gl_Position = clip(point);
  v_value = mix(a_values.x, a_values.y, end);
  v_along = end * size;
  v_colour = a_colour;
}`;

const STROKE_FRAGMENT = `#version 300 es
precision highp float;
in float v_value, v_along;
in vec3 v_colour;
uniform vec2 u_dash;                      // pixels on, pixels off; 0 off: one stroke
uniform float u_opacity;
out vec4 colour;
${BANDS}
void main() {
  if (u_dash.y > 0.0 && mod(v_along, u_dash.x + u_dash.y) > u_dash.x) discard;
  colour = vec4((u_bands > 0 ? bandColour(v_value) : v_colour) * u_opacity, u_opacity);
}`;

function build(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);                      // it goes with the program
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(`The scene's shader: ${gl.getProgramInfoLog(program)}`);
  }
  const uniforms = {};
  for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0); i++) {
    const name = gl.getActiveUniform(program, i).name.replace("[0]", "");
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

export class Renderer {
  /** `clear`: what is behind the canvas shows through (the tube of the Result guide). */
  constructor(canvas, { clear = false } = {}) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", { antialias: true, alpha: clear, powerPreference: "low-power" });
    if (!this.gl) throw new NoWebGL2();
    this.shapes = new Map();                      // name -> {vao, buffers, count, indexed}
    this.start();
  }

  /** The programs: at the start and again after a lost context came back (its shapes are gone: they are set again). */
  start() {
    this.shapes.clear();
    this.surface = build(this.gl, SURFACE_VERTEX, SURFACE_FRAGMENT);
    this.stroke = build(this.gl, STROKE_VERTEX, STROKE_FRAGMENT);
  }

  /** Keeps a shape: `attributes` = {a_name: [Float32Array, numbers a vertex]}; `index` for a surface. */
  keep(name, { program, attributes, index = null, instances = false }) {
    const gl = this.gl;
    this.drop(name);
    const vao = gl.createVertexArray(), buffers = [];
    gl.bindVertexArray(vao);
    let count = 0;
    for (const [attribute, [data, size]] of Object.entries(attributes)) {
      const place = gl.getAttribLocation(program.program, attribute), buffer = gl.createBuffer();
      count = data.length / size;
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      if (place < 0) continue;
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, 0, 0);
      if (instances) gl.vertexAttribDivisor(place, 1);
    }
    if (index) {
      const buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      count = index.length;
    }
    gl.bindVertexArray(null);
    this.shapes.set(name, { vao, buffers, count, indexed: Boolean(index) });
  }

  keepSurface(name, tube, colours) {
    const vertices = tube.position.length / 3;
    this.keep(name, { program: this.surface, index: tube.index, attributes: {
      a_position: [tube.position, 3], a_translation: [tube.translation, 3], a_normal: [tube.normal ?? new Float32Array(3 * vertices), 3],
      a_value: [tube.value ?? new Float32Array(vertices), 1], a_colour: [colours ?? new Float32Array(3 * vertices), 3] } });
  }

  /** Segments [{from, to, fromMove, toMove, values: [a, b], colour: [r, g, b]}], drawn as lines of a width in pixels. */
  keepStrokes(name, segments) {
    const flat = (read, size) => {
      const data = new Float32Array(segments.length * size);
      segments.forEach((segment, i) => data.set(read(segment), i * size));
      return [data, size];
    };
    const still = [0, 0, 0];
    this.keep(name, { program: this.stroke, instances: true, attributes: {
      a_from: flat((s) => s.from, 3), a_to: flat((s) => s.to, 3), a_fromMove: flat((s) => s.fromMove ?? still, 3),
      a_toMove: flat((s) => s.toMove ?? still, 3), a_values: flat((s) => s.values ?? [0, 0], 2),
      a_colour: flat((s) => s.colour ?? still, 3) } });
  }

  drop(name) {
    const shape = this.shapes.get(name);
    if (!shape) return;
    this.gl.deleteVertexArray(shape.vao);
    shape.buffers.forEach((buffer) => this.gl.deleteBuffer(buffer));
    this.shapes.delete(name);
  }

  resize(width, height) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  /** A new picture: `frame` (camera.js), the size in CSS pixels, how far along the view things are, the ground's colour (null: none). */
  begin(frame, size, range, ground) {
    const gl = this.gl;
    this.frame = { ...frame, size, range };
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.depthMask(true);
    gl.clearColor(...(ground ? [...ground, 1] : [0, 0, 0, 0]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
  }

  use({ program, uniforms: at }, { factor = 0, legend = null, opacity = 1 }) {
    const gl = this.gl, { axes, center, scale, x0, y0, size, range } = this.frame;
    gl.useProgram(program);
    gl.uniform3fv(at.u_right, axes[0]);
    gl.uniform3fv(at.u_down, axes[1]);
    gl.uniform3fv(at.u_depth, axes[2]);
    gl.uniform3fv(at.u_center, center);
    gl.uniform2f(at.u_origin, x0, y0);
    gl.uniform2fv(at.u_size, size);
    gl.uniform1f(at.u_scale, scale);
    gl.uniform1f(at.u_range, range);
    gl.uniform1f(at.u_factor, factor);
    gl.uniform1f(at.u_opacity, opacity);
    gl.uniform1i(at.u_bands, legend ? legend.colours.length / 3 : 0);
    if (legend) {
      gl.uniform1fv(at.u_edges, legend.edges);
      gl.uniform3fv(at.u_colours, legend.colours);
    }
    return at;
  }

  drawStrokes(name, { width, dash = [0, 0], depth = false, lift = 0, ...options }) {
    const shape = this.shapes.get(name), gl = this.gl;
    if (!shape?.count) return;
    const at = this.use(this.stroke, options);
    gl.uniform1f(at.u_width, width);
    gl.uniform1f(at.u_lift, lift);
    gl.uniform2fv(at.u_dash, dash);
    (depth ? gl.enable : gl.disable).call(gl, gl.DEPTH_TEST);
    gl.bindVertexArray(shape.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shape.count);
  }

  /** `flat`: faces, not tubes; `behind`: a little farther than they are, so that their own edges show whole;
   *  `pale`: how far toward white (a glass); `unlit`: how much of its colour as it is;
   *  `through`: one element, its far faces seen through the near ones. */
  drawSurface(name, { flat = false, behind = false, pale = 0, unlit = 0, through = false, ...options }) {
    const shape = this.shapes.get(name), gl = this.gl;
    if (!shape?.count) return;
    const at = this.use(this.surface, options);
    gl.uniform1i(at.u_flat, flat ? 1 : 0);
    gl.uniform1f(at.u_pale, pale);
    gl.uniform1f(at.u_unlit, unlit);
    gl.enable(gl.DEPTH_TEST);
    (behind ? gl.enable : gl.disable).call(gl, gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 2);
    gl.bindVertexArray(shape.vao);
    const draw = () => gl.drawElements(gl.TRIANGLES, shape.count, gl.UNSIGNED_INT, 0);
    if (through) {                                // one element, its far faces seen through the near ones
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      for (const side of [gl.FRONT, gl.BACK]) {   // culled: first the faces turned to the reader, then the others
        gl.cullFace(side);
        draw();
      }
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      return;
    }
    if ((options.opacity ?? 1) < 1) {             // only the nearest face shows: the depths first, then the colour
      gl.colorMask(false, false, false, false);
      draw();
      gl.colorMask(true, true, true, true);
    }
    draw();
  }

  dispose() {
    [...this.shapes.keys()].forEach((name) => this.drop(name));
    this.gl.deleteProgram(this.surface.program);
    this.gl.deleteProgram(this.stroke.program);
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** The legend of a field for the shaders; `read(colour)`: [r, g, b] from 0 to 1. */
export function legendArrays({ edges, colours }, read) {
  if (colours.length > MAX_BANDS) throw new Error(`The scene draws at most ${MAX_BANDS} bands`);
  return { edges: new Float32Array(edges), colours: new Float32Array(colours.flatMap(read)) };
}
