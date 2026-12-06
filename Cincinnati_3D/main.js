// main.js — STUDENT FILE. Loads a model and its texture, then draws it every frame.
//
// Read this file top to bottom: main() runs the startup steps in order,
// loadModel() shows how we wait for files, and render() draws one frame.

import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, getUniforms, createAttributeBuffer, createIndexBuffer, createTexture,
  OrbitCamera,
} from './helpers.js';
import { Weather, formatHour, TALLEST_BUILDING_TOP } from './weather.js';

const { mat3, mat4, vec3 } = glMatrix;

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------

// The model to show. loadModel() looks it up by name.
const MODELS = {
  cincinnati: { obj: 'models/cincinnati/cincinnati.obj', texture: 'models/cincinnati/texture.png' },
};

// Must match the layout(location = N) numbers in shaders/basic.vert.
const ATTRIB = { position: 0, normal: 1, texCoord: 2, barycentric: 3, triUV01: 4, triUV2: 5 };

// --- Shader modes --------------------------------------------------------------
// Every mode uses shaders/basic.vert with its own fragment shader. All of them
// are compiled once at load; render() just calls gl.useProgram() on the one
// picked in the "Shader" dropdown (index.html).
//
// `uniforms` lists the EXTRA uniforms each fragment shader expects, on top of
// SHARED_UNIFORMS. `setUniforms` sends them from the panel controls; read the
// header comment of each .frag file for what they mean.
const SHARED_UNIFORMS = [
  'uModel', 'uView', 'uProjection', 'uNormalMatrix',
  'uTexture', 'uHasTexture', 'uFallbackColor', 'uTime',
  'uCameraPosition', 'uAmbientColor', 'uSunDirection', 'uSunColor',
  'uShininess', 'uSpecular',
];

const SHADER_MODES = {
  weather: {
    fragment: 'shaders/weather.frag',
    uniforms: ['uNight', 'uWetness', 'uStrikePosition', 'uStrikeAge'],
    setUniforms(u, lighting) {
      gl.uniform1f(u.uNight, lighting.night);
      gl.uniform1f(u.uWetness, lighting.wetness);
      gl.uniform3fv(u.uStrikePosition, TALLEST_BUILDING_TOP);
      gl.uniform1f(u.uStrikeAge, lighting.strikeAge);
    },
  },
  lit: {
    fragment: 'shaders/basic.frag',
    uniforms: [],
    setUniforms() {},
  },
  mud: {
    fragment: 'shaders/mud-roads.frag',
    uniforms: ['uReplaceColor', 'uThreshold', 'uGrayTolerance'],
    setUniforms(u) {
      gl.uniform3fv(u.uReplaceColor, colorInput('mud-color'));
      gl.uniform1f(u.uThreshold, numberInput('mud-threshold'));
      gl.uniform1f(u.uGrayTolerance, numberInput('mud-gray'));
    },
  },
  nearest: {
    fragment: 'shaders/nearest-vertex.frag',
    uniforms: ['uBlend', 'uDotSize', 'uDotColor'],
    setUniforms(u) {
      gl.uniform1f(u.uBlend, numberInput('nearest-blend'));
      gl.uniform1f(u.uDotSize, numberInput('nearest-dot-size'));
      gl.uniform3fv(u.uDotColor, colorInput('nearest-dot-color'));
    },
  },
};

const BACKGROUND_COLOR = [0.15, 0.15, 0.17, 1.0]; // dark gray
const FALLBACK_COLOR = [1.0, 0.0, 1.0]; // magenta = "no texture coordinates"
const FIELD_OF_VIEW = (45 * Math.PI) / 180;

// A float has about 7 significant digits. If time grew forever, animations in
// the shader would get choppy after a few hours, so we wrap it around instead.
const TIME_WRAP_SECONDS = 1000;

// --- Lighting ----------------------------------------------------------------
// The sun is a directional light. The model fits in [-1, 1] (see obj-loader.js);
// +x = east, +y = up, +z = south.
//   Level 4: the sun moves through the day; weather.js computes it every frame.
//   Level 2: the user places the sun with the X, Y, Z sliders.
//   Level 3: the sun stays still at FIXED_SUN.position (south-western sky,
//            upper left of the starting view).
const FIXED_SUN = {
  position: [-1.0, 1.15, 0.7],
  color: [1.0, 0.95, 0.85],
  ambient: [0.3, 0.33, 0.4],
};

// Material: Blinn-Phong values for the whole Cincinnati model, set here in code.
const MATERIAL = {
  shininess: 30,
  specular: 0.25,
};

// -----------------------------------------------------------------------------
// State shared between the functions below
// -----------------------------------------------------------------------------
let gl;              // the WebGL2 context
let programs = {};   // one compiled program per shader mode: { program, uniforms }
let currentLevel = 4;       // which tab is open: 2, 3 or 4
let currentMode = 'weather'; // Level 2: 'lit', Level 3: the dropdown, Level 4: 'weather'
let sunProgram;      // draws the sun disc
let sunUniforms;
let sunVao;          // empty: the sun shader reads no vertex attributes
let camera;          // OrbitCamera from helpers.js
let weather;         // Level 4 weather show (weather.js)
let strikeProgram;   // lightning overlay pass (shaders/strike.frag)
let strikeUniforms;
let lastTimeMs = null;
let currentModel = null; // what render() draws: { vao, indexCount, texture, hasUVs, buffers }
let latestLoadId = 0;    // see loadModel()

// -----------------------------------------------------------------------------
// Startup
// -----------------------------------------------------------------------------

// main() is async, so any error inside it becomes a rejected Promise.
// .catch(showError) puts that error on the page instead of failing silently.
main().catch(showError);

async function main() {
  const canvas = document.getElementById('canvas');
  gl = getWebGL2Context(canvas);
  gl.enable(gl.DEPTH_TEST);
  // Back-face culling stays OFF so open or single-sided surfaces in the
  // model (e.g. thin walls, the river plane) stay visible from both sides.

  // Step 1: load all shader files *at the same time*, then wait for them.
  // Promise.all resolves when every promise in the list has resolved.
  const modeNames = Object.keys(SHADER_MODES);
  const [vertexSource, sunVertexSource, sunFragmentSource,
         rainVert, rainFrag, boltVert, boltFrag, strikeFrag, ...fragmentSources] = await Promise.all([
    loadText('shaders/basic.vert'),
    loadText('shaders/sun.vert'),
    loadText('shaders/sun.frag'),
    loadText('shaders/rain.vert'),
    loadText('shaders/rain.frag'),
    loadText('shaders/bolt.vert'),
    loadText('shaders/bolt.frag'),
    loadText('shaders/strike.frag'),
    ...modeNames.map((name) => loadText(SHADER_MODES[name].fragment)),
  ]);

  // Compile every shader mode now, so switching later is just gl.useProgram().
  modeNames.forEach((name, i) => {
    const mode = SHADER_MODES[name];
    const program = createProgram(gl, vertexSource, fragmentSources[i]);
    const uniforms = getUniforms(gl, program, [...SHARED_UNIFORMS, ...mode.uniforms]);
    programs[name] = { program, uniforms };
  });

  sunProgram = createProgram(gl, sunVertexSource, sunFragmentSource);
  sunUniforms = getUniforms(gl, sunProgram, [
    'uView', 'uProjection', 'uSunPosition', 'uSunSize', 'uSunColor',
  ]);
  sunVao = gl.createVertexArray();

  weather = new Weather(gl, { rainVert, rainFrag, boltVert, boltFrag });
  strikeProgram = createProgram(gl, vertexSource, strikeFrag);
  strikeUniforms = getUniforms(gl, strikeProgram, [
    'uModel', 'uView', 'uProjection', 'uNormalMatrix',
    'uTexture', 'uStrikePosition', 'uStrikeAge', 'uFlash',
  ]);

  camera = new OrbitCamera(canvas);

  // Step 2: load the model. `await` pauses main() here until the OBJ
  // file AND its texture image have both arrived, so render() never runs
  // with a missing texture (the classic "black model" bug).
  await loadModel('cincinnati');

  // Step 3: hook up the page controls.
  document.getElementById('reset-view').addEventListener('click', resetEverything);
  // R already resets the camera (helpers.js); make it reset the controls too.
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'r' || e.key === 'R') resetEverything();
  });
  setupShaderControls();
  setupWeatherControls(canvas);

  // Step 4: everything is ready, so start drawing.
  requestAnimationFrame(render);
}

// -----------------------------------------------------------------------------
// Loading a model
// -----------------------------------------------------------------------------

async function loadModel(name) {
  const files = MODELS[name];
  if (!files) throw new Error(`No model named "${name}" in MODELS (main.js).`);

  // If the user picks another model before this one finishes loading, the
  // newer request should win. Each call takes a ticket number; when the files
  // arrive we check that our ticket is still the latest.
  const loadId = ++latestLoadId;
  setStatus(`Loading ${name}…`);

  // Start both downloads at once and wait for both to finish.
  const [objText, image] = await Promise.all([
    loadText(files.obj),
    loadImage(files.texture),
  ]);
  if (loadId !== latestLoadId) return; // a newer loadModel() call took over

  const mesh = parseOBJ(objText);
  const newModel = uploadModel(splitTriangles(mesh), image);

  // Swap in the new model only now that it is complete. Until this line,
  // render() keeps drawing the previous one.
  if (currentModel) deleteModel(currentModel);
  currentModel = newModel;
  resetCamera();

  const triangles = mesh.indices.length / 3;
  const vertices = mesh.positions.length / 3;
  setStatus(`${name}: ${triangles.toLocaleString()} triangles, ${vertices.toLocaleString()} vertices`);
}

/** Copy mesh data and the texture image into GPU memory. */
function uploadModel(mesh, image) {
  // A vertex array object (VAO) records which buffers feed which attributes,
  // so drawing later only needs gl.bindVertexArray(vao).
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, mesh.positions, 3),
    createAttributeBuffer(gl, ATTRIB.normal, mesh.normals, 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, mesh.uvs, 2),
    createAttributeBuffer(gl, ATTRIB.barycentric, mesh.barycentrics, 3),
    createAttributeBuffer(gl, ATTRIB.triUV01, mesh.triUV01, 4),
    createAttributeBuffer(gl, ATTRIB.triUV2, mesh.triUV2, 2),
    createIndexBuffer(gl, mesh.indices),
  ];
  gl.bindVertexArray(null);

  return {
    vao,
    buffers,
    indexCount: mesh.indices.length,
    texture: createTexture(gl, image),
    hasUVs: mesh.hasUVs,
  };
}

/**
 * Give every triangle its own three vertices and add the per-vertex attributes
 * the effect shaders need:
 *   barycentrics  (1,0,0), (0,1,0) or (0,0,1): which corner of its triangle a vertex is
 *   triUV01       UVs of the triangle's corners 0 and 1 (vec4), the same on all 3 corners
 *   triUV2        UV of the triangle's corner 2 (vec2),        the same on all 3 corners
 * Shared vertices can't do this: a vertex used by six triangles is corner 0 of
 * one and corner 2 of another. The cost is about 3x more vertices.
 */
function splitTriangles(mesh) {
  const count = mesh.indices.length; // one new vertex per triangle corner
  const out = {
    positions: new Float32Array(count * 3),
    normals: new Float32Array(count * 3),
    uvs: new Float32Array(count * 2),
    barycentrics: new Float32Array(count * 3),
    triUV01: new Float32Array(count * 4),
    triUV2: new Float32Array(count * 2),
    indices: new Uint32Array(count),
    hasUVs: mesh.hasUVs,
  };

  for (let first = 0; first < count; first += 3) {
    const corners = [mesh.indices[first], mesh.indices[first + 1], mesh.indices[first + 2]];
    const cornerUV = corners.map((v) => [mesh.uvs[v * 2], mesh.uvs[v * 2 + 1]]);

    for (let k = 0; k < 3; k++) {
      const src = corners[k];
      const dst = first + k;
      out.positions.set(mesh.positions.subarray(src * 3, src * 3 + 3), dst * 3);
      out.normals.set(mesh.normals.subarray(src * 3, src * 3 + 3), dst * 3);
      out.uvs.set(cornerUV[k], dst * 2);
      out.barycentrics[dst * 3 + k] = 1;
      out.triUV01.set([...cornerUV[0], ...cornerUV[1]], dst * 4);
      out.triUV2.set(cornerUV[2], dst * 2);
      out.indices[dst] = dst;
    }
  }
  return out;
}

/** Free the GPU memory of a model we no longer draw. */
function deleteModel(model) {
  gl.deleteVertexArray(model.vao);
  model.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  gl.deleteTexture(model.texture);
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

// -----------------------------------------------------------------------------
// Shader controls (the "Shader" panel in index.html)
// -----------------------------------------------------------------------------

function setupShaderControls() {
  const select = document.getElementById('shader-mode');
  const groups = document.querySelectorAll('#shader-panel .params');

  // Show only the controls of the chosen mode.
  const showMode = () => {
    groups.forEach((g) => { g.hidden = g.dataset.mode !== select.value; });
    currentMode = modeForLevel();
  };
  select.addEventListener('change', showMode);
  showMode();

  // Show each slider's value next to its label.
  document.querySelectorAll('#shader-panel input[type=range]').forEach((input) => {
    const label = document.getElementById(`${input.id}-value`);
    const update = () => { if (label) label.textContent = input.value; };
    input.addEventListener('input', update);
    update();
  });
}

/** Open the Level 3 or Level 4 tab, starting that level fresh. */
function switchLevel(level) {
  currentLevel = level;
  document.querySelectorAll('#shader-panel .tab').forEach((tab) => {
    tab.classList.toggle('active', Number(tab.dataset.level) === level);
  });
  document.querySelectorAll('#shader-panel .level').forEach((section) => {
    section.hidden = Number(section.dataset.level) !== level;
  });
  resetEverything();
}

/** Camera, shader choice, every control and the weather back to the start of the current level. */
function resetEverything() {
  resetCamera();

  const panel = document.getElementById('shader-panel');
  // defaultValue / defaultSelected are the values written in index.html.
  panel.querySelectorAll('input').forEach((input) => {
    input.value = input.defaultValue;
    input.dispatchEvent(new Event('input')); // refresh the number shown next to a slider
  });
  panel.querySelectorAll('select').forEach((select) => {
    const index = [...select.options].findIndex((option) => option.defaultSelected);
    select.selectedIndex = Math.max(0, index);
    select.dispatchEvent(new Event('change')); // shows the matching controls
  });

  weather.reset();
  updateWeatherButtons();
  currentMode = modeForLevel();
}

/** Which shader the current level draws with. */
function modeForLevel() {
  if (currentLevel === 4) return 'weather';
  if (currentLevel === 2) return 'lit';
  return document.getElementById('shader-mode').value;
}

/** Sun position (world space) from the Level 2 X, Y, Z sliders. +x east, +y up, +z south. */
function sliderSunPosition() {
  return [numberInput('sun-x'), numberInput('sun-y'), numberInput('sun-z')];
}

/** Back to the starting view (from the south-east, see helpers.js). */
function resetCamera() {
  camera.reset();
}

// -----------------------------------------------------------------------------
// Level 4: weather controls (always running, in every shader mode)
// -----------------------------------------------------------------------------

function setupWeatherControls(canvas) {
  document.querySelectorAll('#shader-panel .tab').forEach((tab) => {
    tab.addEventListener('click', () => switchLevel(Number(tab.dataset.level)));
  });
  document.getElementById('weather-pause').addEventListener('click', () => {
    weather.paused = !weather.paused;
    updateWeatherButtons();
  });
  document.getElementById('weather-restart').addEventListener('click', () => {
    weather.reset();
    updateWeatherButtons();
  });
  document.getElementById('weather-rain').addEventListener('click', () => {
    weather.setRaining(!weather.raining);
    updateWeatherButtons();
  });

  // A click (not a drag, which orbits the camera) calls down lightning.
  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, time: performance.now() };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || currentLevel !== 4) return; // lightning is a Level 4 feature
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const held = performance.now() - down.time;
    if (moved < 6 && held < 400) weather.strike(performance.now() / 1000);
    down = null;
  });
}

function updateWeatherButtons() {
  document.getElementById('weather-pause').textContent = weather.paused ? '▶ Start' : '⏸ Stop';
  document.getElementById('weather-rain').textContent =
    weather.raining ? '☀️ Stop rain' : '🌧️ Start rain';
}

function numberInput(id) {
  return parseFloat(document.getElementById(id).value);
}

/** "#6b4a2b" from an <input type=color> -> [0.42, 0.29, 0.17] */
function colorInput(id) {
  const hex = document.getElementById(id).value;
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

// -----------------------------------------------------------------------------
// Drawing
// -----------------------------------------------------------------------------

// The browser calls render() once per screen refresh (usually 60 times a
// second) and passes the time in milliseconds since the page loaded.
function render(timeMs) {
  const dt = lastTimeMs === null ? 0 : Math.min(0.1, (timeMs - lastTimeMs) / 1000);
  lastTimeMs = timeMs;

  // Lighting for this frame comes from the weather show (Level 4), in every mode.
  let lighting;
  if (currentLevel === 4) {
    weather.dayLengthSeconds = numberInput('weather-day-length');
    weather.update(dt);
    lighting = weather.getLighting(performance.now() / 1000);
    const clock = formatHour(weather.hour);
    const clockLabel = document.getElementById('weather-clock');
    if (clockLabel.textContent !== clock) clockLabel.textContent = clock;
  } else if (currentLevel === 2) {
    const position = sliderSunPosition();
    // A sun exactly at the center has no direction: point it straight down from above.
    const direction = vec3.length(position) > 1e-4
      ? vec3.normalize(vec3.create(), position) : [0, 1, 0];
    // Fade the sunlight out as the sun sinks below the horizon.
    const up = Math.min(1, Math.max(0, direction[1] / 0.1 + 0.5));
    lighting = {
      sunDirection: direction,
      sunColor: FIXED_SUN.color.map((c) => c * up),
      ambientColor: FIXED_SUN.ambient,
      discs: [{ position, color: [1.0, 0.85, 0.4], size: 70 }],
    };
  } else {
    lighting = {
      sunDirection: vec3.normalize(vec3.create(), FIXED_SUN.position),
      sunColor: FIXED_SUN.color,
      ambientColor: FIXED_SUN.ambient,
      discs: [{ position: FIXED_SUN.position, color: [1.0, 0.85, 0.4], size: 70 }],
    };
  }

  resizeCanvasToDisplaySize(gl.canvas);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(...BACKGROUND_COLOR); // always dark
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // --- Matrices ---
  // The loader already centered the model and scaled it to fit in [-1, 1],
  // so the model matrix starts as the identity.
  const model = mat4.create();
  const view = camera.getViewMatrix();
  const aspect = gl.canvas.width / gl.canvas.height;
  const projection = mat4.perspective(mat4.create(), FIELD_OF_VIEW, aspect, 0.05, 100);
  // Normals need the inverse transpose of the model matrix so they stay
  // perpendicular to the surface under non-uniform scaling.
  const normalMatrix = mat3.normalFromMat4(mat3.create(), model);

  const { program, uniforms } = programs[currentMode];
  gl.useProgram(program);
  gl.uniformMatrix4fv(uniforms.uModel, false, model);
  gl.uniformMatrix4fv(uniforms.uView, false, view);
  gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
  gl.uniformMatrix3fv(uniforms.uNormalMatrix, false, normalMatrix);
  gl.uniform1f(uniforms.uTime, (timeMs / 1000) % TIME_WRAP_SECONDS);

  // --- Texture ---
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, currentModel.texture);
  gl.uniform1i(uniforms.uTexture, 0); // the sampler reads from texture unit 0
  gl.uniform1i(uniforms.uHasTexture, currentModel.hasUVs ? 1 : 0);
  gl.uniform3fv(uniforms.uFallbackColor, FALLBACK_COLOR);

  // --- Light and material ---
  gl.uniform3fv(uniforms.uCameraPosition, camera.getPosition());
  gl.uniform3fv(uniforms.uAmbientColor, lighting.ambientColor);
  gl.uniform3fv(uniforms.uSunDirection, lighting.sunDirection);
  gl.uniform3fv(uniforms.uSunColor, lighting.sunColor);
  gl.uniform1f(uniforms.uShininess, MATERIAL.shininess);
  gl.uniform1f(uniforms.uSpecular, MATERIAL.specular);

  // --- Uniforms that only the current shader mode uses ---
  SHADER_MODES[currentMode].setUniforms(uniforms, lighting);

  // --- Draw ---
  gl.bindVertexArray(currentModel.vao);
  gl.drawElements(gl.TRIANGLES, currentModel.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);

  if (currentLevel === 4) drawStrike(model, view, projection, normalMatrix, lighting);

  lighting.discs.forEach((disc) => drawSun(view, projection, disc));
  if (currentLevel === 4) {
    weather.drawEffects(view, projection, camera.getPosition(), performance.now() / 1000);
  }

  requestAnimationFrame(render);
}

/**
 * Lightning effects (shockwave ring, crackling tower, bolt light) as a second
 * pass over the city, ADDED on top of whatever shader mode drew it.
 */
function drawStrike(model, view, projection, normalMatrix, lighting) {
  if (lighting.strikeAge > 2) return; // nothing left to show

  gl.useProgram(strikeProgram);
  gl.uniformMatrix4fv(strikeUniforms.uModel, false, model);
  gl.uniformMatrix4fv(strikeUniforms.uView, false, view);
  gl.uniformMatrix4fv(strikeUniforms.uProjection, false, projection);
  gl.uniformMatrix3fv(strikeUniforms.uNormalMatrix, false, normalMatrix);
  gl.uniform1i(strikeUniforms.uTexture, 0); // still bound from the city pass
  gl.uniform3fv(strikeUniforms.uStrikePosition, TALLEST_BUILDING_TOP);
  gl.uniform1f(strikeUniforms.uStrikeAge, lighting.strikeAge);
  gl.uniform1f(strikeUniforms.uFlash, lighting.flash);

  // Same triangles at the same depth: LEQUAL lets them pass the depth test.
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(false);

  gl.bindVertexArray(currentModel.vao);
  gl.drawElements(gl.TRIANGLES, currentModel.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);

  gl.depthMask(true);
  gl.depthFunc(gl.LESS);
  gl.disable(gl.BLEND);
}

/** Draw the sun (or moon) as a glowing disc: { position, color, size }. */
function drawSun(view, projection, disc) {
  gl.useProgram(sunProgram);
  gl.uniformMatrix4fv(sunUniforms.uView, false, view);
  gl.uniformMatrix4fv(sunUniforms.uProjection, false, projection);
  gl.uniform3fv(sunUniforms.uSunPosition, disc.position);
  gl.uniform1f(sunUniforms.uSunSize, disc.size * window.devicePixelRatio);
  gl.uniform3fv(sunUniforms.uSunColor, disc.color);

  // Blend the soft glow over the sky. Keep the depth test, so buildings can
  // hide the sun, but don't write depth for the see-through glow.
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);

  gl.bindVertexArray(sunVao);
  gl.drawArrays(gl.POINTS, 0, 1);
  gl.bindVertexArray(null);

  gl.depthMask(true);
  gl.disable(gl.BLEND);
}
