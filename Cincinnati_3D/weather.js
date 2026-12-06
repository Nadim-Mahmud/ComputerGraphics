// weather.js — Level 4: the interactive weather show.
//
//   - The sun moves on its own from dawn to night (then the moon), and the
//     lighting and city lights follow it. Stop/Start pauses it; Restart goes back to dawn.
//   - Click the city: lightning strikes the tallest building.
//   - Rain on/off: falling rain, overcast light, roads slowly turn to wet mud.
//
// main.js owns the city shader (shaders/weather.frag); this file keeps the
// weather state, computes the light values for it, and draws the rain and
// the lightning bolt.

import { createProgram, getUniforms } from './helpers.js';

const { vec3 } = glMatrix;

// Top of the Great American Tower, the tallest building, in the model's
// normalized space: (obj - (0, 10.9, -10)) * 0.01, roof at obj y = 22.2.
export const TALLEST_BUILDING_TOP = [0.135, 0.113, -0.215];

const SUN_DISTANCE = 1.7;                        // how far from the center the sun/moon discs are drawn
const SUN_MAX_ELEVATION = (45 * Math.PI) / 180;  // height of the sun at noon
const START_HOUR = 5.5;
const RAIN_DROPS = 4000;
const RAIN_FADE_SECONDS = 2;    // rain fades in/out over this long
const WET_SECONDS = 6;          // time to get fully wet...
const DRY_SECONDS = 12;         // ...and to dry again

const AMBIENT_NIGHT = [0.06, 0.07, 0.12];
const AMBIENT_DAY = [0.3, 0.33, 0.4];
const SUN_HIGH = [1.0, 0.96, 0.88];
const SUN_LOW = [1.0, 0.5, 0.22];
const MOONLIGHT = [0.12, 0.15, 0.22];

export class Weather {
  /** sources: { rainVert, rainFrag, boltVert, boltFrag } shader texts. */
  constructor(gl, sources) {
    this.gl = gl;

    this.rainProgram = createProgram(gl, sources.rainVert, sources.rainFrag);
    this.rainUniforms = getUniforms(gl, this.rainProgram, ['uView', 'uProjection', 'uTime', 'uAmount']);
    this.rainVao = this._createRain();

    this.boltProgram = createProgram(gl, sources.boltVert, sources.boltFrag);
    this.boltUniforms = getUniforms(gl, this.boltProgram, ['uView', 'uProjection', 'uAlpha']);
    this.boltVao = gl.createVertexArray();
    this.boltBuffer = gl.createBuffer();
    gl.bindVertexArray(this.boltVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.boltBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);  // position
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12); // across
    gl.bindVertexArray(null);

    this.dayLengthSeconds = 60;
    this.reset();
  }

  reset() {
    this.hour = START_HOUR;
    this.paused = false;   // Stop/Start button: freezes the clock
    this.raining = false;
    this.rainAmount = 0;   // 0..1, eases toward raining ? 1 : 0
    this.wetness = 0;      // 0..1, rises while raining, dries afterwards
    this.strikeTime = -Infinity;
    this.boltPaths = null;
  }

  setRaining(on) {
    this.raining = on;
  }

  /** Lightning hits the tallest building now. */
  strike(timeSeconds) {
    this.strikeTime = timeSeconds;
    this.boltPaths = makeBolt(TALLEST_BUILDING_TOP);
  }

  /** Advance the clock, the rain and the wetness. */
  update(dt) {
    // One cycle = dayLengthSeconds. Daytime (5:00 -> 20:00) gets 80% of it,
    // night (20:00 -> 5:00) goes by faster.
    const daySpeed = 15 / (0.8 * this.dayLengthSeconds);  // hours per second
    const nightSpeed = 9 / (0.2 * this.dayLengthSeconds);
    const isDay = this.hour >= 5 && this.hour < 20;
    if (!this.paused) this.hour = (this.hour + dt * (isDay ? daySpeed : nightSpeed)) % 24;

    const rainTarget = this.raining ? 1 : 0;
    this.rainAmount = approach(this.rainAmount, rainTarget, dt / RAIN_FADE_SECONDS);
    this.wetness = this.raining
      ? Math.min(1, this.wetness + dt / WET_SECONDS)
      : Math.max(0, this.wetness - dt / DRY_SECONDS);
  }

  /** Everything the city shaders need for this moment. */
  getLighting(timeSeconds) {
    const strikeAge = timeSeconds - this.strikeTime;
    const flash = flashCurve(strikeAge);
    const rain = this.rainAmount;

    // Sun path: rises in the east (+x) at 6:00, crosses the southern sky (+z), sets in the west.
    const angle = ((this.hour - 6) / 12) * Math.PI;
    const up = Math.sin(angle);
    const sunDir = [Math.cos(angle), up * Math.sin(SUN_MAX_ELEVATION), up * Math.cos(SUN_MAX_ELEVATION)];
    const moonDir = sunDir.map((c) => -c); // the moon is on the opposite side
    const elevation = sunDir[1];

    const daylight = smoothstep(-0.05, 0.15, elevation); // 0 night .. 1 day
    const lowSun = 1 - smoothstep(0.0, 0.45, elevation); // 1 near the horizon
    const overcast = 1 - 0.65 * rain;

    // Light from the sun by day, the moon by night. Both are ~0 at the horizon,
    // so switching from one to the other is invisible.
    const sunIsUp = elevation > 0;
    const lightDirection = sunIsUp ? sunDir : moonDir;
    const lightColor = sunIsUp
      ? scale(mix(SUN_HIGH, SUN_LOW, lowSun), daylight * overcast)
      : scale(MOONLIGHT, smoothstep(0, 0.2, moonDir[1]) * overcast);

    let ambient = mix(AMBIENT_NIGHT, AMBIENT_DAY, daylight);
    ambient = mix(ambient, scale([1, 1, 1], luminance(ambient)), rain * 0.6); // gray when raining
    ambient = add(ambient, scale([0.25, 0.28, 0.35], flash));                // lightning flash

    // Windows and street lights: on from dusk to dawn, and partly on in a storm.
    const night = Math.max(1 - smoothstep(0.0, 0.2, elevation), rain * 0.35);

    const discs = [];
    if (sunDir[1] > -0.1) {
      discs.push({ position: scale(sunDir, SUN_DISTANCE),
                   color: scale(mix([1.0, 0.85, 0.4], [1.0, 0.45, 0.15], lowSun), 1 - 0.5 * rain), size: 70 });
    }
    if (moonDir[1] > -0.1) {
      discs.push({ position: scale(moonDir, SUN_DISTANCE), color: scale([0.85, 0.9, 1.0], 1 - 0.5 * rain), size: 40 });
    }

    return {
      sunDirection: lightDirection, sunColor: lightColor, ambientColor: ambient, discs,
      night, wetness: this.wetness, flash, strikeAge: Math.min(strikeAge, 1000),
    };
  }

  /** Draw the rain and the lightning bolt over the city. */
  drawEffects(view, projection, cameraPosition, timeSeconds) {
    const gl = this.gl;
    gl.enable(gl.BLEND);
    gl.depthMask(false); // see-through effects: test depth, don't write it

    if (this.rainAmount > 0.001) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.rainProgram);
      gl.uniformMatrix4fv(this.rainUniforms.uView, false, view);
      gl.uniformMatrix4fv(this.rainUniforms.uProjection, false, projection);
      gl.uniform1f(this.rainUniforms.uTime, timeSeconds % 1000);
      gl.uniform1f(this.rainUniforms.uAmount, this.rainAmount);
      gl.bindVertexArray(this.rainVao);
      gl.drawArrays(gl.LINES, 0, RAIN_DROPS * 2);
    }

    const alpha = Math.min(1, flashCurve(timeSeconds - this.strikeTime) * 1.3);
    if (this.boltPaths && alpha > 0.02) {
      const vertices = buildBoltRibbons(this.boltPaths, cameraPosition);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE); // additive: glows brighter where it overlaps
      gl.useProgram(this.boltProgram);
      gl.uniformMatrix4fv(this.boltUniforms.uView, false, view);
      gl.uniformMatrix4fv(this.boltUniforms.uProjection, false, projection);
      gl.uniform1f(this.boltUniforms.uAlpha, alpha);
      gl.bindVertexArray(this.boltVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.boltBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    }

    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** Random drop positions over the city; the shader animates the fall. */
  _createRain() {
    const gl = this.gl;
    const drops = new Float32Array(RAIN_DROPS * 2 * 3);
    const ends = new Float32Array(RAIN_DROPS * 2);
    for (let i = 0; i < RAIN_DROPS; i++) {
      const x = Math.random() * 2 - 1;
      const phase = Math.random();
      const z = Math.random() * 1.8 - 0.9;
      drops.set([x, phase, z, x, phase, z], i * 6); // both ends share the drop's data
      ends[i * 2 + 1] = 1;
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const [location, data, size] of [[0, drops, 3], [1, ends, 1]]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return vao;
  }
}

// --- Lightning -----------------------------------------------------------------

/**
 * Brightness of the lightning `age` seconds after the strike:
 * a flash, a short dark gap, a second flash, then a fade.
 */
function flashCurve(age) {
  if (age < 0) return 0;
  if (age < 0.06) return 1;
  if (age < 0.12) return 0.15;
  if (age < 0.2) return 0.9;
  return 0.9 * Math.exp(-(age - 0.2) * 6);
}

/** A jagged path from the clouds down to `target`, plus a couple of branches. */
function makeBolt(target) {
  const start = [target[0] + (Math.random() - 0.5) * 0.4, 1.0, target[2] + (Math.random() - 0.5) * 0.4];
  const main = jaggedPath(start, target, 16, 0.08);
  const paths = [{ points: main, width: 0.012 }];
  for (let b = 0; b < 2; b++) {
    const from = main[3 + Math.floor(Math.random() * 7)];
    const to = [from[0] + (Math.random() - 0.5) * 0.35, from[1] - 0.15 - Math.random() * 0.2,
                from[2] + (Math.random() - 0.5) * 0.35];
    paths.push({ points: jaggedPath(from, to, 6, 0.04), width: 0.006 });
  }
  return paths;
}

function jaggedPath(from, to, segments, jitter) {
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = from.map((f, k) => f + (to[k] - f) * t);
    if (i > 0 && i < segments) {
      const amount = jitter * (1 - 0.6 * t); // calmer near the target
      p[0] += (Math.random() - 0.5) * amount;
      p[2] += (Math.random() - 0.5) * amount;
    }
    points.push(p);
  }
  return points;
}

/**
 * Turn each bolt segment into a flat ribbon (2 triangles) turned toward the
 * camera, so the bolt has width from any angle. Layout per vertex: x, y, z, across.
 */
function buildBoltRibbons(paths, cameraPosition) {
  const out = [];
  for (const { points, width } of paths) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      const along = vec3.subtract(vec3.create(), b, a);
      const toCamera = vec3.subtract(vec3.create(), cameraPosition, a);
      const side = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), along, toCamera));
      vec3.scale(side, side, width);
      const aL = [a[0] - side[0], a[1] - side[1], a[2] - side[2], -1];
      const aR = [a[0] + side[0], a[1] + side[1], a[2] + side[2], 1];
      const bL = [b[0] - side[0], b[1] - side[1], b[2] - side[2], -1];
      const bR = [b[0] + side[0], b[1] + side[1], b[2] + side[2], 1];
      out.push(...aL, ...aR, ...bL, ...bR, ...bL, ...aR);
    }
  }
  return new Float32Array(out);
}

// --- Small math helpers ---------------------------------------------------------

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
const mix = (a, b, t) => a.map((ai, i) => ai + (b[i] - ai) * t);
const scale = (a, k) => a.map((ai) => ai * k);
const add = (a, b) => a.map((ai, i) => ai + b[i]);
const luminance = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const approach = (value, target, step) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

/** 13.5 -> "1:30 PM" */
export function formatHour(hour) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
