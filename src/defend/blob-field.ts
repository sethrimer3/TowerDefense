/** Liquid Blob Darklings on the GPU: every blob is splatted as a few soft
 * kernels into a half-resolution field, and the field is drawn where it
 * passes a threshold, so blobs have smooth, wet edges and run together
 * like drops of tar the moment they touch (metaballs). One instanced draw
 * fills the field and one full-screen pass shades it: a near-black body,
 * deeper where it is thick, a glossy highlight from the field's slope, and
 * the Blight's ember glow breathing round its rim.
 *
 * Cost grows with the blobs' screen area, not their count squared: a few
 * thousand blobs are a few thousand small quads. Both passes are clipped
 * to the box the splats cover, and that box alone is copied to the board.
 * Presentation only. Without WebGL 2 the pixel blobs (`blob-darklings.ts`)
 * are drawn instead. */

/** Field pixels per screen pixel. */
export const FIELD_SCALE = 0.5;
/** Where a single kernel's field crosses the threshold, as a share of its
 * radius: (1 − d²)² = ½ at d ≈ 0.541. Splat a blob of radius `r` with a
 * kernel of `r / KERNEL_EDGE`. */
export const KERNEL_EDGE = Math.sqrt(1 - Math.SQRT1_2);

const SPLAT_VS = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 splat; // x, y, kernel radius (field px), weight
layout(location=2) in float flash;
uniform vec2 size;
out vec2 uv;
out float w;
out float f;
void main() {
  uv = corner; w = splat.w; f = flash;
  vec2 p = splat.xy + corner * splat.z;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const SPLAT_FS = `#version 300 es
precision mediump float;
in vec2 uv;
in float w;
in float f;
uniform float scale;
out vec4 color;
void main() {
  float d = dot(uv, uv);
  if (d >= 1.0) discard;
  float k = (1.0 - d) * (1.0 - d) * w * scale;
  color = vec4(k, k * f, 0.0, 0.0);
}`;
const SHADE_VS = `#version 300 es
layout(location=0) in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;
const SHADE_FS = `#version 300 es
precision highp float;
uniform sampler2D field;
uniform float scale;
uniform float time;
out vec4 color;
float at(ivec2 p) { return texelFetch(field, p, 0).r / scale; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 here = texelFetch(field, p, 0).rg / scale;
  float v = here.r;
  float T = 0.5;
  float aa = max(fwidth(v), 0.02);
  if (v < 0.16) { color = vec4(0.0); return; }
  float body = smoothstep(T - aa, T + aa, v);
  // The slope: light from the upper left (field y runs up in GL).
  float gx = at(p + ivec2(1, 0)) - at(p - ivec2(1, 0));
  float gy = at(p + ivec2(0, 1)) - at(p - ivec2(0, 1));
  vec3 n = normalize(vec3(-gx * 2.2, -gy * 2.2, 1.0));
  vec3 l = normalize(vec3(-0.55, 0.6, 0.6));
  float spec = pow(max(dot(reflect(-l, n), vec3(0.0, 0.0, 1.0)), 0.0), 18.0);
  float thick = clamp((v - T) / 1.2, 0.0, 1.0);
  vec3 edge = vec3(0.11, 0.08, 0.15), core = vec3(0.02, 0.016, 0.028);
  vec3 c = mix(edge, core, sqrt(thick));
  c += vec3(0.48, 0.42, 0.55) * spec * (0.35 + 0.65 * (1.0 - thick));
  // A thin crimson lip just inside the edge.
  float lip = body * (1.0 - smoothstep(T, T + 0.22, v));
  c = mix(c, vec3(0.36, 0.05, 0.1), lip * 0.55);
  c = mix(c, vec3(0.92, 0.86, 0.95), clamp(here.g / max(v, 1e-3), 0.0, 1.0) * 0.8);
  // The ember glow outside the rim, breathing.
  float glow = smoothstep(0.16, T, v) * (1.0 - body);
  float breathe = 0.8 + 0.2 * sin(time * 2.3 + float(p.x + p.y) * 0.02);
  vec3 ember = vec3(0.83, 0.23, 0.02);
  float a = body + glow * 0.55 * breathe;
  vec3 rgb = c * body + ember * glow * 0.55 * breathe;
  color = vec4(rgb, a);
}`;

type GL = WebGL2RenderingContext;

function program(gl: GL, vs: string, fs: string) {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, make(gl.VERTEX_SHADER, vs)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

/** One shared field renderer, or null where WebGL 2 is missing or fails. */
let shared: BlobField | null | undefined;
export function blobField(): BlobField | null {
  if (shared !== undefined) return shared;
  try { shared = typeof document === "undefined" ? null : new BlobField(); }
  catch { shared = null; }
  return shared;
}

/** Splats, then `draw` onto a 2D context in screen pixels. */
export class BlobField {
  readonly canvas: HTMLCanvasElement;
  private gl: GL;
  private splat: WebGLProgram;
  private shade: WebGLProgram;
  private quad: WebGLBuffer;
  private instances: WebGLBuffer;
  private flashes: WebGLBuffer;
  private splatVao: WebGLVertexArrayObject;
  private shadeVao: WebGLVertexArrayObject;
  private texture: WebGLTexture;
  private fbo: WebGLFramebuffer;
  private scale: number;
  private float: boolean;
  private data = new Float32Array(4 * 1024);
  private flash = new Float32Array(1024);
  private count = 0;
  private w = 0;
  private h = 0;
  private x0 = 0; private y0 = 0; private x1 = 0; private y1 = 0;

  constructor() {
    this.canvas = document.createElement("canvas");
    const gl = this.canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, stencil: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error("no webgl2");
    this.gl = gl;
    this.float = !!gl.getExtension("EXT_color_buffer_float");
    // Eight-bit fields saturate at 1: halve every kernel so a few may
    // overlap before they clip.
    this.scale = this.float ? 1 : 0.25;
    this.splat = program(gl, SPLAT_VS, SPLAT_FS);
    this.shade = program(gl, SHADE_VS, SHADE_FS);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.instances = gl.createBuffer()!;
    this.flashes = gl.createBuffer()!;
    this.splatVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.splatVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flashes);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    this.shadeVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.shadeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.texture = gl.createTexture()!;
    this.fbo = gl.createFramebuffer()!;
  }

  private resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    this.w = this.canvas.width = w; this.h = this.canvas.height = h;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, this.float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && this.float) {
      // Half floats can't be drawn into here: fall back to bytes.
      this.float = false; this.scale = 0.25; this.w = 0; this.resize(w, h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Starts a frame for a `screenW` × `screenH` board. */
  begin(screenW: number, screenH: number) {
    this.resize(Math.max(1, Math.ceil(screenW * FIELD_SCALE)), Math.max(1, Math.ceil(screenH * FIELD_SCALE)));
    this.count = 0;
    this.x0 = this.y0 = Infinity; this.x1 = this.y1 = -Infinity;
  }

  /** A kernel centred on screen point `x, y`, `r` screen pixels across to
   * its edge, of `weight` (1 a whole blob), white with `flash` 0–1. */
  add(x: number, y: number, r: number, weight = 1, flash = 0) {
    const s = FIELD_SCALE, fx = x * s, fy = y * s, fr = r * s;
    if (fr <= 0.2 || weight <= 0) return;
    if (fx + fr < 0 || fy + fr < 0 || fx - fr > this.w || fy - fr > this.h) return;
    if (this.count * 4 >= this.data.length) {
      const grown = new Float32Array(this.data.length * 2); grown.set(this.data); this.data = grown;
      const flashes = new Float32Array(this.flash.length * 2); flashes.set(this.flash); this.flash = flashes;
    }
    const i = this.count++ * 4;
    this.data[i] = fx; this.data[i + 1] = fy; this.data[i + 2] = fr; this.data[i + 3] = weight;
    this.flash[this.count - 1] = flash;
    this.x0 = Math.min(this.x0, fx - fr); this.y0 = Math.min(this.y0, fy - fr);
    this.x1 = Math.max(this.x1, fx + fr); this.y1 = Math.max(this.y1, fy + fr);
  }

  get empty() { return this.count === 0; }

  /** Renders the frame's splats and draws them onto `c` (identity
   * transform, screen pixels), smoothed up from the field. */
  draw(c: CanvasRenderingContext2D, seconds: number) {
    if (!this.count) return;
    const gl = this.gl;
    const x0 = Math.max(0, Math.floor(this.x0) - 2), y0 = Math.max(0, Math.floor(this.y0) - 2);
    const x1 = Math.min(this.w, Math.ceil(this.x1) + 2), y1 = Math.min(this.h, Math.ceil(this.y1) + 2);
    if (x1 <= x0 || y1 <= y0) return;
    const bw = x1 - x0, bh = y1 - y0, gy = this.h - y1;
    gl.viewport(0, 0, this.w, this.h);
    // The whole canvas, so smoothing at the copied box's edge reads nothing stale.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, gy, bw, bh);
    // The field.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.splat);
    gl.uniform2f(gl.getUniformLocation(this.splat, "size"), this.w, this.h);
    gl.uniform1f(gl.getUniformLocation(this.splat, "scale"), this.scale);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * 4), gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flashes);
    gl.bufferData(gl.ARRAY_BUFFER, this.flash.subarray(0, this.count), gl.STREAM_DRAW);
    gl.bindVertexArray(this.splatVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    // The shading, onto the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.useProgram(this.shade);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(gl.getUniformLocation(this.shade, "field"), 0);
    gl.uniform1f(gl.getUniformLocation(this.shade, "scale"), this.scale);
    gl.uniform1f(gl.getUniformLocation(this.shade, "time"), seconds);
    gl.bindVertexArray(this.shadeVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
    const s = 1 / FIELD_SCALE;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.canvas, x0, y0, bw, bh, x0 * s, y0 * s, bw * s, bh * s);
    c.restore();
    this.count = 0;
  }
}
