/** Liquid Blight Blobs on the GPU: every blob is splatted as a few soft
 * kernels into a field, and the field is drawn where it passes a
 * threshold, so liquid runs together like drops of tar (metaballs). One
 * instanced draw fills the field and one full-screen pass shades it.
 *
 * Surface tension: each blob's body kernel also goes into a sum and a
 * maximum of their own, and where a second body is nearly as strong as
 * the first the shading draws a burning seam, so two blobs pressed
 * together flatten against each other like solids until the battle merges
 * them. Ripples (`ripple`) push the surface out in rings as they pass.
 *
 * The field is laid on the board's art-pixel lattice, one field pixel to
 * an art pixel, and shaded with hard edges in the Blight Essence palette
 * (body, deep edge, sheen and glint on the upper left) inside a one-pixel
 * rim (two to four pixels, deeper red, round a Blight Core's blob) burning with the same scrolling portal fire as every other Blight
 * contour (`portal-noise.ts`, sampled per art pixel from its noise tile), then copied up without smoothing: crisp pixel art that still
 * flows like liquid. Cost grows with the blobs' area, not their count
 * squared: a few thousand blobs are a few thousand small quads. Both passes are clipped
 * to the box the splats cover, and that box alone is copied to the board.
 * Presentation only. Without WebGL 2 the pixel blobs (`blob-darklings.ts`)
 * are drawn instead. */

import { PORTAL_LAYERS, PORTAL_TILE, portalNoiseTile } from "./portal-noise.ts";

/** Where a single kernel's field crosses the threshold, as a share of its
 * radius: (1 − d²)² = ½ at d ≈ 0.541. Splat a blob of radius `r` with a
 * kernel of `r / KERNEL_EDGE`. */
export const KERNEL_EDGE = Math.sqrt(1 - Math.SQRT1_2);

/** `BlobField.add` marks. */
export const BODY = 1, SPRAY = 2;

/** Ripples drawn at once; the strongest win. */
export const MAX_RIPPLES = 16;
/** Cores whose blobs get a thicker rim at once; the greatest win. */
export const MAX_CORES = 16;

const SPLAT_VS = `#version 300 es
layout(location=0) in vec2 corner;
layout(location=1) in vec4 splat; // x, y, kernel radius (field px), weight
layout(location=2) in float mark; // 0 liquid, 1 a blob's body, 2 spray
uniform vec2 size;
out vec2 uv;
out float w;
out float b;
void main() {
  uv = corner; w = splat.w; b = mark;
  vec2 p = splat.xy + corner * splat.z;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
// Red sums every kernel (the liquid); green sums blobs' body kernels and
// alpha keeps the strongest (blended by MAX), so the shading can tell
// where two blobs press against each other; blue sums spray.
const SPLAT_FS = `#version 300 es
precision mediump float;
in vec2 uv;
in float w;
in float b;
uniform float scale;
out vec4 color;
void main() {
  float d = dot(uv, uv);
  if (d >= 1.0) discard;
  float k = (1.0 - d) * (1.0 - d) * w * scale;
  float body = b > 0.5 && b < 1.5 ? k : 0.0;
  color = vec4(k, body, b > 1.5 ? k : 0.0, body);
}`;
const SHADE_VS = `#version 300 es
layout(location=0) in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;
const SHADE_FS = `#version 300 es
precision highp float;
uniform sampler2D field;
uniform float scale;
uniform int ortho;
uniform int tension;
uniform int ripples;
uniform vec4 rip[${MAX_RIPPLES}];  // x, y (framebuffer px), front radius, amplitude
uniform vec2 ripBand[${MAX_RIPPLES}]; // band half-width, strength left 0–1
uniform int coreCount;
uniform vec4 cores[${MAX_CORES}]; // x, y (framebuffer px), blob radius, core tier 1–3
uniform ivec2 top;
// The burning dimension behind portal contours (\`portal-noise.ts\`), here
// in the rim: its noise tile, screen pixels per field pixel and field
// pixel 0's screen corner, the device ratio and the clock.
uniform sampler2D portal;
uniform vec3 lattice;
uniform float ratio;
uniform float seconds;
uniform vec4 layers[3];   // dx, dy, speed, scale
uniform float layerAlpha[3];
// Cells the liquid can't spread over (walls, buildings, water): one byte a
// cell, and the board's screen origin and cell size (x, y), so the liquid
// stops flat against them instead of drawing over them.
uniform sampler2D walls;
uniform int hasWalls;
uniform ivec2 cells;
uniform vec4 board;
out vec4 color;
const float T = 0.5;
ivec2 q;
bool wall(ivec2 o) {
  if (hasWalls == 0) return false;
  ivec2 p = q + o;
  vec2 screen = lattice.yz + vec2(float(p.x) + 0.5, float(top.y - p.y) + 0.5) * lattice.x;
  ivec2 c = ivec2(floor((screen - board.xy) / board.zw));
  if (c.x < 0 || c.y < 0 || c.x >= cells.x || c.y >= cells.y) return false;
  return texelFetch(walls, c, 0).r > 0.0; // a byte of 1 reads as 1/255
}
float at(ivec2 o) { return texelFetch(field, clamp(q + o, ivec2(0), top), 0).r / scale; }
// Inside, and not on the seam where two blobs press together.
bool solid(ivec2 o) {
  vec4 f = texelFetch(field, clamp(q + o, ivec2(0), top), 0) / scale;
  return f.r >= T && (tension == 0 || f.g - f.a <= 0.72 * f.a) && !wall(o);
}
// Mostly flung droplets: drawn without a rim, as specks.
bool spray(ivec2 o) {
  vec4 f = texelFetch(field, clamp(q + o, ivec2(0), top), 0);
  return f.b > 0.6 * f.r;
}
bool shore(ivec2 o) { return solid(o) && !spray(o); }
// The portal fire at an art pixel's centre on screen, as paintPortal
// draws it: a warm bed carved by three scrolling noise layers, then
// additive hot cores; deeper and redder round a greater core (tier 1–3).
vec3 burn(vec2 fc, float tier) {
    vec2 at = lattice.yz + vec2(fc.x, float(top.y + 1) - fc.y) * lattice.x;
    vec3 fire = vec3(240.0, 96.0, 18.0) / 255.0, hot = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      vec4 L = layers[i];
      float off = (seconds * L.z + float(i) * 40.0) * ratio, size = 110.0 * ratio * L.w;
      float carve = texture(portal, (at + L.xy * off) / size).r;
      fire *= mix(1.0, carve, 0.85 - float(i) * 0.12);
      float lit = texture(portal, (at + L.xy * off * 1.3) / (size * 0.8)).r, k = max(0.0, (lit - 0.55) / 0.45);
      hot += vec3(1.0, 0.769, 0.275) * k * k * min(1.0, layerAlpha[i] * 1.6);
    }
    float deep = tier / 3.0;
    fire *= mix(vec3(1.0), vec3(0.78, 0.36, 0.3), deep);
    hot *= mix(vec3(1.0), vec3(0.9, 0.45, 0.25), deep);
    return min(vec3(1.0), fire + hot);
}
void main() {
  // Ripples push the surface out as rings travel across it.
  vec2 fc = gl_FragCoord.xy, push = vec2(0.0);
  float crest = 0.0;
  for (int i = 0; i < ripples; i++) {
    vec2 d = fc - rip[i].xy;
    float r = length(d), band = (r - rip[i].z) / ripBand[i].x;
    if (abs(band) > 2.0 || r < 1e-3) continue;
    float wave = cos(band * 1.5707963) * exp(-band * band) * ripBand[i].y;
    push += d / r * rip[i].w * wave;
    crest = max(crest, wave);
  }
  // One field pixel is one art pixel: hard edges, a pixel palette.
  q = ivec2(floor(fc - push));
  float v = at(ivec2(0));
  if (!solid(ivec2(0))) {
    // Nothing is drawn over a wall: the liquid stops flat against it.
    if (wall(ivec2(0))) { color = vec4(0.0); return; }
    // The burning rim: one art pixel round the body and along the seams
    // between pressing blobs, edge to edge only with orthogonal Blight
    // outlines.
    bool n = shore(ivec2(1, 0)) || shore(ivec2(-1, 0)) || shore(ivec2(0, 1)) || shore(ivec2(0, -1));
    if (!n && ortho == 0) n = shore(ivec2(1, 1)) || shore(ivec2(-1, -1)) || shore(ivec2(1, -1)) || shore(ivec2(-1, 1));
    // Round a Blight Core's blob the rim is thicker, a pixel more a tier.
    float tier = 0.0;
    for (int i = 0; i < coreCount; i++) if (length(fc - cores[i].xy) < cores[i].z * 1.5 + 6.0) tier = max(tier, cores[i].w);
    if (!n && tier > 0.0) {
      int w = int(tier) + 1;
      for (int y = -4; y <= 4 && !n; y++) for (int x = -4; x <= 4; x++) {
        int m = ortho == 1 ? abs(x) + abs(y) : max(abs(x), abs(y));
        if (m <= w && (x * x + y * y <= w * w + 1 || ortho == 1) && shore(ivec2(x, y))) { n = true; break; }
      }
    }
    if (!n) { color = vec4(0.0); return; }
    color = vec4(burn(fc, tier), 1.0);
    return;
  }
  // Pressed flat against a wall, the liquid's face burns as its rim.
  if (wall(ivec2(1, 0)) || wall(ivec2(-1, 0)) || wall(ivec2(0, 1)) || wall(ivec2(0, -1))) {
    color = vec4(burn(fc, 0.0), 1.0);
    return;
  }
  float r = at(ivec2(1, 0)), l = at(ivec2(-1, 0)), u = at(ivec2(0, 1)), d = at(ivec2(0, -1));
  bool edge = !(solid(ivec2(1, 0)) && solid(ivec2(-1, 0)) && solid(ivec2(0, 1)) && solid(ivec2(0, -1)));
  vec2 g = vec2(r - l, u - d);
  float lit = length(g) > 1e-5 ? dot(normalize(-g), normalize(vec2(-1.0, 1.0))) : 0.0;
  if (spray(ivec2(0))) { color = vec4(lit > 0.3 ? vec3(0.48, 0.42, 0.55) : vec3(0.17, 0.13, 0.22), 1.0); return; }
  vec3 c = vec3(0.02, 0.016, 0.028);                       // body
  if (crest > 0.45) c = vec3(0.07, 0.047, 0.094);          // a ripple's crest
  if (edge) c = vec3(0.07, 0.047, 0.094);                  // deep edge
  if (edge && lit > 0.4) c = vec3(0.17, 0.13, 0.22);       // sheen
  if (edge && lit > 0.82) c = vec3(0.48, 0.42, 0.55);      // glint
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
  private bodies: WebGLBuffer;
  private splatVao: WebGLVertexArrayObject;
  private shadeVao: WebGLVertexArrayObject;
  private texture: WebGLTexture;
  private fbo: WebGLFramebuffer;
  private scale: number;
  private float: boolean;
  private data = new Float32Array(4 * 1024);
  private body = new Float32Array(1024);
  private rip = new Float32Array(4 * MAX_RIPPLES);
  private ripBand = new Float32Array(2 * MAX_RIPPLES);
  private ripples = 0;
  private coreData = new Float32Array(4 * MAX_CORES);
  private wallTexture: WebGLTexture | null = null;
  private wallCells: Uint8Array | null = null;
  private wallW = 0; private wallH = 0;
  private boardAt = [0, 0, 1, 1];
  private cores = 0;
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
    this.bodies = gl.createBuffer()!;
    this.splatVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.splatVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bodies);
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
    this.count = 0; this.ripples = 0; this.cores = 0;
    this.x0 = this.y0 = Infinity; this.x1 = this.y1 = -Infinity;
  }

  /** A kernel centred on screen point `x, y`, `r` screen pixels across to
   * its edge, of `weight` (1 a whole blob). `mark` `BODY`: the kernel a
   * blob is known by; where two blobs' bodies meet, surface tension draws
   * a seam between them. `SPRAY`: a flung droplet, drawn as a speck with
   * no rim. Lobes, films and flows leave it 0. */
  add(x: number, y: number, r: number, weight = 1, mark = 0) {
    const s = this.s, fx = (x - this.ox) / s, fy = (y - this.oy) / s, fr = r / s;
    if (fr <= 0.3 || weight <= 0) return;
    if (fx + fr < 0 || fy + fr < 0 || fx - fr > this.w || fy - fr > this.h) return;
    if (this.count * 4 >= this.data.length) {
      const grown = new Float32Array(this.data.length * 2); grown.set(this.data); this.data = grown;
      const bodies = new Float32Array(this.body.length * 2); bodies.set(this.body); this.body = bodies;
    }
    const i = this.count++ * 4;
    this.data[i] = fx; this.data[i + 1] = fy; this.data[i + 2] = fr; this.data[i + 3] = weight;
    this.body[this.count - 1] = mark;
    this.x0 = Math.min(this.x0, fx - fr); this.y0 = Math.min(this.y0, fy - fr);
    this.x1 = Math.max(this.x1, fx + fr); this.y1 = Math.max(this.y1, fy + fr);
  }

  /** A ring rippling out across the liquid from screen point `x, y`: its
   * front `front` screen pixels out, pushing the surface up to `amp`
   * screen pixels over a band `band` wide, at `strength` 0–1. The
   * strongest `MAX_RIPPLES` of a frame are drawn. */
  ripple(x: number, y: number, front: number, amp: number, band: number, strength: number) {
    const s = this.s, a = amp / s * strength;
    if (a < 0.5) return;
    let i = this.ripples;
    if (i >= MAX_RIPPLES) {
      let weakest = 0;
      for (let j = 1; j < MAX_RIPPLES; j++) if (this.rip[j * 4 + 3] * this.ripBand[j * 2 + 1] < this.rip[weakest * 4 + 3] * this.ripBand[weakest * 2 + 1]) weakest = j;
      if (this.rip[weakest * 4 + 3] * this.ripBand[weakest * 2 + 1] >= a) return;
      i = weakest;
    } else this.ripples++;
    // Framebuffer pixels: y runs up.
    this.rip[i * 4] = (x - this.ox) / s; this.rip[i * 4 + 1] = this.h - (y - this.oy) / s;
    this.rip[i * 4 + 2] = front / s; this.rip[i * 4 + 3] = amp / s;
    this.ripBand[i * 2] = Math.max(1, band / s); this.ripBand[i * 2 + 1] = strength;
  }

  /** The cells the liquid stops flat against this frame (1 blocks), a
   * `w` × `h` grid whose cell `x, y` starts at screen point
   * `e + x·cw, f + y·ch`. Without it the liquid flows over everything. */
  walls(cells: Uint8Array | null, w: number, h: number, e: number, f: number, cw: number, ch: number) {
    this.wallCells = cells; this.wallW = w; this.wallH = h; this.boardAt = [e, f, cw, ch];
  }
  /** A Blight Core of `tier` (1–3) in the blob centred on screen point
   * `x, y`, `r` screen pixels across: the rim round it burns thicker and
   * deeper. The greatest `MAX_CORES` of a frame are drawn. */
  core(x: number, y: number, r: number, tier: number) {
    let i = this.cores;
    if (i >= MAX_CORES) {
      let least = 0;
      for (let j = 1; j < MAX_CORES; j++) if (this.coreData[j * 4 + 3] < this.coreData[least * 4 + 3]) least = j;
      if (this.coreData[least * 4 + 3] >= tier) return;
      i = least;
    } else this.cores++;
    const s = this.s;
    this.coreData[i * 4] = (x - this.ox) / s; this.coreData[i * 4 + 1] = this.h - (y - this.oy) / s;
    this.coreData[i * 4 + 2] = r / s; this.coreData[i * 4 + 3] = tier;
  }
  get empty() { return this.count === 0; }

  /** The portal noise tile, made on first use. */
  private portal: WebGLTexture | null = null;
  private portalTexture() {
    if (this.portal) return this.portal;
    const gl = this.gl, t = this.portal = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, PORTAL_TILE, PORTAL_TILE, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(portalNoiseTile().buffer));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  }

  /** Renders the frame's splats and draws them onto `c` (identity
   * transform, screen pixels), each field pixel an art pixel, the rim
   * burning with the portal fire at `seconds` (`ratio` device pixels a CSS
   * pixel). */
  draw(c: CanvasRenderingContext2D, seconds = 0, ratio = 1) {
    if (!this.count) return;
    const gl = this.gl;
    const x0 = Math.max(0, Math.floor(this.x0) - 6), y0 = Math.max(0, Math.floor(this.y0) - 6);
    const x1 = Math.min(this.w, Math.ceil(this.x1) + 6), y1 = Math.min(this.h, Math.ceil(this.y1) + 6);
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
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquationSeparate(gl.FUNC_ADD, gl.MAX);
    gl.useProgram(this.splat);
    gl.uniform2f(gl.getUniformLocation(this.splat, "size"), this.w, this.h);
    gl.uniform1f(gl.getUniformLocation(this.splat, "scale"), this.scale);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.count * 4), gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bodies);
    gl.bufferData(gl.ARRAY_BUFFER, this.body.subarray(0, this.count), gl.STREAM_DRAW);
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
    // Eight-bit fields are too coarse to place seams.
    gl.uniform1i(gl.getUniformLocation(this.shade, "tension"), this.float ? 1 : 0);
    gl.uniform2i(gl.getUniformLocation(this.shade, "top"), this.w - 1, this.h - 1);
    gl.uniform1i(gl.getUniformLocation(this.shade, "ripples"), this.ripples);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.portalTexture());
    gl.uniform1i(gl.getUniformLocation(this.shade, "portal"), 1);
    gl.uniform3f(gl.getUniformLocation(this.shade, "lattice"), this.s, this.ox, this.oy);
    gl.uniform1f(gl.getUniformLocation(this.shade, "ratio"), ratio);
    gl.uniform1f(gl.getUniformLocation(this.shade, "seconds"), seconds);
    gl.uniform4fv(gl.getUniformLocation(this.shade, "layers"), PORTAL_LAYERS.flatMap(L => [L.dx, L.dy, L.speed, L.scale]));
    gl.uniform1fv(gl.getUniformLocation(this.shade, "layerAlpha"), PORTAL_LAYERS.map(L => L.alpha));
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(gl.getUniformLocation(this.shade, "hasWalls"), this.wallCells ? 1 : 0);
    if (this.wallCells) {
      gl.activeTexture(gl.TEXTURE2);
      if (!this.wallTexture) {
        this.wallTexture = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, this.wallTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      } else gl.bindTexture(gl.TEXTURE_2D, this.wallTexture);
      // A byte a cell, re-sent each frame: a few kilobytes.
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.wallW, this.wallH, 0, gl.RED, gl.UNSIGNED_BYTE, this.wallCells);
      gl.uniform1i(gl.getUniformLocation(this.shade, "walls"), 2);
      gl.uniform2i(gl.getUniformLocation(this.shade, "cells"), this.wallW, this.wallH);
      gl.uniform4f(gl.getUniformLocation(this.shade, "board"), this.boardAt[0], this.boardAt[1], this.boardAt[2], this.boardAt[3]);
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniform1i(gl.getUniformLocation(this.shade, "coreCount"), this.cores);
    if (this.cores) gl.uniform4fv(gl.getUniformLocation(this.shade, "cores"), this.coreData.subarray(0, this.cores * 4));
    if (this.ripples) {
      gl.uniform4fv(gl.getUniformLocation(this.shade, "rip"), this.rip.subarray(0, this.ripples * 4));
      gl.uniform2fv(gl.getUniformLocation(this.shade, "ripBand"), this.ripBand.subarray(0, this.ripples * 2));
    }
    gl.bindVertexArray(this.shadeVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
    this.ripples = 0; this.cores = 0;
    const s = this.s;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(this.canvas, x0, y0, bw, bh, this.ox + x0 * s, this.oy + y0 * s, bw * s, bh * s);
    c.restore();
    this.count = 0;
  }
}
