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

const MOUSE_CHAOS = {
  pixelsPerChange: 50,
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
  setupMouseChaos();

  requestAnimationFrame(render);
}

const controls = {};

function setupControls() {
  const byId = (id) => document.getElementById(id);
  Object.assign(controls, {
    model: byId('model-select'),
    texture: byId('texture-select'),
    light: byId('light-intensity'),
    shininess: byId('shininess'),
    shader: byId('shader-select'),
    mirror: byId('mirror'),
    split: byId('split-select'),
    groupA: byId('group-a-color'),
    groupB: byId('group-b-color'),
    outlines: byId('show-outlines'),
  });
  const c = controls;

  syncControls();

  c.model.addEventListener('change', () => {
    currentModelName = c.model.value;
    ui.texture = MODELS[currentModelName].defaultTexture;
    camera.reset();
    syncControls();
  });
  c.texture.addEventListener('change', () => { ui.texture = c.texture.value; });
  c.light.addEventListener('input', () => { ui.lightScale = Number(c.light.value); syncControls(); });
  c.shininess.addEventListener('input', () => { ui.shininessScale = Number(c.shininess.value); syncControls(); });

  c.shader.addEventListener('change', () => { ui.shader = c.shader.value; syncControls(); });
  c.mirror.addEventListener('input', () => { ui.mirror = Number(c.mirror.value); syncControls(); });
  c.split.addEventListener('change', () => { ui.splitMode = c.split.value; });
  c.groupA.addEventListener('input', () => { ui.groupAColor = hexToRgb(c.groupA.value); });
  c.groupB.addEventListener('input', () => { ui.groupBColor = hexToRgb(c.groupB.value); });
  c.outlines.addEventListener('change', () => { ui.showOutlines = c.outlines.checked; });

  for (const el of [c.model, c.texture, c.shader, c.split, c.outlines]) {
    el.addEventListener('change', () => el.blur());
  }
}

function syncControls() {
  const c = controls;
  c.model.value = currentModelName;
  c.texture.value = ui.texture;
  c.light.value = ui.lightScale;
  c.shininess.value = ui.shininessScale;
  c.shader.value = ui.shader;
  c.mirror.value = ui.mirror;
  c.split.value = ui.splitMode;
  c.groupA.value = rgbToHex(ui.groupAColor);
  c.groupB.value = rgbToHex(ui.groupBColor);
  c.outlines.checked = ui.showOutlines;

  document.getElementById('light-intensity-value').textContent = `${ui.lightScale.toFixed(1)}×`;
  document.getElementById('shininess-value').textContent =
    `${ui.shininessScale.toFixed(1)}× (${Math.round(MATERIAL.shininess * ui.shininessScale)})`;
  document.getElementById('mirror-value').textContent = `${Math.round(ui.mirror * 100)}%`;

  document.querySelectorAll('.shader-params').forEach((block) => {
    block.hidden = block.dataset.shader !== ui.shader;
  });
}

let mouseDistance = 0;
let dragPointer = null;
let lastMouse = null;
let lastChanged = null;
let changeCount = 0;

function setupMouseChaos() {
  const canvas = gl.canvas;

  canvas.addEventListener('pointerdown', (e) => {
    dragPointer = e.pointerId;
    lastMouse = { x: e.clientX, y: e.clientY };
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== dragPointer) return;
    mouseDistance += Math.hypot(e.clientX - lastMouse.x, e.clientY - lastMouse.y);
    lastMouse = { x: e.clientX, y: e.clientY };
    while (mouseDistance >= MOUSE_CHAOS.pixelsPerChange) {
      mouseDistance -= MOUSE_CHAOS.pixelsPerChange;
      changeRandomSetting();
    }
  });

  const endDrag = (e) => { if (e.pointerId === dragPointer) dragPointer = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
}

const SETTINGS = [
  { label: 'Model', change: () => {
      currentModelName = pickOther(Object.keys(MODELS), currentModelName);
      return optionText(controls.model, currentModelName);
    } },
  { label: 'Texture', change: () => {
      ui.texture = pickOther(Object.keys(TEXTURES), ui.texture);
      return optionText(controls.texture, ui.texture);
    } },
  { label: 'Light intensity', change: () => {
      ui.lightScale = randomSliderValue(controls.light, ui.lightScale);
      return `${ui.lightScale.toFixed(1)}×`;
    } },
  { label: 'Shininess', change: () => {
      ui.shininessScale = randomSliderValue(controls.shininess, ui.shininessScale);
      return `${ui.shininessScale.toFixed(1)}×`;
    } },
  { label: 'Shader', change: () => {
      ui.shader = pickOther(Object.keys(SHADERS), ui.shader);
      return optionText(controls.shader, ui.shader);
    } },
  { label: 'Mirror', change: () => {
      ui.mirror = randomSliderValue(controls.mirror, ui.mirror);
      return `${Math.round(ui.mirror * 100)}%`;
    } },
  { label: 'Vertex groups', change: () => {
      ui.splitMode = pickOther(Object.keys(SPLIT_MODES), ui.splitMode);
      return optionText(controls.split, ui.splitMode);
    } },
  { label: 'Group A light', change: () => {
      ui.groupAColor = randomColor();
      return rgbToHex(ui.groupAColor);
    } },
  { label: 'Group B light', change: () => {
      ui.groupBColor = randomColor();
      return rgbToHex(ui.groupBColor);
    } },
  { label: 'Cell outlines', change: () => {
      ui.showOutlines = !ui.showOutlines;
      return ui.showOutlines ? 'on' : 'off';
    } },
  { label: 'Directional light', change: () => toggleLight('directional') },
  { label: 'Point light', change: () => toggleLight('point') },
  { label: 'Spot light', change: () => toggleLight('spot') },
];

function changeRandomSetting() {
  const candidates = SETTINGS.filter((setting) => setting !== lastChanged);
  const setting = candidates[Math.floor(Math.random() * candidates.length)];
  const value = setting.change();
  lastChanged = setting;
  changeCount++;

  syncControls();
  document.getElementById('chaos-count').textContent = changeCount;
  document.getElementById('chaos-last').textContent = `${setting.label} → ${value}`;
}

function toggleLight(name) {
  lightsOn[name] = !lightsOn[name];
  return lightsOn[name] ? 'on' : 'off';
}

function pickOther(list, current) {
  const others = list.filter((item) => item !== current);
  return others[Math.floor(Math.random() * others.length)];
}

function randomSliderValue(slider, current) {
  const min = Number(slider.min), max = Number(slider.max), step = Number(slider.step);
  const steps = Math.round((max - min) / step);
  let value;
  do {
    value = Number((min + Math.floor(Math.random() * (steps + 1)) * step).toFixed(6));
  } while (value === current);
  return value;
}

function randomColor() {
  const hue = Math.random() * 6;
  const x = 1 - Math.abs((hue % 2) - 1);
  const [r, g, b] = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]][Math.floor(hue)];
  return [r, g, b].map((v) => 0.15 + 0.85 * v);
}

function optionText(select, value) {
  const option = [...select.options].find((o) => o.value === value);
  return option ? option.textContent : value;
}

function rgbToHex(rgb) {
  return '#' + rgb.map((v) => Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, '0')).join('');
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
