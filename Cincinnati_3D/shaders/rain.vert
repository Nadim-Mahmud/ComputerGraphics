#version 300 es
// rain.vert — Falling rain streaks, animated entirely on the GPU.
// Each drop is a line (2 vertices). Its x/z never change; its height is
// computed from uTime, so the CPU never has to move the drops.

layout(location = 0) in vec3 aDrop; // x, starting phase (0..1), z
layout(location = 1) in float aEnd; // 0 = top of the streak, 1 = bottom

uniform mat4 uView;
uniform mat4 uProjection;
uniform float uTime;

out float vEnd;

const float TOP = 1.0;      // drops start here...
const float BOTTOM = -0.15; // ...and wrap back to the top here (just under the ground)
const float SPEED = 1.6;    // units per second
const float LENGTH = 0.05;  // streak length
const vec3 WIND = vec3(0.008, 0.0, 0.0);

void main() {
  float height = TOP - BOTTOM;
  float y = TOP - mod(aDrop.y * height + uTime * SPEED, height);
  vec3 position = vec3(aDrop.x, y, aDrop.z) + aEnd * (vec3(0.0, -LENGTH, 0.0) + WIND);
  vEnd = aEnd;
  gl_Position = uProjection * uView * vec4(position, 1.0);
}
