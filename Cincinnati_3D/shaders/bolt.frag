#version 300 es
// bolt.frag — White-hot core with an electric blue glow toward the edges.
precision highp float;

in float vAcross;

uniform float uAlpha; // follows the flicker of the flash

out vec4 fragColor;

void main() {
  float a = abs(vAcross);
  float core = 1.0 - smoothstep(0.0, 0.3, a);
  float glow = (1.0 - a) * (1.0 - a);
  vec3 color = mix(vec3(0.55, 0.8, 1.0), vec3(1.0), core);
  fragColor = vec4(color, uAlpha * max(core, glow * 0.7));
}
