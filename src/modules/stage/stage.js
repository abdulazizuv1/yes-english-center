/**
 * The stage: one WebGL picture behind the whole page.
 *
 * It paints the living background, the student's photo and real glass that
 * bends whatever is behind it. One world unit is one CSS pixel at depth 0 and
 * the middle of the screen is 0,0, so anything can be put exactly where a
 * piece of the page is. The files that move things (index.js, swarm.js, acts.js)
 * only change the numbers of the objects; the stage draws them.
 *
 * @module stage/stage
 */
import { SKY_VS, SKY_FS, PHOTO_VS, PHOTO_FS, PIC_VS, PIC_FS, PIC_GRID, GLASS_VS, GLASS_FS, FAR_VS, FAR_FS, COPY_FS } from './shaders.js?v=20261228b';
import { euler, model, clamp } from './math.js?v=20261228b';

const FOV = 32;
const NONE = new Float32Array(4);
/** Is there anything of this object to draw? An object with `weld` is drawn over the rest of its layer. */
const there = (o, layer, over) => o.layer === layer && !!o.weld === over && o.alpha >= 0.004 && o.melt <= 0.995 && o.size * o.grow >= 0.5;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export const tone = (c) => (typeof c === 'string' ? rgb(c) : c);

export class Stage {
  constructor(canvas, { samples = 4, maxRatio = 1.5, ride = false } = {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    if (!gl) throw new Error('no WebGL2');
    this.canvas = canvas;
    this.gl = gl;
    this.samples = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES));
    this.maxRatio = maxRatio;
    this.quality = 1;
    this.ride = ride;                   // the canvas lies in the page and reaches past the screen (stage/index.js)
    this.pad = 0;                       // how far it does, above and below alike
    this.shift = 0;                     // how far the middle of the screen is above the middle of the drawing
    this.edge = rgb('#e9f0ff');         // there the drawing ends in the page's own colour (html in landing.css)
    this.kits = [];
    this.objects = [];
    this.pieces = null;                 // set by Swarm: { count, data, item }
    this.eye = { x: 0, y: 0 };
    this.sky = {
      top: rgb('#f7f9ff'), low: rgb('#e3ebff'),
      blobs: Array.from({ length: 6 }, () => ({ x: 0, y: 0, r: 0.5, w: 0, tone: [1, 1, 1] })),
      flare: { x: 0, y: 0, r: 0.6, w: 0 },
    };
    this.lens = { bend: 0, split: 0 };  // the whole picture through a lens, between scenes
    this.photo = { img: null, x: 0, y: 0, w: 0, h: 0, alpha: 0, fade: 0.8, light: 0.35, turnX: 0, turnY: 0, glow: rgb('#cfe0ff') };
    this.pictures = [];                 // the page's other photos, behind everything made of glass
    this.spin = 0;                      // turns the studio light
    this.panes = [];                    // frosted panes of the page: { x, y (middle), w, h, r, a, clear }
    this.hand = { x: 0, y: 0, w: 0 };   // the visitor's pointer: a light on the edges of the panes
    this.setup();
    this.resize();
  }

  /* ─────────────── WebGL plumbing ─────────────── */

  program(vs, fs) {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      p[type] = s;
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER]) || gl.getShaderInfoLog(p[gl.VERTEX_SHADER]) || 'link');
    }
    const at = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
  }

  texture(filter = this.gl.LINEAR, wrapX = this.gl.CLAMP_TO_EDGE) {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapX);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  setup() {
    const { gl } = this;
    this.skyP = this.program(SKY_VS, SKY_FS);
    this.photoP = this.program(PHOTO_VS, PHOTO_FS);
    this.picP = this.program(PIC_VS, PIC_FS);
    this.glassP = this.program(GLASS_VS, GLASS_FS);
    this.farP = this.program(FAR_VS, FAR_FS);
    this.copyP = this.program(SKY_VS, COPY_FS);
    this.none = gl.createVertexArray();
    this.main = { fbo: gl.createFramebuffer(), color: gl.createRenderbuffer(), depth: gl.createRenderbuffer() };
    this.copy = { fbo: gl.createFramebuffer(), tex: this.texture() };
    this.far = { fbo: gl.createFramebuffer(), tex: this.texture(), depth: gl.createRenderbuffer() };
    this.frost = { fbo: gl.createFramebuffer(), tex: this.texture(), w: 1, h: 1 };
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.studio = this.texture(gl.LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([150, 170, 230, 255]));
    this.photoT = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.depthT = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
    this.piecesT = this.texture(gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(12));
  }

  upload(target, source, { mip = false, premultiply = false } = {}) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
  }

  setStudio(img) { this.upload(this.studio, img); }
  setPhoto(img) { this.upload(this.photoT, img, { mip: true, premultiply: true }); this.photo.ready = true; }
  setDepth(img) { this.upload(this.depthT, img); }

  /** A photo of the page. shut: what is still covered at each side; pan: -1 top … 1 bottom. */
  addPicture(img) {
    const tex = this.texture();
    this.upload(tex, img, { mip: true });
    const o = { tex, ratio: img.naturalWidth / img.naturalHeight, x: 0, y: 0, w: 1, h: 1, r: 36, alpha: 0, shut: [0, 0, 0, 0], zoom: 1, pan: 0, wave: 0, shadow: 0.3 };
    this.pictures.push(o);
    return o;
  }

  /** Puts a file of models on the graphics card. */
  addKit(kit) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, kit.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, kit.triangles, gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    this.kits.push({ kit, vao });
    kit.vao = vao;
    kit.point = (first) => {            // each model's triangles count from its own first vertex
      gl.vertexAttribPointer(0, 3, gl.SHORT, true, 12, first * 12);
      gl.vertexAttribPointer(1, 1, gl.SHORT, false, 12, first * 12 + 6);
      gl.vertexAttribPointer(2, 3, gl.BYTE, true, 12, first * 12 + 8);
      gl.vertexAttribPointer(3, 1, gl.UNSIGNED_BYTE, true, 12, first * 12 + 11);
    };
    kit.vbo = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    gl.bindVertexArray(null);
    return kit;
  }

  /**
   * An object on the stage. Everything below may be animated.
   * size: half its longest side in pixels; layer 0 is behind the student, 1 in front.
   */
  add(kit, name, props = {}) {
    const item = kit.items[name];
    if (!item) throw new Error(`no model "${name}"`);
    const o = {
      kit, item, name,
      x: 0, y: 0, z: 0, size: 100, rx: 0, ry: 0, rz: 0, grow: 1,
      alpha: 0, melt: 0, layer: 0,
      a: rgb('#5fa2ff'), b: rgb('#a98bff'),
      bend: 1, depth: 0.35, inner: 0.42, shine: 1.25, dye: 1.5,
      parts: item.parts.map(() => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, grow: 1 })),
      ...props,
    };
    o.a = tone(o.a);
    o.b = tone(o.b);
    this.objects.push(o);
    return o;
  }

  remove(o) { this.objects = this.objects.filter((x) => x !== o); }

  /* ─────────────── size ─────────────── */

  resize() {
    const { gl, canvas } = this;
    const w = canvas.clientWidth || window.innerWidth;
    const tall = canvas.clientHeight || window.innerHeight;
    this.pad = this.ride ? -canvas.offsetTop : 0;
    const h = tall - 2 * this.pad;
    const ratio = Math.min(window.devicePixelRatio || 1, this.maxRatio) * this.quality;
    const pw = Math.max(2, Math.round(w * ratio));
    const ph = Math.max(2, Math.round(tall * ratio));
    this.w = w;
    this.h = h;
    this.tall = tall;
    this.ratio = ph / tall;
    this.dist = h / 2 / Math.tan((FOV * Math.PI) / 360);
    if (canvas.width === pw && canvas.height === ph && this.sized) return;
    this.sized = true;
    canvas.width = pw;
    canvas.height = ph;
    const rb = (r, format, samples, x = pw, y = ph) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, x, y);
    };
    rb(this.main.color, gl.RGBA8, this.samples);
    rb(this.main.depth, gl.DEPTH_COMPONENT16, this.samples);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.main.fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.main.color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.main.depth);
    gl.bindTexture(gl.TEXTURE_2D, this.copy.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, pw, ph, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.copy.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.copy.tex, 0);
    this.fw = Math.max(1, pw >> 1);
    this.fh = Math.max(1, ph >> 1);
    gl.bindTexture(gl.TEXTURE_2D, this.far.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.fw, this.fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    rb(this.far.depth, gl.DEPTH_COMPONENT16, 0, this.fw, this.fh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.far.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.far.tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.far.depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer');
    this.frost.w = Math.max(4, pw >> 2);
    this.frost.h = Math.max(4, ph >> 2);
    gl.bindTexture(gl.TEXTURE_2D, this.frost.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.frost.w, this.frost.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frost.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.frost.tex, 0);
  }

  /** The eye moves, the picture plane stays: things nearer than the page and behind it slide apart. */
  view() {
    const { w, tall, dist: D, eye } = this;
    const n = D * 0.06;
    const f = D * 6;
    const up = (2 * this.shift) / tall;
    return new Float32Array([
      2 / w, 0, 0, 0,
      0, 2 / tall, 0, 0,
      (-2 * eye.x) / (w * D), (-2 * eye.y) / (tall * D) - up / D, -(f + n) / ((f - n) * D), -1 / D,
      0, up, ((f + n) * D - 2 * f * n) / ((f - n) * D), 1,
    ]);
  }

  /** Tells a program where on the drawing the screen is: its middle and its height. */
  screen(at) {
    this.gl.uniform2f(at.uRes, this.canvas.width, this.canvas.height);
    this.gl.uniform3f(at.uScreen, this.canvas.width / 2, (this.tall / 2 + this.shift) * this.ratio, this.h * this.ratio);
  }

  /* ─────────────── drawing ─────────────── */

  bind(unit, tex, loc) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(loc, unit);
  }

  resolve() {
    const { gl, canvas } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.main.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.copy.fbo);
    gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  /** Runs `each` over the models of a layer, one call per moving part. over: only the word that lies on its own pieces. */
  meshes(layer, prog, over, each) {
    const { gl } = this;
    const { at } = prog;
    gl.uniform1f(at.uSwarm, 0);
    for (const o of this.objects) {
      if (!there(o, layer, over)) continue;
      gl.bindVertexArray(o.kit.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, o.kit.vbo);
      o.kit.point(o.item.first);
      const q = euler(o.rx, o.ry, o.rz);
      const s = o.size * o.grow;
      const whole = model(q, o.x, o.y, o.z, s);
      each?.(o);
      gl.uniform1f(at.uSize, s);
      o.item.parts.forEach((part, i) => {
        const p = o.parts[i];
        if (p.grow < 0.004) return;
        const moved = p.x || p.y || p.z || p.rx || p.ry || p.rz || p.grow !== 1;
        gl.uniformMatrix4fv(at.uModel, false, moved ? partModel(whole, p, o.item.pivots?.[i]) : whole);
        gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_SHORT, part.start * 2);
      });
    }
    const sw = this.pieces;
    if (sw && !over && sw.shown[layer]) {
      gl.bindVertexArray(sw.kit.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, sw.kit.vbo);
      sw.kit.point(sw.item.first);
      gl.uniform1f(at.uSwarm, 1);
      gl.uniform1f(at.uLayer, layer);
      each?.(sw.look);
      gl.drawElements(gl.TRIANGLES, sw.item.count, gl.UNSIGNED_SHORT, sw.item.start * 2);
    }
    gl.bindVertexArray(null);
  }

  glass(layer, view) {
    const plain = this.pieces?.shown[layer] || this.objects.some((o) => there(o, layer, false));
    const over = this.objects.some((o) => there(o, layer, true));
    if (!plain && !over) return;
    this.resolve();
    if (plain) this.pass(layer, view, false, true);
    if (over) this.pass(layer, view, true, !plain);
  }

  pass(layer, view, over, first) {
    const { gl, canvas } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.far.fbo);
    gl.viewport(0, 0, this.fw, this.fh);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.farP.p);
    gl.uniformMatrix4fv(this.farP.at.uView, false, view);
    this.bind(3, this.piecesT, this.farP.at.uPieces);
    this.meshes(layer, this.farP, over);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.main.fbo);
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (first) gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.cullFace(gl.BACK);
    if (over) {                          // a little nearer than its pieces, so it covers those that are home
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(0, -26);
    }
    const { p, at } = this.glassP;
    gl.useProgram(p);
    gl.uniformMatrix4fv(at.uView, false, view);
    gl.uniform2f(at.uRes, canvas.width, canvas.height);
    gl.uniform3f(at.uEye, this.eye.x, this.eye.y, this.dist);
    gl.uniform1f(at.uPx, this.ratio);
    gl.uniform1f(at.uSpin, this.spin);
    this.bind(0, this.copy.tex, at.uScene);
    this.bind(1, this.far.tex, at.uFar);
    this.bind(2, this.studio, at.uStudio);
    this.bind(3, this.piecesT, at.uPieces);
    this.meshes(layer, this.glassP, over, (o) => {
      gl.uniform3fv(at.uToneA, o.a);
      gl.uniform3fv(at.uToneB, o.b);
      gl.uniform1f(at.uAlpha, o.alpha);
      gl.uniform1f(at.uDepth, o.depth * 100);
      gl.uniform1f(at.uBend, o.bend);
      gl.uniform1f(at.uInner, o.inner);
      gl.uniform1f(at.uShine, o.shine);
      gl.uniform1f(at.uMelt, o.melt);
      gl.uniform1f(at.uDye, o.dye);
      gl.uniform4fv(at.uWeld, o.weld || NONE);
      gl.uniform1i(at.uLooseN, o.looseN || 0);
      if (o.looseN) gl.uniform4fv(at.uLoose, o.loose.subarray(0, o.looseN * 4));
    });
    if (over) {
      gl.disable(gl.BLEND);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
  }

  render() {
    const { gl, canvas, sky, photo } = this;
    if (gl.isContextLost()) return;
    const view = this.view();
    if (this.pieces) {
      gl.bindTexture(gl.TEXTURE_2D, this.piecesT);
      if (this.piecesT.count !== this.pieces.count) {
        this.piecesT.count = this.pieces.count;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 3, this.pieces.count, 0, gl.RGBA, gl.FLOAT, this.pieces.data);
      } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 3, this.pieces.count, gl.RGBA, gl.FLOAT, this.pieces.data);
    }

    // the sky
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.main.fbo);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.none);
    let { p, at } = this.skyP;
    gl.useProgram(p);
    this.screen(at);
    gl.uniform4f(at.uEdge, ...this.edge, this.pad * this.ratio * 0.45);
    gl.uniform3fv(at.uTop, sky.top);
    gl.uniform3fv(at.uLow, sky.low);
    gl.uniform4fv(at.uBlob, sky.blobs.flatMap((b) => [b.x, b.y, Math.max(b.r, 0.01), b.w]));
    gl.uniform3fv(at.uTone, sky.blobs.flatMap((b) => b.tone));
    gl.uniform4f(at.uFlare, sky.flare.x, sky.flare.y, Math.max(sky.flare.r, 0.01), sky.flare.w);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    if (this.pictures.some((q) => q.alpha > 0.004)) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      ({ p, at } = this.picP);
      gl.useProgram(p);
      gl.uniformMatrix4fv(at.uView, false, view);
      for (const q of this.pictures) {
        if (q.alpha <= 0.004) continue;
        const box = q.w / q.h;
        const sx = Math.min(1, box / q.ratio) / q.zoom;
        const sy = Math.min(1, q.ratio / box) / q.zoom;
        gl.uniform4f(at.uRect, q.x, q.y, q.w / 2, q.h / 2);
        gl.uniform1f(at.uWave, q.wave);
        gl.uniform4f(at.uShut, ...q.shut);
        gl.uniform4f(at.uCover, sx, sy, 0, (q.pan * (1 - sy)) / 2);
        gl.uniform4f(at.uCut, q.r, q.alpha, this.ratio, q.shadow);
        this.bind(0, q.tex, at.uPic);
        gl.drawArrays(gl.TRIANGLES, 0, PIC_GRID * PIC_GRID * 6);
      }
      gl.disable(gl.BLEND);
    }

    this.glass(0, view);

    if (photo.ready && photo.alpha > 0.004) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.main.fbo);
      gl.bindVertexArray(this.none);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      ({ p, at } = this.photoP);
      gl.useProgram(p);
      gl.uniform4f(at.uRect, photo.x / (this.w / 2), (photo.y + this.shift) / (this.tall / 2), photo.w / this.w, photo.h / this.tall);
      gl.uniform2f(at.uTurn, photo.turnX, photo.turnY);
      gl.uniform1f(at.uAlpha, photo.alpha);
      gl.uniform1f(at.uFade, photo.fade);
      gl.uniform1f(at.uLight, photo.light);
      gl.uniform3fv(at.uGlow, photo.glow);
      this.bind(0, this.photoT, at.uPhoto);
      this.bind(1, this.depthT, at.uDepth);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
    }

    this.glass(1, view);

    this.resolve();
    const panes = this.panes.slice(0, 8);
    if (panes.length) {                 // a small soft copy of the picture for the frosted panes
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.copy.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.frost.fbo);
      gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, this.frost.w, this.frost.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, this.frost.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindVertexArray(this.none);
    ({ p, at } = this.copyP);
    gl.useProgram(p);
    gl.uniform1f(at.uPx, this.ratio);
    gl.uniform1i(at.uPanes, panes.length);
    if (panes.length) {
      const R = this.ratio;
      gl.uniform4fv(at.uPane, panes.flatMap((q) => [q.x * R, canvas.height - q.y * R, (q.w / 2) * R, (q.h / 2) * R]));
      gl.uniform3f(at.uHand, this.hand.x * R, canvas.height - this.hand.y * R, this.hand.w);
      gl.uniform3fv(at.uCorner, panes.flatMap((q) => [Math.min(q.r, q.w / 2, q.h / 2) * R, q.a, (q.clear || 0) * R]));
    }
    this.bind(1, this.frost.tex, at.uFrost);
    this.screen(at);
    gl.uniform1f(at.uBendAll, this.lens.bend);
    gl.uniform1f(at.uSplit, this.lens.split);
    this.bind(0, this.copy.tex, at.uScene);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** A part moved, turned around its own pivot, inside the whole object. */
function partModel(whole, p, pivot = [0, 0, 0]) {
  const q = euler(p.rx, p.ry, p.rz);
  const g = clamp(p.grow, 0, 4);
  const m = model(q, 0, 0, 0, g);
  // T(pivot + move) · R · S · T(-pivot)
  const [a, b, c] = pivot;
  m[12] = pivot[0] + p.x - (m[0] * a + m[4] * b + m[8] * c);
  m[13] = pivot[1] + p.y - (m[1] * a + m[5] * b + m[9] * c);
  m[14] = pivot[2] + p.z - (m[2] * a + m[6] * b + m[10] * c);
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    for (let r = 0; r < 4; r++) {
      o[i * 4 + r] = whole[r] * m[i * 4] + whole[4 + r] * m[i * 4 + 1] + whole[8 + r] * m[i * 4 + 2] + whole[12 + r] * m[i * 4 + 3];
    }
  }
  return o;
}
