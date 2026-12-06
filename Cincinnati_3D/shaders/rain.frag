#version 300 es
// rain.frag — Pale blue-gray streaks, fading toward the top of each drop.
precision highp float;

in float vEnd;

uniform float uAmount; // 0 = no rain, 1 = full rain (fades in and out)

out vec4 fragColor;

void main() {
  float alpha = uAmount * 0.45 * mix(0.15, 1.0, vEnd);
  fragColor = vec4(0.75, 0.8, 0.9, alpha);
}
