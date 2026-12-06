#version 300 es
// strike.frag — Lightning effects, drawn as an extra ADDITIVE pass over the city
// (same mesh, same basic.vert), so they show up in every shader mode.
//
//   - the bolt lights up nearby surfaces like a very bright point light
//   - the struck tower crackles: its triangle edges glow electric blue
//   - a shockwave ring spreads across the city: a glowing band plus wireframe
//     edges (from the barycentric coordinates)
//
// Output is ADDED to the color already on screen (blendFunc ONE, ONE), so black
// means "no change".
//
// Uniforms this shader expects:
//   uModel, uView, uProjection, uNormalMatrix   (for basic.vert)
//   sampler2D uTexture       the city texture (the bolt light is tinted by it)
//   vec3  uStrikePosition    top of the struck building
//   float uStrikeAge         seconds since the strike
//   float uFlash             0..1 brightness of the lightning right now
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;
in vec3 vWorldPosition;
in vec3 vBarycentric;

uniform sampler2D uTexture;
uniform vec3 uStrikePosition;
uniform float uStrikeAge;
uniform float uFlash;

out vec4 fragColor;

const vec3 ELECTRIC = vec3(0.55, 0.8, 1.0);
const float WAVE_SPEED = 0.9;  // ring radius grows this much per second
const float WAVE_WIDTH = 0.04;

void main() {
  vec3 baseColor = texture(uTexture, vTexCoord).rgb;
  vec3 N = normalize(vWorldNormal);

  // Triangle edges, about 1 pixel wide, from the barycentric coordinates.
  vec3 px = vBarycentric / fwidth(vBarycentric);
  float edge = 1.0 - smoothstep(0.5, 1.5, min(px.x, min(px.y, px.z)));

  // Shockwave ring along the ground, fading out as it grows.
  float distXZ = distance(vWorldPosition.xz, uStrikePosition.xz);
  float ringOffset = (distXZ - uStrikeAge * WAVE_SPEED) / WAVE_WIDTH;
  float ring = exp(-ringOffset * ringOffset) * (1.0 - smoothstep(0.6, 1.8, uStrikeAge));

  // The struck tower crackles for a moment.
  float onTower = (1.0 - smoothstep(0.03, 0.05, distXZ)) * (1.0 - smoothstep(0.0, 1.5, uStrikeAge));
  float crackle = 0.6 + 0.4 * sin(uStrikeAge * 60.0);

  vec3 color = ELECTRIC * (ring * (0.35 + 1.6 * edge) + onTower * crackle * (0.3 + 2.0 * edge));

  // The bolt as a point light (diffuse only) just above the roof.
  vec3 toBolt = uStrikePosition + vec3(0.0, 0.05, 0.0) - vWorldPosition;
  float d = length(toBolt);
  float nDotL = max(dot(N, toBolt / d), 0.0);
  color += ELECTRIC * uFlash * 3.0 / (1.0 + 12.0 * d * d) * baseColor * nDotL;

  fragColor = vec4(color, 1.0);
}
