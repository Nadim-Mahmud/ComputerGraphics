#version 300 es
// bolt.vert — The lightning bolt: a chain of thin ribbons that weather.js
// rebuilds every frame so they always face the camera.

layout(location = 0) in vec3 aPosition;
layout(location = 1) in float aAcross; // -1 .. 1 across the ribbon's width

uniform mat4 uView;
uniform mat4 uProjection;

out float vAcross;

void main() {
  vAcross = aAcross;
  gl_Position = uProjection * uView * vec4(aPosition, 1.0);
}
