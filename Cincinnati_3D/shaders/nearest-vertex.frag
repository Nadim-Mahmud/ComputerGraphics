#version 300 es
// nearest-vertex.frag — Effect 2: each fragment takes the color of its nearest vertex.
//
// How: every vertex carries the UVs of ALL THREE corners of its triangle
// (vTriUV01, vTriUV2) plus its barycentric coordinate (vBarycentric). Inside the
// triangle, the largest barycentric component says which corner is closest, so
// we sample the texture at THAT corner's UV. The triangle splits into three
// flat-colored regions, giving a faceted, mosaic look.
//
// Uniforms this shader expects (besides the shared ones set in render()):
//   float uBlend      0 = normal smooth texture, 1 = pure nearest-vertex color
//   float uDotSize    radius of a dot drawn at each vertex (0 = no dots)
//   vec3  uDotColor   color of those dots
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
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uShininess;
uniform float uSpecular;

uniform float uBlend;
uniform float uDotSize;
uniform vec3 uDotColor;

out vec4 fragColor;

vec3 blinnPhong(vec3 baseColor) {
  vec3 N = normalize(vWorldNormal);
  vec3 L = normalize(uSunDirection);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  float nDotL = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float spec = nDotL > 0.0 ? pow(max(dot(N, H), 0.0), uShininess) : 0.0;
  return uAmbientColor * baseColor + uSunColor * (baseColor * nDotL + uSpecular * spec);
}

void main() {
  // Which corner is nearest? The one with the largest barycentric weight.
  vec3 b = vBarycentric;
  vec2 nearestUV;
  if (b.x >= b.y && b.x >= b.z)  nearestUV = vTriUV01.xy; // corner 0
  else if (b.y >= b.z)           nearestUV = vTriUV01.zw; // corner 1
  else                           nearestUV = vTriUV2;     // corner 2

  vec3 smoothColor = texture(uTexture, vTexCoord).rgb;
  vec3 nearestColor = texture(uTexture, nearestUV).rgb;
  vec3 baseColor = mix(smoothColor, nearestColor, uBlend);

  vec3 color = blinnPhong(baseColor);

  // Optional dot at each vertex: close to a corner means its weight is near 1.
  float maxWeight = max(b.x, max(b.y, b.z));
  if (uDotSize > 0.0 && maxWeight > 1.0 - uDotSize) color = uDotColor;

  fragColor = vec4(color, 1.0);
}
