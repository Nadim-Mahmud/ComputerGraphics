#version 300 es
// weather.frag — Level 4: the interactive weather show.
//
// Combines the Level 3 effects and drives them from weather.js:
//   - the sun (or moon) moves; Blinn-Phong lighting follows it
//   - at night, building windows and street lights switch on
//   - rain makes everything darker and shinier and turns the roads to mud (effect 1)
//   - just after a lightning strike, the city inside the shockwave briefly
//     "glitches" into nearest-vertex colors (effect 2)
// The bolt light, the shockwave ring and the crackling tower are drawn on top
// by shaders/strike.frag, so they appear in every shader mode.
//
// Uniforms this shader expects (besides the shared ones set in render()):
//   float uNight            0 = day, 1 = night: how much the windows/street lights glow
//   float uWetness          0 = dry, 1 = soaked: mud roads, darker, shinier surfaces
//   vec3  uStrikePosition   where lightning hits (top of the tallest building)
//   float uStrikeAge        seconds since the last strike (large = no strike)
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;
in vec3 vWorldPosition;
in vec3 vBarycentric;
flat in vec4 vTriUV01;
flat in vec2 vTriUV2;

uniform sampler2D uTexture;
uniform vec3 uCameraPosition;
uniform vec3 uAmbientColor;
uniform vec3 uSunDirection;  // toward the sun, or toward the moon at night
uniform vec3 uSunColor;
uniform float uShininess;
uniform float uSpecular;
uniform float uTime;

uniform float uNight;
uniform float uWetness;
uniform vec3 uStrikePosition;
uniform float uStrikeAge;

out vec4 fragColor;

const vec3 MUD = vec3(0.42, 0.29, 0.17);
const vec3 WINDOW_LIGHT = vec3(1.0, 0.82, 0.5);
const vec3 STREET_LIGHT = vec3(1.0, 0.6, 0.25);

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec3 b = vBarycentric;
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  vec3 texel = texture(uTexture, vTexCoord).rgb;

  // --- Distance along the ground from the strike; the shockwave grows 0.9/s ---
  float distXZ = distance(vWorldPosition.xz, uStrikePosition.xz);
  float ringRadius = uStrikeAge * 0.9;

  // Glitch (effect 2): just after the hit, inside the ring, use nearest-vertex colors.
  // (Sampled outside the if: texture() needs neighbouring pixels to run it too.)
  vec2 nearestUV = (b.x >= b.y && b.x >= b.z) ? vTriUV01.xy
                 : (b.y >= b.z ? vTriUV01.zw : vTriUV2);
  vec3 nearestTexel = texture(uTexture, nearestUV).rgb;
  if (uStrikeAge < 0.6 && distXZ < ringRadius) texel = nearestTexel;

  // --- Rain (effect 1): dark gray texels are roads; wet roads become shiny mud ---
  float brightness = dot(texel, vec3(0.299, 0.587, 0.114));
  float saturation = max(texel.r, max(texel.g, texel.b)) - min(texel.r, min(texel.g, texel.b));
  float road = (1.0 - smoothstep(0.30, 0.36, brightness)) * (1.0 - smoothstep(0.04, 0.10, saturation));
  vec3 mud = MUD * (0.6 + 0.8 * brightness / 0.33);
  vec3 baseColor = mix(texel, mud, road * uWetness);
  baseColor *= 1.0 - 0.2 * uWetness;                       // wet surfaces look darker
  float specStrength = uSpecular + uWetness * (0.2 + 0.8 * road);
  float shininess = mix(uShininess, 90.0, uWetness);       // ...and shinier

  // --- Sun or moon: Blinn-Phong ---
  vec3 L = normalize(uSunDirection);
  float nDotL = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float spec = nDotL > 0.0 ? pow(max(dot(N, H), 0.0), shininess) : 0.0;
  vec3 color = uAmbientColor * baseColor + uSunColor * (baseColor * nDotL + specStrength * spec);

  // --- Night: lit windows on building walls, glowing streets ---
  // A window is a texel that stands out from the average color around it
  // (a very blurry mipmap level), on a vertical wall, inside the city (not the base).
  bool insideCity = abs(vWorldPosition.x) < 0.97 && abs(vWorldPosition.z) < 0.88;
  if (uNight > 0.0 && insideCity) {
    float wall = 1.0 - smoothstep(0.2, 0.4, abs(N.y));
    vec3 average = textureLod(uTexture, vTexCoord, 5.0).rgb;
    float window = smoothstep(0.06, 0.14, length(texel - average));
    // About 60% of windows are lit; now and then one switches on or off.
    vec2 cell = floor(vTexCoord * 96.0);
    float lit = step(0.4, hash(cell + floor(uTime * 0.15 + hash(cell) * 10.0)));
    color += WINDOW_LIGHT * window * wall * lit * uNight * 0.8;
    color += STREET_LIGHT * road * uNight * 0.18;
  }

  fragColor = vec4(color, 1.0);
}
