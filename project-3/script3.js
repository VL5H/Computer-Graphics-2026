import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, getUniforms, createAttributeBuffer, createIndexBuffer, createTexture,
  OrbitCamera,
} from './gl_helpers.js';
import {
  standardVertexShaderSource, standardFragmentShaderSource,
  raytraceVertexShaderSource, raytracefragmentShaderSource,
  vertexbasedVertexShaderSource, vertexbasedFragmentShaderSource,
} from './shaders.js';

const { mat3, mat4, vec3 } = glMatrix;

const MODELS = {
  teapot: { obj: 'models/teapot.obj', defaultTexture: 'magma' },
  spot:   { obj: 'models/spot.obj',   defaultTexture: 'spot' },
};
const DEFAULT_MODEL = 'teapot';

const TEXTURES = {
  magma:     'models/magma.png',
  bricks:    'models/bricks.png',
  water:     'models/water.png',
  stone:     'models/stone.png',
  lightning: 'models/lightning.png',
  spot:      'models/spot_texture.png',
};
const DEFAULT_TEXTURE = MODELS[DEFAULT_MODEL].defaultTexture;

const ATTRIB = { position: 0, normal: 1, texCoord: 2, barycentric: 3, vertexInfo: 4 };

const BACKGROUND_COLOR = [0.02, 0.02, 0.06, 1.0];
const FALLBACK_COLOR = [1.0, 0.0, 1.0];
const FIELD_OF_VIEW = (45 * Math.PI) / 180;

const TIME_WRAP_SECONDS = 1000;

const AMBIENT_COLOR = [0.15, 0.15, 0.18];

const DIR_LIGHT = {
  direction: [0.0, -1.0, 0.0],
  color: [0.7, 0.55, 0.35],
};

const POINT_LIGHT = {
  orbitRadius: 2.5,
  orbitHeight: 1.2,
  orbitSpeed: 0.6,
  color: [1.0, 0.85, 0.6],
};

const SPOT_LIGHT = {
  position: [0.0, 3.0, 1.5],
  target: [0.0, 0.0, 0.0],
  color: [1.6, 1.15, 0.6],
  innerAngleDeg: 12,
  outerAngleDeg: 18,
};

const MATERIAL = {
  ka: 1.0,
  kd: 0.9,
  ks: 0.6,
  shininess: 32.0,
  specularColor: [1, 1, 1],
};

const RAYTRACE = {
  defaultMirror: 0.6,
  groundHalfSize: 8,
  groundGap: 0.002,
  groundNormal: [0, 1, 0],
};

const VERTEX_GROUPS = {
  aDirection: [1.0, -0.6, -0.5],
  bDirection: [-1.0, -0.6, -0.5],
  aColor: '#ff8c33',
  bColor: '#3399ff',
};
const SPLIT_MODES = { alternate: 0, random: 1, halves: 2 };

const MATRIX_UNIFORMS = ['uModel', 'uView', 'uProjection', 'uNormalMatrix'];
const SURFACE_UNIFORMS = ['uTexture', 'uHasTexture', 'uFallbackColor'];
const MATERIAL_UNIFORMS = ['uCameraPosition', 'uAmbientColor', 'uKa', 'uKd', 'uKs', 'uShininess', 'uSpecularColor'];

const SHADERS = {
  standard: {
    vertex: standardVertexShaderSource,
    fragment: standardFragmentShaderSource,
    uniforms: [
      ...MATRIX_UNIFORMS, ...SURFACE_UNIFORMS, ...MATERIAL_UNIFORMS, 'uTime',
      'uDirLightDirection', 'uDirLightColor',
      'uPointLightPosition', 'uPointLightColor',
      'uSpotLightPosition', 'uSpotLightDirection', 'uSpotLightColor', 'uSpotInnerCos', 'uSpotOuterCos',
    ],
  },
  raytrace: {
    vertex: raytraceVertexShaderSource,
    fragment: raytracefragmentShaderSource,
    uniforms: [
      ...MATRIX_UNIFORMS, ...SURFACE_UNIFORMS, ...MATERIAL_UNIFORMS, 'uTime',
      'uPointLightPosition', 'uPointLightColor',
      'uMirror', 'uPlanePoint', 'uPlaneNormal', 'uIsGround',
    ],
  },
  vertex: {
    vertex: vertexbasedVertexShaderSource,
    fragment: vertexbasedFragmentShaderSource,
    uniforms: [
      ...MATRIX_UNIFORMS, ...SURFACE_UNIFORMS, ...MATERIAL_UNIFORMS,
      'uSplitMode', 'uGroupADirection', 'uGroupAColor', 'uGroupBDirection', 'uGroupBColor',
      'uShowOutlines',
    ],
  },
};

const lightsOn = { directional: false, point: false, spot: false };
const LIGHT_KEYS = { '1': 'directional', '2': 'point', '3': 'spot' };

const ui = {
  texture: DEFAULT_TEXTURE,
  lightScale: 1.0,
  shininessScale: 1.0,
  shader: 'standard',
  mirror: RAYTRACE.defaultMirror,
  splitMode: 'alternate',
  groupAColor: hexToRgb(VERTEX_GROUPS.aColor),
  groupBColor: hexToRgb(VERTEX_GROUPS.bColor),
  showOutlines: false,
};

let gl;
let programs = {};
let camera;
let models = {};
let currentModelName = DEFAULT_MODEL;
let textures = {};
let ground;

main().catch(showError);

async function main() {
  const canvas = document.getElementById('glcanvas');
  gl = getWebGL2Context(canvas);
  gl.enable(gl.DEPTH_TEST);

  for (const [name, shader] of Object.entries(SHADERS)) {
    const program = createProgram(gl, shader.vertex.trim(), shader.fragment.trim());
    programs[name] = { program, uniforms: getUniforms(gl, program, shader.uniforms) };
  }

  camera = new OrbitCamera(canvas);

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const light = LIGHT_KEYS[e.key];
    if (light) lightsOn[light] = !lightsOn[light];
  });

  await loadScene();
  ground = uploadGround();

  setupControls();

  requestAnimationFrame(render);
}

function setupControls() {
  const byId = (id) => document.getElementById(id);
  const textureSelect = byId('texture-select');

  const modelSelect = byId('model-select');
  modelSelect.value = currentModelName;
  modelSelect.addEventListener('change', () => {
    currentModelName = modelSelect.value;
    ui.texture = MODELS[currentModelName].defaultTexture;
    textureSelect.value = ui.texture;
    camera.reset();
  });

  const lightSlider = byId('light-intensity');
  const shininessSlider = byId('shininess');

  const shaderSelect = byId('shader-select');
  const mirrorSlider = byId('mirror');
  const splitSelect = byId('split-select');
  const groupAInput = byId('group-a-color');
  const groupBInput = byId('group-b-color');
  const outlinesCheck = byId('show-outlines');
  const paramBlocks = document.querySelectorAll('.shader-params');

  textureSelect.value = ui.texture;
  lightSlider.value = ui.lightScale;
  shininessSlider.value = ui.shininessScale;
  shaderSelect.value = ui.shader;
  mirrorSlider.value = ui.mirror;
  splitSelect.value = ui.splitMode;
  groupAInput.value = VERTEX_GROUPS.aColor;
  groupBInput.value = VERTEX_GROUPS.bColor;
  outlinesCheck.checked = ui.showOutlines;

  const showValues = () => {
    byId('light-intensity-value').textContent = `${ui.lightScale.toFixed(1)}×`;
    byId('shininess-value').textContent =
      `${ui.shininessScale.toFixed(1)}× (${Math.round(MATERIAL.shininess * ui.shininessScale)})`;
    byId('mirror-value').textContent = `${Math.round(ui.mirror * 100)}%`;
  };
  const showShaderParams = () => {
    paramBlocks.forEach((block) => { block.hidden = block.dataset.shader !== ui.shader; });
  };
  showValues();
  showShaderParams();

  textureSelect.addEventListener('change', () => { ui.texture = textureSelect.value; });
  lightSlider.addEventListener('input', () => { ui.lightScale = Number(lightSlider.value); showValues(); });
  shininessSlider.addEventListener('input', () => { ui.shininessScale = Number(shininessSlider.value); showValues(); });

  shaderSelect.addEventListener('change', () => { ui.shader = shaderSelect.value; showShaderParams(); });
  mirrorSlider.addEventListener('input', () => { ui.mirror = Number(mirrorSlider.value); showValues(); });
  splitSelect.addEventListener('change', () => { ui.splitMode = splitSelect.value; });
  groupAInput.addEventListener('input', () => { ui.groupAColor = hexToRgb(groupAInput.value); });
  groupBInput.addEventListener('input', () => { ui.groupBColor = hexToRgb(groupBInput.value); });
  outlinesCheck.addEventListener('change', () => { ui.showOutlines = outlinesCheck.checked; });

  for (const el of [modelSelect, textureSelect, shaderSelect, splitSelect, outlinesCheck]) {
    el.addEventListener('change', () => el.blur());
  }
}

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

async function loadScene() {
  const modelNames = Object.keys(MODELS);
  const textureNames = Object.keys(TEXTURES);

  const [objTexts, images] = await Promise.all([
    Promise.all(modelNames.map((name) => loadText(MODELS[name].obj))),
    Promise.all(textureNames.map((name) => loadImage(TEXTURES[name]))),
  ]);

  modelNames.forEach((name, i) => { models[name] = uploadModel(parseOBJ(objTexts[i])); });
  textureNames.forEach((name, i) => { textures[name] = createTexture(gl, images[i]); });
  camera.reset();
}

function uploadModel(mesh) {
  return {
    indexed: uploadIndexed(mesh),
    expanded: uploadExpanded(mesh),
    hasUVs: mesh.hasUVs,
    minY: lowestY(mesh.positions),
  };
}

function uploadIndexed(mesh) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, mesh.positions, 3),
    createAttributeBuffer(gl, ATTRIB.normal, mesh.normals, 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, mesh.uvs, 2),
    createIndexBuffer(gl, mesh.indices),
  ];
  gl.bindVertexArray(null);
  return { vao, buffers, indexCount: mesh.indices.length };
}

function uploadExpanded(mesh) {
  const count = mesh.indices.length;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const barycentric = new Float32Array(count * 3);
  const vertexInfo = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const v = mesh.indices[i];
    positions.set(mesh.positions.subarray(v * 3, v * 3 + 3), i * 3);
    normals.set(mesh.normals.subarray(v * 3, v * 3 + 3), i * 3);
    uvs.set(mesh.uvs.subarray(v * 2, v * 2 + 2), i * 2);
    barycentric[i * 3 + (i % 3)] = 1;
    vertexInfo[i * 2] = v;
    vertexInfo[i * 2 + 1] = randomFor(v);
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, positions, 3),
    createAttributeBuffer(gl, ATTRIB.normal, normals, 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, uvs, 2),
    createAttributeBuffer(gl, ATTRIB.barycentric, barycentric, 3),
    createAttributeBuffer(gl, ATTRIB.vertexInfo, vertexInfo, 2),
  ];
  gl.bindVertexArray(null);
  return { vao, buffers, vertexCount: count };
}

function randomFor(n) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function lowestY(positions) {
  let minY = Infinity;
  for (let i = 1; i < positions.length; i += 3) minY = Math.min(minY, positions[i]);
  return minY;
}

function uploadGround() {
  const s = RAYTRACE.groundHalfSize;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, new Float32Array([-s, 0, -s,  s, 0, -s,  s, 0, s,  -s, 0, s]), 3),
    createAttributeBuffer(gl, ATTRIB.normal, new Float32Array([0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0]), 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, new Float32Array([0, 0,  1, 0,  1, 1,  0, 1]), 2),
    createIndexBuffer(gl, new Uint32Array([0, 1, 2,  0, 2, 3])),
  ];
  gl.bindVertexArray(null);
  return { vao, buffers, indexCount: 6 };
}

const OFF = [0, 0, 0];
const IDENTITY4 = mat4.create();
const IDENTITY3 = mat3.create();

function lightColor(isOn, color) {
  return isOn ? color.map((c) => c * ui.lightScale) : OFF;
}

function render(timeMs) {
  const time = (timeMs / 1000) % TIME_WRAP_SECONDS;

  resizeCanvasToDisplaySize(gl.canvas);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(...BACKGROUND_COLOR);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const aspect = gl.canvas.width / gl.canvas.height;
  const angle = time * POINT_LIGHT.orbitSpeed;
  const frame = {
    time,
    view: camera.getViewMatrix(),
    projection: mat4.perspective(mat4.create(), FIELD_OF_VIEW, aspect, 0.05, 100),
    model: models[currentModelName],
    texture: textures[ui.texture],
    pointPosition: [
      POINT_LIGHT.orbitRadius * Math.cos(angle),
      POINT_LIGHT.orbitHeight,
      POINT_LIGHT.orbitRadius * Math.sin(angle),
    ],
  };

  if (ui.shader === 'raytrace') drawRayTraced(frame);
  else if (ui.shader === 'vertex') drawNearestVertex(frame);
  else drawStandard(frame);

  requestAnimationFrame(render);
}

function setCommonUniforms(u, frame) {
  gl.uniformMatrix4fv(u.uModel, false, IDENTITY4);
  gl.uniformMatrix4fv(u.uView, false, frame.view);
  gl.uniformMatrix4fv(u.uProjection, false, frame.projection);
  gl.uniformMatrix3fv(u.uNormalMatrix, false, IDENTITY3);
  gl.uniform1f(u.uTime, frame.time);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, frame.texture);
  gl.uniform1i(u.uTexture, 0);
  gl.uniform1i(u.uHasTexture, frame.model.hasUVs ? 1 : 0);
  gl.uniform3fv(u.uFallbackColor, FALLBACK_COLOR);

  gl.uniform3fv(u.uCameraPosition, camera.getPosition());
  gl.uniform3fv(u.uAmbientColor, AMBIENT_COLOR);
  gl.uniform1f(u.uKa, MATERIAL.ka);
  gl.uniform1f(u.uKd, MATERIAL.kd);
  gl.uniform1f(u.uKs, MATERIAL.ks * ui.shininessScale);
  gl.uniform1f(u.uShininess, MATERIAL.shininess * ui.shininessScale);
  gl.uniform3fv(u.uSpecularColor, MATERIAL.specularColor);
}

function drawStandard(frame) {
  const { program, uniforms: u } = programs.standard;
  gl.useProgram(program);
  setCommonUniforms(u, frame);

  gl.uniform3fv(u.uDirLightDirection, DIR_LIGHT.direction);
  gl.uniform3fv(u.uDirLightColor, lightColor(lightsOn.directional, DIR_LIGHT.color));

  gl.uniform3fv(u.uPointLightPosition, frame.pointPosition);
  gl.uniform3fv(u.uPointLightColor, lightColor(lightsOn.point, POINT_LIGHT.color));

  const spotDirection = vec3.subtract(vec3.create(), SPOT_LIGHT.target, SPOT_LIGHT.position);
  gl.uniform3fv(u.uSpotLightPosition, SPOT_LIGHT.position);
  gl.uniform3fv(u.uSpotLightDirection, spotDirection);
  gl.uniform3fv(u.uSpotLightColor, lightColor(lightsOn.spot, SPOT_LIGHT.color));
  gl.uniform1f(u.uSpotInnerCos, Math.cos(SPOT_LIGHT.innerAngleDeg * Math.PI / 180));
  gl.uniform1f(u.uSpotOuterCos, Math.cos(SPOT_LIGHT.outerAngleDeg * Math.PI / 180));

  const { vao, indexCount } = frame.model.indexed;
  gl.bindVertexArray(vao);
  gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);
}

function drawRayTraced(frame) {
  const { program, uniforms: u } = programs.raytrace;
  gl.useProgram(program);
  setCommonUniforms(u, frame);

  gl.uniform3fv(u.uPointLightPosition, frame.pointPosition);
  gl.uniform3fv(u.uPointLightColor, lightColor(lightsOn.point, POINT_LIGHT.color));

  const groundY = frame.model.minY - RAYTRACE.groundGap;
  gl.uniform3fv(u.uPlanePoint, [0, groundY, 0]);
  gl.uniform3fv(u.uPlaneNormal, RAYTRACE.groundNormal);
  gl.uniform1f(u.uMirror, ui.mirror);

  gl.uniform1i(u.uIsGround, 0);
  const { vao, indexCount } = frame.model.indexed;
  gl.bindVertexArray(vao);
  gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);

  gl.uniform1i(u.uIsGround, 1);
  gl.uniformMatrix4fv(u.uModel, false, mat4.fromTranslation(mat4.create(), [0, groundY, 0]));
  gl.bindVertexArray(ground.vao);
  gl.drawElements(gl.TRIANGLES, ground.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);
}

function drawNearestVertex(frame) {
  const { program, uniforms: u } = programs.vertex;
  gl.useProgram(program);
  setCommonUniforms(u, frame);

  gl.uniform1i(u.uSplitMode, SPLIT_MODES[ui.splitMode]);
  gl.uniform3fv(u.uGroupADirection, VERTEX_GROUPS.aDirection);
  gl.uniform3fv(u.uGroupAColor, lightColor(true, ui.groupAColor));
  gl.uniform3fv(u.uGroupBDirection, VERTEX_GROUPS.bDirection);
  gl.uniform3fv(u.uGroupBColor, lightColor(true, ui.groupBColor));
  gl.uniform1i(u.uShowOutlines, ui.showOutlines ? 1 : 0);

  const { vao, vertexCount } = frame.model.expanded;
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
  gl.bindVertexArray(null);
}
