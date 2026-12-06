#version 300 es
// sun.frag — A bright disc with a soft glow around it.
precision highp float;

uniform vec3 uSunColor;

out vec4 fragColor;

void main() {
  // gl_PointCoord goes from (0,0) to (1,1) across the point sprite.
  float r = length(gl_PointCoord - 0.5) * 2.0; // 0 at the center, 1 at the edge
  if (r > 1.0) discard;

  float disc = 1.0 - smoothstep(0.38, 0.42, r);  // the solid sun
  float glow = pow(1.0 - r, 2.0) * 0.6;           // halo fading to the edge
  vec3 color = mix(uSunColor, vec3(1.0), disc * 0.6); // whiter in the middle
  fragColor = vec4(color, max(disc, glow));
}
