/** Liquid Blob Darklings on the GPU: every blob is splatted as a few soft
 * kernels into a field, and the field is drawn where it passes a
 * threshold, so blobs run together like drops of tar the moment they touch
 * (metaballs). One instanced draw fills the field and one full-screen pass
 * shades it.
 *
 * The field is laid on the board's art-pixel lattice, one field pixel to
 * an art pixel, and shaded with hard edges in the Blight Essence palette
 * (body, deep edge, sheen and glint on the upper left) inside a one-pixel
 * burning rim, then copied up without smoothing: crisp pixel art that still
 * flows like liquid. Cost grows with the blobs' area, not their count
 * squared: a few thousand blobs are a few thousand small quads. Both passes are clipped
 * to the box the splats cover, and that box alone is copied to the board.
 * Presentation only. Without WebGL 2 the pixel blobs (`blob-darklings.ts`)
 * are drawn instead. */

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
uniform int ortho;
out vec4 color;
float at(ivec2 p) { return texelFetch(field, p, 0).r / scale; }
const float T = 0.5;
void main() {
  // One field pixel is one art pixel: hard edges, a pixel palette.
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 here = texelFetch(field, p, 0).rg / scale;
  float v = here.r;
  float r = at(p + ivec2(1, 0)), l = at(p - ivec2(1, 0)), u = at(p + ivec2(0, 1)), d = at(p - ivec2(0, 1));
  if (v < T) {
    // The burning rim: one art pixel round the body, edge to edge only
    // with orthogonal Blight outlines.
    float n = max(max(r, l), max(u, d));
    if (ortho == 0) n = max(n, max(max(at(p + ivec2(1, 1)), at(p - ivec2(1, 1))), max(at(p + ivec2(1, -1)), at(p - ivec2(1, -1)))));
    color = n >= T ? vec4(0.55, 0.16, 0.03, 1.0) : vec4(0.0);
    return;
  }
  bool edge = min(min(r, l), min(u, d)) < T;
  vec2 g = vec2(r - l, u - d);
  float lit = length(g) > 1e-5 ? dot(normalize(-g), normalize(vec2(-1.0, 1.0))) : 0.0;
  vec3 c = vec3(0.02, 0.016, 0.028);                       // body
  if (edge) c = vec3(0.07, 0.047, 0.094);                  // deep edge
  if (edge && lit > 0.4) c = vec3(0.17, 0.13, 0.22);       // sheen
  if (edge && lit > 0.82) c = vec3(0.48, 0.42, 0.55);      // glint
  if (here.g / max(v, 1e-3) > 0.35) c = vec3(1.0);         // struck
  color = vec4(c, 1.0);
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
  /** Screen pixels per art pixel, and where field pixel 0 starts on screen. */
  private s = 1; private ox = 0; private oy = 0;
  private ortho = false;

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

  /** Starts a frame for a `screenW` × `screenH` board whose art pixels are
   * `artPixel` screen pixels, on a lattice through screen point `x, y`.
   * `ortho`: rims touch edge to edge only. */
  begin(screenW: number, screenH: number, artPixel: number, x = 0, y = 0, ortho = false) {
    const s = this.s = Math.max(0.25, artPixel);
    this.ox = ((x % s) + s) % s - s; this.oy = ((y % s) + s) % s - s;
    this.ortho = ortho;
    this.resize(Math.max(1, Math.ceil(screenW / s) + 2), Math.max(1, Math.ceil(screenH / s) + 2));
    this.count = 0;
    this.x0 = this.y0 = Infinity; this.x1 = this.y1 = -Infinity;
  }

  /** A kernel centred on screen point `x, y`, `r` screen pixels across to
   * its edge, of `weight` (1 a whole blob), white with `flash` 0–1. */
  add(x: number, y: number, r: number, weight = 1, flash = 0) {
    const s = this.s, fx = (x - this.ox) / s, fy = (y - this.oy) / s, fr = r / s;
    if (fr <= 0.3 || weight <= 0) return;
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
   * transform, screen pixels), each field pixel an art pixel. */
  draw(c: CanvasRenderingContext2D) {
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
    // The field, cleared whole: the shading reads a pixel past the box.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, gy, bw, bh);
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
    gl.uniform1i(gl.getUniformLocation(this.shade, "ortho"), this.ortho ? 1 : 0);
    gl.bindVertexArray(this.shadeVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
    const s = this.s;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(this.canvas, x0, y0, bw, bh, this.ox + x0 * s, this.oy + y0 * s, bw * s, bh * s);
    c.restore();
    this.count = 0;
  }
}
