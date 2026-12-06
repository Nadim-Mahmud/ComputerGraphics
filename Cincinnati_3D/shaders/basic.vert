#version 300 es
// basic.vert — Transforms each vertex and passes data to the fragment shader.
// Shared by every fragment shader (lit, mud roads, nearest vertex, barycentric).

// Attribute locations are fixed here so main.js can use the same numbers
// (see ATTRIB in main.js) without looking them up.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;
// Extra per-vertex attributes. main.js gives every triangle its own 3 vertices,
// so these can differ per triangle corner:
layout(location = 3) in vec3 aBarycentric; // (1,0,0), (0,1,0) or (0,0,1): which corner this vertex is
layout(location = 4) in vec4 aTriUV01;     // UVs of the triangle's corners 0 and 1 (same on all 3 vertices)
layout(location = 5) in vec2 aTriUV2;      // UV of the triangle's corner 2      (same on all 3 vertices)

uniform mat4 uModel;         // object space -> world space
uniform mat4 uView;          // world space  -> camera (view) space
uniform mat4 uProjection;    // view space   -> clip space
uniform mat3 uNormalMatrix;  // transforms normals into world space (inverse transpose of uModel)

out vec2 vTexCoord;
out vec3 vWorldNormal;
out vec3 vWorldPosition;
out vec3 vBarycentric;       // interpolated: tells the fragment how close it is to each corner
flat out vec4 vTriUV01;      // flat: no interpolation needed, the value is the same on all corners
flat out vec2 vTriUV2;

void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);

  vTexCoord = aTexCoord;
  vWorldNormal = uNormalMatrix * aNormal;
  vWorldPosition = worldPosition.xyz;
  vBarycentric = aBarycentric;
  vTriUV01 = aTriUV01;
  vTriUV2 = aTriUV2;

  gl_Position = uProjection * uView * worldPosition;
}
