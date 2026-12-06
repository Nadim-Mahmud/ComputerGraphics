#version 300 es
// mud-roads.frag — Effect 1: "black" fragments get a color the user picks.
//
// The roads, bridge decks and parking lots in the Cincinnati texture are dark,
// neutral gray. Any texel that is both DARK (low brightness) and GRAY (low
// saturation) is repainted with uReplaceColor — muddy brown by default — so the
// streets turn to mud. Dark windows are tinted blue, so they are left alone.
// The texture's own light/dark detail is kept on top of the new color, and the
// result is lit with the same Blinn-Phong sun as the default shader.
//
// Uniforms this shader expects (besides the shared ones set in render()):
//   vec3  uReplaceColor   color for the dark gray texels (the mud)
//   float uThreshold      brightness below which a texel counts as "black" (0..1)
//   float uGrayTolerance  how colorful a texel may be and still count as gray (0..1)
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;
in vec3 vWorldPosition;

uniform sampler2D uTexture;
uniform vec3 uCameraPosition;
uniform vec3 uAmbientColor;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uShininess;
uniform float uSpecular;

uniform vec3 uReplaceColor;
uniform float uThreshold;
uniform float uGrayTolerance;

out vec4 fragColor;

vec3 blinnPhong(vec3 baseColor, float specularStrength) {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDirection);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  float nDotL = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float spec = nDotL > 0.0 ? pow(max(dot(N, H), 0.0), uShininess) : 0.0;
  return uAmbientColor * baseColor + uSunColor * (baseColor * nDotL + specularStrength * spec);
}

void main() {
  vec3 texel = texture(uTexture, vTexCoord).rgb;

  float brightness = dot(texel, vec3(0.299, 0.587, 0.114));   // perceived luminance
  float saturation = max(texel.r, max(texel.g, texel.b)) - min(texel.r, min(texel.g, texel.b));

  // 1 for dark gray texels, 0 otherwise, with a small soft edge so there is no hard seam.
  float isDark = 1.0 - smoothstep(uThreshold - 0.03, uThreshold + 0.03, brightness);
  float isGray = 1.0 - smoothstep(uGrayTolerance - 0.03, uGrayTolerance + 0.03, saturation);
  float replace = isDark * isGray;

  // Keep the texture's variation (lane lines, cracks) by scaling the mud by
  // the texel's brightness relative to the threshold.
  vec3 mud = uReplaceColor * (0.6 + 0.8 * brightness / max(uThreshold, 0.01));
  vec3 baseColor = mix(texel, mud, replace);

  // Mud is wet: give it a little more shine than the rest of the city.
  fragColor = vec4(blinnPhong(baseColor, mix(uSpecular, uSpecular * 2.0 + 0.1, replace)), 1.0);
}
