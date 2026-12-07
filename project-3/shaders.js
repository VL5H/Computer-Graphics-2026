export const basicVertexShaderSource = `
#version 300 es
// basic.vert — STUDENT FILE. Transforms each vertex and passes data to the fragment shader.

// Attribute locations are fixed here so main.js can use the same numbers
// (see ATTRIB in main.js) without looking them up.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;

uniform mat4 uModel;         // object space -> world space
uniform mat4 uView;          // world space  -> camera (view) space
uniform mat4 uProjection;    // view space   -> clip space
uniform mat3 uNormalMatrix;  // transforms normals into world space (inverse transpose of uModel)

out vec2 vTexCoord;
out vec3 vWorldNormal;   // not used yet; ready for lighting
out vec3 vWorldPosition; // not used yet; ready for lighting

void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);

  vTexCoord = aTexCoord;
  vWorldNormal = uNormalMatrix * aNormal;
  vWorldPosition = worldPosition.xyz;

  gl_Position = uProjection * uView * worldPosition;
}
`

export const basicFragmentShaderSource = `
#version 300 es
// basic.frag — STUDENT FILE. Decides the color of each pixel.
// Right now: the texture color only, with no lighting at all.
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;

uniform sampler2D uTexture;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds, wraps around every 1000 s (see main.js)

out vec4 fragColor;

void main() {
  //base color for the pixel comes from the texture, if a texture is present
  //  else a fallback color
  vec3 baseColor = uHasTexture ? texture(uTexture, vTexCoord).rgb : uFallbackColor;

  // TODO (lighting, texturing, material)

  fragColor = vec4(baseColor, 1.0);
}
`

export const standardVertexShaderSource = `
#version 300 es
// basic.vert — STUDENT FILE. Transforms each vertex and passes data to the fragment shader.

// Attribute locations are fixed here so main.js can use the same numbers
// (see ATTRIB in main.js) without looking them up.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;

uniform mat4 uModel;         // object space -> world space
uniform mat4 uView;          // world space  -> camera (view) space
uniform mat4 uProjection;    // view space   -> clip space
uniform mat3 uNormalMatrix;  // transforms normals into world space (inverse transpose of uModel)

out vec2 vTexCoord;
out vec3 vWorldNormal;   // not used yet; ready for lighting
out vec3 vWorldPosition; // not used yet; ready for lighting

void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);

  vTexCoord = aTexCoord;
  vWorldNormal = uNormalMatrix * aNormal;
  vWorldPosition = worldPosition.xyz;

  gl_Position = uProjection * uView * worldPosition;
}
`

export const standardFragmentShaderSource = `
#version 300 es
// standard.frag — Decides the color of each pixel.
// Texture color lit by a Phong light + material model: an ambient term plus
// diffuse and specular from a directional light, a point light and a spot light.
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;

uniform sampler2D uTexture;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds, wraps around every 1000 s (see main.js)

// Ambient light (set from JavaScript)
uniform vec3 uAmbientColor;      // ambient light color * intensity, e.g. (0.2, 0.2, 0.2)

// Directional light: parallel rays from far away, like the sun. No position.
uniform vec3 uDirLightDirection; // the direction the light TRAVELS, world space
uniform vec3 uDirLightColor;     // color * intensity; (0, 0, 0) turns it off

// Point light: shines equally in all directions from one position, like a bulb.
uniform vec3 uPointLightPosition; // world space
uniform vec3 uPointLightColor;    // color * intensity; (0, 0, 0) turns it off

// Spot light: a point light that only shines inside a cone, like a flashlight.
uniform vec3  uSpotLightPosition;  // world space
uniform vec3  uSpotLightDirection; // the direction the cone points, world space
uniform vec3  uSpotLightColor;     // color * intensity; (0, 0, 0) turns it off
uniform float uSpotInnerCos;       // cos(inner angle): full brightness inside it
uniform float uSpotOuterCos;       // cos(outer angle): no light outside it

// Camera (set from JavaScript): camera.getPosition()
uniform vec3 uCameraPosition; // eye position, world space

// Material (set from JavaScript)
uniform float uKa;            // ambient reflectivity  (0..1)
uniform float uKd;            // diffuse reflectivity  (0..1)
uniform float uKs;            // specular reflectivity (0..1)
uniform float uShininess;     // Phong exponent: higher = smaller, sharper highlight
uniform vec3  uSpecularColor; // highlight color, usually white (1, 1, 1)

out vec4 fragColor;

// How fast point and spot lights fade with distance: 1 / (1 + k * d^2).
const float ATTENUATION_K = 0.05;

// Phong diffuse + specular for ONE light.
//   N: unit surface normal   L: unit vector toward the light
//   V: unit vector toward the eye   lightColor: the light's color * intensity
vec3 phong(vec3 N, vec3 L, vec3 V, vec3 lightColor, vec3 baseColor) {
  // Diffuse (Lambert): brightest where the surface faces the light.
  float NdotL = max(dot(N, L), 0.0);
  vec3 diffuse = uKd * baseColor * NdotL;

  // Specular (Phong): reflect the light direction about the normal and compare
  // it with the view direction. A highlight only appears on lit surfaces.
  vec3 R = reflect(-L, N);
  float spec = NdotL > 0.0 ? pow(max(dot(R, V), 0.0), uShininess) : 0.0;
  vec3 specular = uKs * uSpecularColor * spec;

  return lightColor * (diffuse + specular);
}

void main() {
  //base color for the pixel comes from the texture, if a texture is present
  //  else a fallback color
  vec3 baseColor = uHasTexture ? texture(uTexture, vTexCoord).rgb : uFallbackColor;

  // --- Phong lighting: ambient + (diffuse + specular) for each light ---

  // Unit vectors, all in world space.
  vec3 N = normalize(vWorldNormal);                     // surface normal
  vec3 V = normalize(uCameraPosition - vWorldPosition); // toward the eye

  // The teapot has open edges and no back-face culling, so we can see the
  // inside of some surfaces. Flip the normal to face the viewer there.
  if (dot(N, V) < 0.0) N = -N;

  // Ambient: light that reaches everything evenly, tinted by the surface color.
  vec3 color = uKa * uAmbientColor * baseColor;

  // 1. Directional light: the same direction L for every fragment.
  vec3 Ldir = normalize(-uDirLightDirection);
  color += phong(N, Ldir, V, uDirLightColor, baseColor);

  // 2. Point light: L depends on where the fragment is; fades with distance.
  vec3 toPoint = uPointLightPosition - vWorldPosition;
  float dPoint = length(toPoint);
  float attPoint = 1.0 / (1.0 + ATTENUATION_K * dPoint * dPoint);
  color += phong(N, toPoint / dPoint, V, uPointLightColor * attPoint, baseColor);

  // 3. Spot light: like the point light, times a cone factor. smoothstep gives
  //    a soft edge between the inner and outer cone angles.
  vec3 toSpot = uSpotLightPosition - vWorldPosition;
  float dSpot = length(toSpot);
  vec3 Lspot = toSpot / dSpot;
  float cosAngle = dot(-Lspot, normalize(uSpotLightDirection)); // 1 on the cone's axis
  float cone = smoothstep(uSpotOuterCos, uSpotInnerCos, cosAngle);
  float attSpot = 1.0 / (1.0 + ATTENUATION_K * dSpot * dSpot);
  color += phong(N, Lspot, V, uSpotLightColor * attSpot * cone, baseColor);

  fragColor = vec4(min(color, vec3(1.0)), 1.0);
}
`

export const raytracefragmentShaderSource = `#version 300 es
// Ray traced reflections for ANY model.
//
// The model is drawn the normal way (rasterized) with raytraceVertexShaderSource,
// which takes the same attributes and matrices as the standard shaders. This
// fragment shader then runs once for every pixel of the model and:
//   1. lights the surface with a Blinn-Phong point light + ambient term, and
//   2. TRACES a reflection ray from that point into a simple scene (a
//      checkerboard ground plane and a sky) and mixes in what the ray sees.
//
// The same program also draws the ground: set uIsGround = true and draw a
// large flat quad lying in the ground plane.
precision highp float;

in vec2 vTexCoord;
in vec3 vWorldNormal;   // interpolated normals are no longer unit length: normalize() before use
in vec3 vWorldPosition;

out vec4 fragColor;     // this pixel's color

// Surface color (same as the standard shaders)
uniform sampler2D uTexture;
uniform bool uHasTexture;     // false if the model has no texture coordinates
uniform vec3 uFallbackColor;  // used when uHasTexture is false
uniform float uTime;          // seconds (not used yet; ready for animation)

// Camera (set from JavaScript): camera.getPosition()
uniform vec3 uCameraPosition; // eye position, world space

// Light (set from JavaScript)
uniform vec3 uPointLightPosition; // point light position, world space
uniform vec3 uPointLightColor;    // color * intensity
uniform vec3 uAmbientColor;       // ambient light color * intensity

// Material (set from JavaScript)
uniform float uKa;            // ambient reflectivity  (0..1)
uniform float uKd;            // diffuse reflectivity  (0..1)
uniform float uKs;            // specular reflectivity (0..1)
uniform float uShininess;     // highlight exponent: higher = smaller, sharper highlight
uniform vec3  uSpecularColor; // highlight color, usually white (1, 1, 1)
uniform float uMirror;        // 0 = matte, 1 = perfect mirror

// The ground plane (set from JavaScript).
uniform vec3 uPlanePoint;     // a point q on the plane
uniform vec3 uPlaneNormal;    // its normal n
uniform bool uIsGround;       // true while drawing the ground quad itself

// A ray: x(t) = origin + t * dir.
struct Ray {
    vec3 origin;  // the origin p: the point the ray starts from
    vec3 dir;     // the direction d (kept unit length, so t is a distance)
};

// The point at parameter t along the ray.
vec3 rayAt(Ray ray, float t) {
    return ray.origin + t * ray.dir;
}

const float T_FAR   = 1.0e30;  // tMax with no real limit
const float EPSILON = 1.0e-3;  // a tiny step off a surface

// What a ray that hits nothing sees: a sky, lighter near the horizon.
vec3 background(vec3 dir) {
    float k = 0.5 * (dir.y + 1.0);  // 0 straight down, 1 straight up
    return mix(vec3(0.85, 0.90, 1.00), vec3(0.35, 0.55, 0.90), k);
}

// A checkerboard on the ground, from the point's x and z.
vec3 checker(vec3 x) {
    float k = mod(floor(x.x) + floor(x.z), 2.0);  // 0 or 1, alternating
    return mix(vec3(0.85), vec3(0.35), k);
}

// Ray-plane intersection: the plane through q with normal n.
// Returns true if the ray hits it at some t with tMin < t < tMax.
bool hitPlane(Ray ray, vec3 q, vec3 n,
              float tMin, float tMax, out float tHit) {
    float denom = dot(n, ray.dir);                // dot(n, d)
    if (abs(denom) < 1.0e-6) return false;        // parallel: no hit (and no divide by 0)
    float t = dot(n, q - ray.origin) / denom;     // t = dot(n, q - p) / dot(n, d)
    if (t <= tMin || t >= tMax) return false;     // behind the origin, or out of range
    tHit = t;
    return true;
}

// Blinn-Phong at point x with unit normal n, seen from direction v (unit,
// toward the eye), for a surface whose own color is baseColor.
vec3 shade(vec3 x, vec3 n, vec3 v, vec3 baseColor) {
    vec3 l = normalize(uPointLightPosition - x);  // unit, toward the light
    vec3 h = normalize(l + v);                    // the half vector

    vec3 ambient  = uKa * uAmbientColor * baseColor;
    float diffuse = max(dot(n, l), 0.0);
    float spec    = diffuse > 0.0 ? pow(max(dot(n, h), 0.0), uShininess) : 0.0;

    return ambient
         + uPointLightColor * (uKd * diffuse * baseColor + uKs * spec * uSpecularColor);
}

// Follow a reflection ray into the scene: the shaded ground if it hits it,
// otherwise the sky.
vec3 traceScene(Ray ray) {
    float t;
    if (hitPlane(ray, uPlanePoint, uPlaneNormal, 0.0, T_FAR, t)) {
        vec3 x = rayAt(ray, t);
        vec3 n = normalize(uPlaneNormal);
        if (dot(n, ray.dir) > 0.0) n = -n;          // face the side the ray came from
        return shade(x, n, -ray.dir, checker(x));
    }
    return background(ray.dir);
}

void main() {
    vec3 x = vWorldPosition;                      // this pixel's point on the surface
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(uCameraPosition - x);      // unit, toward the eye

    // Open models (like the teapot) show some inside surfaces: flip the
    // normal to face the viewer there.
    if (dot(n, v) < 0.0) n = -n;

    // The ground quad: a lit checkerboard, nothing else.
    if (uIsGround) {
        fragColor = vec4(min(shade(x, n, v, checker(x)), vec3(1.0)), 1.0);
        return;
    }

    // 1. The surface's own light.
    vec3 baseColor = uHasTexture ? texture(uTexture, vTexCoord).rgb : uFallbackColor;
    vec3 local = shade(x, n, v, baseColor);

    // 2. The reflection: trace the mirror ray (GLSL's reflect()) into the scene.
    //    It starts a tiny step off the surface so it cannot hit the point it
    //    starts from.
    vec3 reflected = vec3(0.0);
    if (uMirror > 0.0) {
        Ray ray = Ray(x + EPSILON * n, reflect(-v, n));
        reflected = traceScene(ray);
    }

    // The part of the surface that is mirror shows the reflection instead.
    vec3 color = mix(local, reflected, uMirror);
    fragColor = vec4(min(color, vec3(1.0)), 1.0);
}
`;

export const raytraceVertexShaderSource = `#version 300 es
// Transforms each vertex of ANY model (same inputs as standardVertexShaderSource)
// and passes the world-space position and normal on, so the fragment shader
// can start rays from the surface.

// Must match ATTRIB in the script: position 0, normal 1, texCoord 2.
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;

uniform mat4 uModel;         // object space -> world space
uniform mat4 uView;          // world space  -> camera (view) space
uniform mat4 uProjection;    // view space   -> clip space
uniform mat3 uNormalMatrix;  // transforms normals into world space (inverse transpose of uModel)

out vec2 vTexCoord;
out vec3 vWorldNormal;
out vec3 vWorldPosition;

void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);

  vTexCoord = aTexCoord;
  vWorldNormal = uNormalMatrix * aNormal;
  vWorldPosition = worldPosition.xyz;

  gl_Position = uProjection * uView * worldPosition;
}
`;

// =============================================================================
// Nearest-vertex shaders (Level 3)
//
// Every fragment takes the color of the NEAREST VERTEX of its triangle, so the
// model looks like a mosaic of flat cells, one cell around each vertex.
//
// They need two extra per-vertex attributes, filled in by the script from a
// mesh where every triangle has its own three vertices (no index buffer):
//   location 3  aBarycentric  (1,0,0), (0,1,0) or (0,0,1): which corner of its
//                             triangle this vertex is
//   location 4  aVertexInfo   x: the vertex's index number in the original mesh
//                             y: a random number 0..1 fixed for that vertex
// aVertexInfo puts every vertex into group A or group B (see uSplitMode), and
// each group is lit by its own directional light in its own color.
// =============================================================================

export const vertexbasedVertexShaderSource = `#version 300 es
// Lights each VERTEX (Gouraud style) with the light of its group, then hands
// its color to the fragment shader in the slot of its triangle corner.

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aTexCoord;
layout(location = 3) in vec3 aBarycentric; // which corner: (1,0,0), (0,1,0) or (0,0,1)
layout(location = 4) in vec2 aVertexInfo;  // x: vertex index number, y: random 0..1

uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProjection;
uniform mat3 uNormalMatrix;

// Surface color
uniform sampler2D uTexture;
uniform bool uHasTexture;
uniform vec3 uFallbackColor;

// Camera and material (same meaning as in the standard shaders)
uniform vec3  uCameraPosition;
uniform vec3  uAmbientColor;
uniform float uKa;
uniform float uKd;
uniform float uKs;
uniform float uShininess;
uniform vec3  uSpecularColor;

// The two groups of vertices and their lights
uniform int  uSplitMode;      // 0: alternate by index number, 1: random, 2: left/right halves
uniform vec3 uGroupADirection; // direction group A's light TRAVELS, world space
uniform vec3 uGroupAColor;     // color * intensity
uniform vec3 uGroupBDirection;
uniform vec3 uGroupBColor;

out vec3 vBarycentric; // interpolated: how close the fragment is to each corner
out vec3 vCorner0;     // this vertex's color if it is corner 0, else black
out vec3 vCorner1;     // ...corner 1
out vec3 vCorner2;     // ...corner 2

// Is this vertex in group B? Decided from the extra attribute buffer.
bool inGroupB() {
  if (uSplitMode == 0) return mod(aVertexInfo.x, 2.0) >= 1.0; // odd index numbers
  if (uSplitMode == 1) return aVertexInfo.y >= 0.5;           // a coin flip per vertex
  return aPosition.x >= 0.0;                                  // the right half of the model
}

void main() {
  vec4 worldPosition = uModel * vec4(aPosition, 1.0);
  gl_Position = uProjection * uView * worldPosition;

  // The vertex's own surface color: the texture at its texture coordinate.
  // (textureLod: vertex shaders have no automatic mipmap level.)
  vec3 baseColor = uHasTexture ? textureLod(uTexture, aTexCoord, 0.0).rgb : uFallbackColor;

  // Phong lighting at the vertex, from its group's light only.
  bool groupB = inGroupB();
  vec3 lightDirection = groupB ? uGroupBDirection : uGroupADirection;
  vec3 lightColor     = groupB ? uGroupBColor     : uGroupAColor;

  vec3 N = normalize(uNormalMatrix * aNormal);
  vec3 V = normalize(uCameraPosition - worldPosition.xyz);
  if (dot(N, V) < 0.0) N = -N; // open models: face the viewer
  vec3 L = normalize(-lightDirection);

  float NdotL = max(dot(N, L), 0.0);
  vec3 R = reflect(-L, N);
  float spec = NdotL > 0.0 ? pow(max(dot(R, V), 0.0), uShininess) : 0.0;

  vec3 color = uKa * uAmbientColor * baseColor
             + lightColor * (uKd * baseColor * NdotL + uKs * uSpecularColor * spec);

  // Each vertex writes its color only into the slot of ITS corner. After
  // interpolation, vCorner0 = (weight of corner 0) * (color of corner 0), so the
  // fragment shader can divide the weight back out and get corner 0's exact color.
  vBarycentric = aBarycentric;
  vCorner0 = aBarycentric.x * color;
  vCorner1 = aBarycentric.y * color;
  vCorner2 = aBarycentric.z * color;
}
`;

export const vertexbasedFragmentShaderSource = `#version 300 es
// Colors each fragment with the color of the NEAREST vertex of its triangle:
// the corner with the largest barycentric weight.
precision highp float;

in vec3 vBarycentric;
in vec3 vCorner0;
in vec3 vCorner1;
in vec3 vCorner2;

uniform bool uShowOutlines;  // draw thin dark lines where two vertex cells meet

out vec4 fragColor;

void main() {
  vec3 b = vBarycentric;

  // The nearest corner has the largest weight (always >= 1/3, so the divide is safe).
  vec3 color;
  float nearest, second;
  if (b.x >= b.y && b.x >= b.z) {
    color = vCorner0 / b.x;  nearest = b.x;  second = max(b.y, b.z);
  } else if (b.y >= b.z) {
    color = vCorner1 / b.y;  nearest = b.y;  second = max(b.x, b.z);
  } else {
    color = vCorner2 / b.z;  nearest = b.z;  second = max(b.x, b.y);
  }

  // Cell outlines: where the two nearest corners are almost tied, the fragment
  // sits on the border between two vertex cells. fwidth keeps the line thin
  // at any zoom level.
  if (uShowOutlines) {
    float gap = nearest - second;
    float edge = 1.0 - smoothstep(0.0, 1.5 * fwidth(gap), gap);
    color *= 1.0 - 0.75 * edge;
  }

  fragColor = vec4(min(color, vec3(1.0)), 1.0);
}
`;
