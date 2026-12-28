/**
 * The three pictures the stage is made of: the aurora behind the page, the
 * student's photo standing in it, and the glass.
 *
 * @module stage/shaders
 */

const HEAD = `#version 300 es
precision highp float;
`;

/* ─────────────── the living background ─────────────── */

export const SKY_VS = `${HEAD}
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

export const SKY_FS = `${HEAD}
uniform vec2 uRes;
uniform vec3 uScreen;           // the middle of the screen and its height, in drawing pixels
uniform vec4 uEdge;             // the page's own colour, and how many of the last pixels above and below turn into it
uniform vec3 uTop, uLow;
uniform vec4 uBlob[6];          // x, y (screen heights from the centre), size, strength
uniform vec3 uTone[6];
uniform vec4 uFlare;            // x, y, size, strength of the light burst between scenes
out vec4 o;
float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main(){
  vec2 p = (gl_FragCoord.xy - uScreen.xy) / uScreen.z;
  vec3 c = mix(uLow, uTop, smoothstep(-.62, .62, p.y + p.x * .18));
  for (int i = 0; i < 6; i++){
    vec2 d = (p - uBlob[i].xy) / uBlob[i].z;
    c = mix(c, uTone[i], uBlob[i].w * exp(-dot(d, d)));
  }
  vec2 f = (p - uFlare.xy) / uFlare.z;
  c = mix(c, vec3(1.), clamp(uFlare.w * exp(-dot(f, f)), 0., 1.));
  if (uEdge.w > 0.) c = mix(uEdge.rgb, c, smoothstep(0., uEdge.w, min(gl_FragCoord.y, uRes.y - gl_FragCoord.y)));
  o = vec4(c + (grain(gl_FragCoord.xy) - .5) / 160., 1.);
}`;

/* ─────────────── the student ─────────────── */

export const PHOTO_VS = `${HEAD}
uniform vec4 uRect;             // centre and half size, clip space
out vec2 vUv;
void main(){
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUv = vec2(q.x, 1. - q.y);
  gl_Position = vec4(uRect.xy + (q * 2. - 1.) * uRect.zw, 0., 1.);
}`;

export const PHOTO_FS = `${HEAD}
uniform sampler2D uPhoto, uDepth;
uniform vec2 uTurn;             // the pointer turns her a little (depth map)
uniform float uAlpha, uFade, uLight;
uniform vec3 uGlow;
in vec2 vUv;
out vec4 o;
void main(){
  vec2 uv = vUv;
  for (int i = 0; i < 3; i++) uv = vUv - uTurn * (texture(uDepth, uv).r - .5);
  vec4 c = texture(uPhoto, uv);
  float edge = texture(uPhoto, uv + vec2(.006, -.004)).a * texture(uPhoto, uv + vec2(-.006, -.004)).a;
  c.rgb = mix(c.rgb, uGlow * c.a, (1. - edge) * uLight);          // the room's light catches her outline
  float a = uAlpha * (1. - smoothstep(uFade, 1., vUv.y));
  o = c * a;
}`;

/* ─────────────── the page's other photos ───────────────
   They stand in the picture so that the glass in front of them bends them. */

export const PIC_GRID = 14;     // squares a side: enough for a soft bend

export const PIC_VS = `${HEAD}
uniform mat4 uView;
uniform vec4 uRect;             // middle and half size, page pixels
uniform float uWave;            // the sheet bends as the page flies past
out vec2 vAt;
const float ROOM = 110.;        // space around it for the shadow
void main(){
  int cell = gl_VertexID / 6, k = gl_VertexID % 6;
  vec2 q = (vec2(cell % ${PIC_GRID}, cell / ${PIC_GRID}) + vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5)) / ${PIC_GRID}. * 2. - 1.;
  vAt = q * (uRect.zw + ROOM);
  vec2 u = vAt / uRect.zw;
  vec3 w = vec3(uRect.xy + vAt, 0.);
  w.y += uWave * uRect.z * (u.x * u.x - .4);
  w.z -= abs(uWave) * uRect.z * 1.6 * (u.y * u.y);
  gl_Position = uView * vec4(w, 1.);
}`;

export const PIC_FS = `${HEAD}
uniform sampler2D uPic;
uniform vec4 uRect;
uniform vec4 uShut;             // still covered at the top, right, bottom, left, page pixels
uniform vec4 uCover;            // part of the photo that shows: size, shift
uniform vec4 uCut;              // corner, strength, drawing pixels in a page pixel, shadow
in vec2 vAt;
out vec4 o;
float slab(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
void main(){
  vec2 lo = -uRect.zw + uShut.wz, hi = uRect.zw - uShut.yx;
  vec2 m = (lo + hi) * .5, b = max((hi - lo) * .5, vec2(1.));
  float r = min(uCut.x, min(b.x, b.y)), d = slab(vAt - m, b, r);
  float inside = smoothstep(.7, -.7, d * uCut.z);
  float shade = uCut.w * smoothstep(74., -40., slab(vAt - m + vec2(0., 30.), max(b - 14., 1.), r));
  vec2 uv = vAt / uRect.zw * .5;
  uv = vec2(uv.x, -uv.y) * uCover.xy + .5 + uCover.zw;
  vec3 c = texture(uPic, uv).rgb;
  c = mix(c, vec3(1.), .5 * smoothstep(1.6, .2, abs(d + 1.2)));     // the lit edge of the plate
  o = mix(vec4(vec3(.12, .16, .45) * shade, shade), vec4(c, 1.), inside) * uCut.y;
}`;

/* ─────────────── the glass ─────────────── */

const PLACE = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aPart;
layout(location = 2) in vec3 aNormal;
layout(location = 3) in float aThick;
uniform mat4 uView;             // camera and projection in one
uniform mat4 uModel;
uniform sampler2D uPieces;      // three texels a piece: place + size, turn, tone + alpha
uniform float uSwarm, uLayer, uSize;
vec3 turn(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void place(out vec3 world, out vec3 normal, out vec3 tone, out bool hidden){
  hidden = false;
  if (uSwarm > .5){
    int k = int(aPart + .5);
    vec4 a = texelFetch(uPieces, ivec2(0, k), 0), q = texelFetch(uPieces, ivec2(1, k), 0), t = texelFetch(uPieces, ivec2(2, k), 0);
    world = a.xyz + turn(q, aPos) * a.w;
    normal = turn(q, aNormal);
    tone = vec3(t.x, t.y, a.w);
    hidden = t.y < .004 || (uLayer > .5) != (t.z > .5);
  } else {
    world = (uModel * vec4(aPos, 1.)).xyz;
    normal = normalize(mat3(uModel) * aNormal);
    tone = vec3(aPos.x * .5 + .5, 1., uSize);
  }
}`;

/* centroid: at an outline the middle of a pixel can lie outside the triangle, and
   a normal guessed out there shows as a row of bright dots along the edge */
export const GLASS_VS = `${HEAD}${PLACE}
centroid out vec3 vWorld, vNormal, vTone, vOwn;
centroid out float vThick;
void main(){
  bool hidden;
  place(vWorld, vNormal, vTone, hidden);
  vOwn = aPos;
  vThick = aThick;
  gl_Position = hidden ? vec4(2., 2., 2., 1.) : uView * vec4(vWorld, 1.);
}`;

/* the far side of the glass: only which way it faces */
export const FAR_VS = `${HEAD}${PLACE}
out vec3 vNormal;
void main(){
  vec3 w, t; bool hidden;
  place(w, vNormal, t, hidden);
  gl_Position = hidden ? vec4(2., 2., 2., 1.) : uView * vec4(w, 1.);
}`;
export const FAR_FS = `${HEAD}
in vec3 vNormal;
out vec4 o;
void main(){ o = vec4(normalize(vNormal) * .5 + .5, 1.); }`;

/** The seam runs through the word along this line of its own space (-1…1), slanted like its letters. */
export const SEAM = [0.465, 0.175];

export const GLASS_FS = `${HEAD}
const vec2 SEAM = vec2(${SEAM.join(', ')});
uniform sampler2D uScene, uFar, uStudio;
uniform vec2 uRes;              // the drawing's size
uniform vec3 uEye;
uniform vec3 uToneA, uToneB;    // what the glass lets through at its two ends
uniform float uPx, uAlpha, uDepth, uBend, uInner, uShine, uSpin, uMelt, uDye;
uniform vec4 uWeld;             // the word growing together: where the seam is, its width, its light; w = 1 for that word
uniform vec4 uLoose[60];        // pieces out of their places: middle, reach², how far
uniform int uLooseN;
centroid in vec3 vWorld, vNormal, vTone, vOwn;
centroid in float vThick;
out vec4 o;

vec3 studio(vec3 d){
  vec3 s = textureLod(uStudio, vec2(atan(d.x, d.z) * .15915494 + .5 + uSpin, acos(clamp(d.y, -1., 1.)) * .31830989), 0.).rgb;
  return 4. * s * s;
}
vec3 through(vec3 v, vec3 n, vec3 b, float ior){
  vec3 inside = refract(-v, n, 1. / ior);
  vec3 back = refract(inside, -b, ior);
  return dot(back, back) < .01 ? reflect(inside, -b) : back;
}
float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main(){
  float rim = 0.;
  if (uMelt > .001){                                   // growing out of the light, or going back into it
    float m = noise(vOwn * 3.2) * .75 + noise(vOwn * 8.) * .25 - uMelt * 1.12 + .06;
    if (m < 0.) discard;
    rim = smoothstep(.09, 0., m);
  }
  vec3 n = normalize(vNormal), v = normalize(uEye - vWorld);
  float face = dot(n, v);
  if (face < .0){ n = normalize(n - v * face * 1.02); face = max(dot(n, v), .001); }
  vec2 at = gl_FragCoord.xy / uRes;
  vec4 f = texture(uFar, at);                          // the far side, softened where it ends
  vec3 b = normalize(mix(-n, f.xyz * 2. - f.a, f.a) + v * -.001);

  vec3 dr = through(v, n, b, 1.33), dg = through(v, n, b, 1.40), db = through(v, n, b, 1.49);
  float reach = uBend * (vTone.z * vThick * .9 + uDepth) * uPx;
  vec2 k = reach / uRes;
  vec3 behind = vec3(texture(uScene, at + dr.xy * k).r, texture(uScene, at + dg.xy * k).g, texture(uScene, at + db.xy * k).b);
  vec3 room = vec3(studio(dr).r, studio(dg).g, studio(db).b);

  vec3 tone = mix(uToneA, uToneB, smoothstep(.0, 1., vTone.x));
  float path = clamp(vThick * uDye / max(dot(-refract(-v, n, .7), n), .4), 0., 1.05);
  vec3 dye = pow(tone, vec3(.16 + path));                 // colour gathers where the glass is thick

  float fresnel = .06 + .94 * pow(1. - face, 4.2);
  vec3 mirror = studio(reflect(-v, n));
  vec3 c = mix(behind, min(room, 1.6) * .7, uInner) * dye;
  c += tone * path * (.10 + .16 * max(n.y, 0.));           // light that stays inside the glass
  c += mirror * fresnel * uShine;
  c += pow(max(mirror - 1.9, 0.), vec3(1.2)) * .16 * uShine;   // the softboxes themselves stay crisp
  c = mix(c, vec3(1.), rim * .9);
  float a = uAlpha * vTone.y;
  if (uWeld.w > .5){                                   // it lies over its own pieces and shows only behind the seam
    float s = dot(vOwn.xy, SEAM) + .5 + (noise(vOwn * 6.) - .5) * .05;
    float d = (uWeld.x - s) / uWeld.y;
    float hot = exp(-d * d * 2.2) * uWeld.z;
    a *= smoothstep(-.55, .55, d);
    for (int i = 0; i < uLooseN; i++){                 // nor where a piece has left its place
      vec2 q = vOwn.xy - uLoose[i].xy;
      a *= 1. - uLoose[i].w * smoothstep(uLoose[i].z, uLoose[i].z * .4, dot(q, q));
    }
    o = vec4(mix(c, vec3(1.), hot * .8), max(a, hot * .9));
    return;
  }
  o = vec4(mix(texture(uScene, at).rgb, c, a), 1.);
}`;

/* ─────────────── onto the screen ─────────────── */

export const COPY_FS = `${HEAD}
uniform sampler2D uScene, uFrost;
uniform vec2 uRes;
uniform vec3 uScreen;            // the middle of the screen and its height
uniform float uPx;               // canvas pixels in one pixel of the page
uniform float uBendAll, uSplit;  // a lens over everything, for the moments between scenes
uniform int uPanes;              // the page's own panes of frosted glass
uniform vec4 uPane[8];           // middle and half size
uniform vec3 uHand;              // the visitor's pointer and how bright its light is
uniform vec3 uCorner[8];         // corner radius, strength, how far down the pane is clear
out vec4 o;
float slab(vec2 p, vec2 b, float r){
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 c;
  if (uBendAll == 0. && uSplit == 0.) c = texture(uScene, uv).rgb;
  else {
    vec2 m = gl_FragCoord.xy - uScreen.xy, d = m / uScreen.z;
    vec2 k = m / uRes * dot(d, d);
    vec2 a = uv - k * uBendAll;
    c = vec3(texture(uScene, a - k * uSplit).r, texture(uScene, a).g, texture(uScene, a + k * uSplit).b);
  }
  for (int i = 0; i < uPanes; i++){
    vec2 p = gl_FragCoord.xy - uPane[i].xy, b = uPane[i].zw;
    if (abs(p.x) > b.x + 2. || abs(p.y) > b.y + 2.) continue;
    float r = uCorner[i].x, d = slab(p, b, r);
    float m = smoothstep(.7, -.7, d) * uCorner[i].y;
    if (m <= 0.) continue;
    // the rim is a rounded edge of thick glass: it bends what is behind it
    float w = 17. * uPx, rim = smoothstep(-w, 0., d);
    vec2 n = normalize(vec2(slab(p + vec2(1., 0.), b, r) - d, slab(p + vec2(0., 1.), b, r) - d) + 1e-5);
    vec2 at = gl_FragCoord.xy - n * rim * rim * w * 2.4;
    float milk = uCorner[i].z > 0. ? smoothstep(-12., 22., (b.y - p.y - uCorner[i].z) / uPx) : 1.;
    vec3 f = vec3(0.);
    if (milk > 0.){
      float R = mix(25., 5., rim) * uPx;
      for (int k = 0; k < 12; k++){
        float t = float(k) * 2.39996, q = sqrt((float(k) + .5) / 12.) * R;
        f += textureLod(uFrost, (at + vec2(cos(t), sin(t)) * q) / uRes, mix(1.6, 0., rim)).rgb;
      }
      f /= 12.;
      f = mix(vec3(dot(f, vec3(.3, .59, .11))), f, 1.28);
    }
    if (milk < 1.) f = mix(texture(uScene, at / uRes).rgb, f, milk);     // the glass object in it stays sharp
    f += pow(rim, 5.) * (max(dot(n, vec2(-.45, .89)), 0.) * .5 + max(dot(n, vec2(.45, -.89)), 0.) * .18);
    vec2 e = (gl_FragCoord.xy - uHand.xy) / (210. * uPx);
    f += uHand.z * exp(-dot(e, e)) * (pow(rim, 2.4) * .75 + .05);
    c = mix(c, f, m);
  }
  o = vec4(c, 1.);
}`;
