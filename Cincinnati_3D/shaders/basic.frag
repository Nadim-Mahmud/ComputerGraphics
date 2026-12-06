#version 300 es
// basic.frag — Decides the color of each pixel.
//
// Lighting: the Blinn-Phong model with one directional light, the sun.
//   color = ambient + diffuse + specular
// The texture gives the material's ambient and diffuse color; the specular
// highlight is the color of the light.
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;

uniform sampler2D uTexture;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds, wraps around every 1000 s (see main.js)

uniform vec3 uCameraPosition; // world space, needed for the view direction

// Light
uniform vec3 uAmbientColor;   // light that reaches every surface, even ones facing away from the sun
uniform vec3 uSunDirection;   // unit vector from the surface TOWARD the sun
uniform vec3 uSunColor;       // color * intensity of the sunlight

// Material
uniform float uShininess;     // Blinn-Phong exponent: higher = smaller, sharper highlight
uniform float uSpecular;      // strength of the specular highlight

out vec4 fragColor;

void main() {
  //base color for the pixel comes from the texture, if a texture is present
  //  else a fallback color
  vec3 baseColor = uHasTexture ? texture(uTexture, vTexCoord).rgb : uFallbackColor;

  vec3 N = normalize(vWorldNormal);                     // surface normal
  vec3 L = normalize(uSunDirection);                    // toward the light
  vec3 V = normalize(uCameraPosition - vWorldPosition); // toward the viewer

  // Ambient: a constant amount, so the shaded sides are not pure black.
  vec3 ambient = uAmbientColor * baseColor;

  // Diffuse (Lambert): brightest when the surface faces the sun.
  float nDotL = max(dot(N, L), 0.0);
  vec3 diffuse = uSunColor * baseColor * nDotL;

  // Specular (Blinn): uses the half vector between the light and view directions.
  // Only surfaces that face the sun can have a highlight.
  vec3 H = normalize(L + V);
  float spec = nDotL > 0.0 ? pow(max(dot(N, H), 0.0), uShininess) : 0.0;
  vec3 specular = uSunColor * uSpecular * spec;

  fragColor = vec4(ambient + diffuse + specular, 1.0);
}
