# Cincinnati_3D - Downtown Cincinnati in 3D

A textured 3D model of downtown Cincinnati and the Ohio River, rendered with WebGL2. Blinn-Phong sun lighting, a full day/night cycle, rain that turns roads to mud, and lightning that strikes the tallest building.

- **Live demo:** [Cincinnati 3D Webview](https://nadim-mahmud.github.io/ComputerGraphics/Cincinnati_3D/)
- **Local Run:** Need to run (`python3 -m http.server 8000`) local server in the `Cincinnati_3D` folder and open [http://localhost:8000](http://localhost:8000)

<img src="assets/l4_noon.png" alt="Downtown Cincinnati at noon" style="max-height: 400px; width: auto;">

---

## Overview

Cincinnati_3D loads a textured triangle mesh (OBJ + PNG texture) of downtown Cincinnati and draws it with WebGL2. The model has ~51,750 triangles and ~68,549 vertices: hills, the Ohio River, bridges, the stadium, and the downtown towers.

The scene is built up in three levels (tabs). Each level adds one computer graphics idea:

- Loading an OBJ mesh and texture, de-indexing, computing normals
- Orbit camera: orbit, pan, zoom
- Blinn-Phong lighting: ambient + diffuse + specular, one directional light (the sun)
- Swapping fragment shaders at runtime (`gl.useProgram()`)
- Texture-color tests in the fragment shader (muddy roads)
- Barycentric coordinates (nearest-vertex shader)
- Animated light: sun path, moon, day/night colors
- GPU particles (rain), additive blending (lightning, shockwave)

Startup, loading and the render loop are in [main.js](main.js). The weather show is in [weather.js](weather.js). Shaders are in [shaders/](shaders/).

---

## Features and Controls

Three levels, switched with the tabs in the top-right panel. The page opens on **Level 4**. Clicking a tab starts that level fresh: camera, controls and weather all reset.

| Level | Description |
| ----- | ----------- |
| L2    | Sun position: place the sun with **X, Y, Z** sliders. Light shines from the sun toward the center. Below Y = 0 the sun has set and only ambient light remains |
| L3    | Shader modes: pick a fragment shader from the dropdown (Plain lit, Muddy roads, Nearest vertex) and tune its parameters. Sun stays still |
| L4    | Weather show: sun moves dawn → night, windows light up after dark, rain turns roads to mud, click calls down lightning |

### Level 2: Sun position

<img src="assets/l2_sun.png" alt="Level 2 default sun" style="max-height: 300px; width: auto;">
<img src="assets/l2_sun_low.png" alt="Level 2 low eastern sun" style="max-height: 300px; width: auto;">

Left: default sun in the south-western sky. Right: sun moved low in the east.

### Level 3: Shader modes

<img src="assets/l3_lit.png" alt="Plain lit" style="max-height: 300px; width: auto;">
<img src="assets/l3_mud.png" alt="Muddy roads" style="max-height: 300px; width: auto;">
<img src="assets/l3_nearest.png" alt="Nearest vertex" style="max-height: 300px; width: auto;">

| Mode | Fragment shader | What it does | Extra uniforms |
| ---- | --------------- | ------------ | -------------- |
| Plain lit | `basic.frag` | Texture + Blinn-Phong sun lighting | none |
| 1. Muddy roads | `mud-roads.frag` | Dark, gray texels (roads, bridge decks) repainted with chosen color (muddy brown) | `uReplaceColor`, `uThreshold`, `uGrayTolerance` |
| 2. Nearest vertex | `nearest-vertex.frag` | Each pixel takes texture color at its nearest triangle corner (faceted look); optional vertex dots | `uBlend`, `uDotSize`, `uDotColor` |
| City lights + weather (L4) | `weather.frag` | Blinn-Phong sun/moon, lit windows at night, wet mud roads in rain, nearest-vertex glitch after a strike | `uNight`, `uWetness`, `uStrikePosition`, `uStrikeAge` |

### Level 4: Weather

**Sun cycle.** Sun rises in the east, crosses the southern sky, sets in the west. Light color, ambient light and sky follow it, warm at dawn and dusk. At night the moon gives faint blue light, building windows and streets light up. *Day length* slider sets how many seconds one day takes.

<img src="assets/l4_dawn.png" alt="Dawn" style="max-height: 300px; width: auto;">
<img src="assets/l4_noon.png" alt="Noon" style="max-height: 300px; width: auto;">
<img src="assets/l4_night.png" alt="Night" style="max-height: 300px; width: auto;">

Dawn (6 AM, moon still up, sun rising), noon, night (city lights).

**Lightning.** Click the city: lightning strikes the Great American Tower, the tallest building. Double flash, bright point light at the strike, electric wireframe crackling on the tower, then a shockwave ring spreads across the city with a brief nearest-vertex glitch.

<img src="assets/l4_lightning.png" alt="Lightning strike" style="max-height: 300px; width: auto;">
<img src="assets/l4_shockwave.png" alt="Shockwave" style="max-height: 300px; width: auto;">

**Rain.** Rain streaks fall (animated on the GPU), light turns overcast, roads slowly turn to wet, shiny mud. They dry after rain stops.

<img src="assets/l4_rain.png" alt="Rain" style="max-height: 300px; width: auto;">

### Controls

| Input | Action |
| ----- | ------ |
| Left-drag | Orbit around the model |
| Right-drag or Shift-drag | Pan |
| Mouse wheel | Zoom |
| R or **Reset** | Reset current level |
| Short click on city (L4) | Lightning strike |
| **⏸ Stop / ▶ Start** (L4) | Pause / resume the sun |
| **↻ Restart** (L4) | Back to 5:30 AM, dry, no rain |
| **🌧️ Rain** (L4) | Start / stop rain |

---

## Implementation and Course Concepts

**Loading pipeline:** [obj-loader.js](obj-loader.js) parses the OBJ: triangulates faces, de-indexes, computes normals, centers and scales the model into [-1, 1]. Texture loaded as image, uploaded with `createTexture`. Coordinates: +x east, +y up, +z south.

**Transform pipeline:** Each vertex goes **model → world → camera → clip** in `shaders/basic.vert` with `uModel`, `uView`, `uProjection`. Normals use `uNormalMatrix`. Perspective projection with 45° field of view. [helpers.js](helpers.js) has the orbit camera.

**Blinn-Phong lighting:** `color = ambient + diffuse + specular`. One directional light (sun). Half-vector `H = normalize(L + V)` for specular. Material shininess 30, specular 0.25. Sun drawn as a glowing disc (`shaders/sun.*`).

**Shader swapping:** All fragment shaders share `basic.vert`, compiled once at load, switched with `gl.useProgram()`. Each mode lists its extra uniforms in `SHADER_MODES` in [main.js](main.js).

Shared uniforms (every mode): `uModel`, `uView`, `uProjection`, `uNormalMatrix`, `uTexture`, `uCameraPosition`, `uAmbientColor`, `uSunDirection`, `uSunColor`, `uShininess`, `uSpecular`.

**Barycentric coordinates:** `splitTriangles` in [main.js](main.js) gives every triangle its own three vertices and adds `aBarycentric` (location 3) plus the UVs of all three corners, `aTriUV01` (location 4) and `aTriUV2` (location 5). Fragment shader uses barycentric weights to find the nearest corner (nearest-vertex mode, strike glitch).

**Sun path:** Sun angle from hour of day, max elevation 45°. Moon on opposite side. Daylight, low-sun warmth and overcast computed with smoothstep and blended into light / ambient color. Day gets 80% of the cycle, night 20%.

**Rain:** 4000 drops, animated fully in the vertex shader (`shaders/rain.*`) from `uTime`. Rain fades in over 2 s, roads get wet in 6 s, dry in 12 s.

**Lightning:** Jagged bolt path with branches built on the CPU, drawn as camera-facing ribbons (`shaders/bolt.*`). `shaders/strike.frag` is an additive pass drawn over the city after each strike: shockwave ring, crackling tower, bolt light (`uStrikePosition`, `uStrikeAge`, `uFlash`).

---

## Files

| File | What it does |
| ---- | ------------ |
| [main.js](main.js) | Startup, loading, levels, UI, render loop |
| [weather.js](weather.js) | Level 4: sun path, rain, lightning |
| [obj-loader.js](obj-loader.js) | OBJ parser: triangulation, de-indexing, normals, centering |
| [helpers.js](helpers.js) | Shader, buffer, texture helpers; orbit camera |
| [index.html](index.html) | Page layout and control panels |
| `shaders/basic.vert`, `basic.frag` | Transform + Blinn-Phong lighting |
| `shaders/sun.*` | Sun / moon disc |
| `shaders/mud-roads.frag`, `nearest-vertex.frag`, `weather.frag` | Effect shaders |
| `shaders/rain.*`, `bolt.*`, `strike.frag` | Rain, lightning bolt, strike overlay |
| `lib/gl-matrix-min.js` | [gl-matrix](https://glmatrix.net/) 3.4.3 math library |
| `models/cincinnati/` | Model (OBJ) and texture |

---

## Troubleshooting

- **Red error box:** read it first; usually names file or shader line at fault. More detail in browser console (F12).
- **"Could not fetch …":** page opened as `file://`. Use a local server (above).
- **Shader changes don't show:** hard reload (Cmd+Shift+R / Ctrl+Shift+R).
- **Model is magenta:** model has no texture coordinates, fallback color used.

---

## Future Work

- Shadows from buildings (shadow mapping).
- Real sky: gradient / skybox that follows sun, instead of dark background.
- Rain splashes and puddle reflections on roads.
- Clouds that cover the sun during rain.
- River with animated water normals and reflections.

---

## Credits

- **Downtown Cincinnati** (`models/cincinnati/`): stylized procedural model of downtown and the Ohio River.
- **gl-matrix**: Brandon Jones and Colin MacKenzie IV, MIT license (see header of `lib/gl-matrix-min.js`).
