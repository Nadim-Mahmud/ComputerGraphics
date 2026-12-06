#version 300 es
// sun.vert — Draws the sun as one big round point (a point sprite).
// No vertex buffers: main.js draws a single point and passes its position as a uniform.

uniform mat4 uView;
uniform mat4 uProjection;
uniform vec3 uSunPosition; // world space
uniform float uSunSize;    // diameter in pixels

void main() {
  gl_Position = uProjection * uView * vec4(uSunPosition, 1.0);
  gl_PointSize = uSunSize;
}
