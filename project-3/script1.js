import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, getUniforms, createAttributeBuffer, createIndexBuffer, createTexture,
  OrbitCamera,
} from './gl_helpers.js';
import { standardVertexShaderSource, standardFragmentShaderSource } from './shaders.js';

const { mat3, mat4, vec3 } = glMatrix;

const MODELS = {
  teapot: { obj: 'models/teapot.obj', texture: 'models/magma.png' },
  spot:   { obj: 'models/spot.obj',   texture: 'models/spot_texture.png' },
};
const DEFAULT_MODEL = 'teapot';

const ATTRIB = { position: 0, normal: 1, texCoord: 2 };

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

const lightsOn = { directional: false, point: false, spot: false };
const LIGHT_KEYS = { '1': 'directional', '2': 'point', '3': 'spot' };

let gl;
let program;
let uniforms;
let camera;
let models = {};
let currentModelName = DEFAULT_MODEL;

main().catch(showError);

async function main() {
  const canvas = document.getElementById('glcanvas');
  gl = getWebGL2Context(canvas);
  gl.enable(gl.DEPTH_TEST);

  program = createProgram(gl, standardVertexShaderSource.trim(), standardFragmentShaderSource.trim());
  uniforms = getUniforms(gl, program, [
    'uModel', 'uView', 'uProjection', 'uNormalMatrix',
    'uTexture', 'uHasTexture', 'uFallbackColor', 'uTime',
    'uAmbientColor',
    'uDirLightDirection', 'uDirLightColor',
    'uPointLightPosition', 'uPointLightColor',
    'uSpotLightPosition', 'uSpotLightDirection', 'uSpotLightColor',
    'uSpotInnerCos', 'uSpotOuterCos',
    'uCameraPosition',
    'uKa', 'uKd', 'uKs', 'uShininess', 'uSpecularColor',
  ]);

  camera = new OrbitCamera(canvas);

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const light = LIGHT_KEYS[e.key];
    if (light) lightsOn[light] = !lightsOn[light];
  });

  await loadScene();

  setupModelSelect();

  requestAnimationFrame(render);
}

async function loadScene() {
  const names = Object.keys(MODELS);

  const [objTexts, images] = await Promise.all([
    Promise.all(names.map((name) => loadText(MODELS[name].obj))),
    Promise.all(names.map((name) => loadImage(MODELS[name].texture))),
  ]);

  names.forEach((name, i) => { models[name] = uploadModel(parseOBJ(objTexts[i]), images[i]); });
  camera.reset();
}

function setupModelSelect() {
  const modelSelect = document.getElementById('model-select');
  modelSelect.value = currentModelName;
  modelSelect.addEventListener('change', () => {
    currentModelName = modelSelect.value;
    camera.reset();
    modelSelect.blur();
  });
}

function uploadModel(mesh, image) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, mesh.positions, 3),
    createAttributeBuffer(gl, ATTRIB.normal, mesh.normals, 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, mesh.uvs, 2),
    createIndexBuffer(gl, mesh.indices),
  ];
  gl.bindVertexArray(null);

  return {
    vao,
    buffers,
    indexCount: mesh.indices.length,
    texture: createTexture(gl, image),
    hasUVs: mesh.hasUVs,
  };
}

const OFF = [0, 0, 0];

function render(timeMs) {
  const time = (timeMs / 1000) % TIME_WRAP_SECONDS;

  resizeCanvasToDisplaySize(gl.canvas);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(...BACKGROUND_COLOR);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  const model = mat4.create();
  const view = camera.getViewMatrix();
  const aspect = gl.canvas.width / gl.canvas.height;
  const projection = mat4.perspective(mat4.create(), FIELD_OF_VIEW, aspect, 0.05, 100);
  const normalMatrix = mat3.normalFromMat4(mat3.create(), model);

  gl.useProgram(program);
  gl.uniformMatrix4fv(uniforms.uModel, false, model);
  gl.uniformMatrix4fv(uniforms.uView, false, view);
  gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
  gl.uniformMatrix3fv(uniforms.uNormalMatrix, false, normalMatrix);
  gl.uniform1f(uniforms.uTime, time);

  const current = models[currentModelName];

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, current.texture);
  gl.uniform1i(uniforms.uTexture, 0);
  gl.uniform1i(uniforms.uHasTexture, current.hasUVs ? 1 : 0);
  gl.uniform3fv(uniforms.uFallbackColor, FALLBACK_COLOR);

  gl.uniform3fv(uniforms.uAmbientColor, AMBIENT_COLOR);

  gl.uniform3fv(uniforms.uDirLightDirection, DIR_LIGHT.direction);
  gl.uniform3fv(uniforms.uDirLightColor, lightsOn.directional ? DIR_LIGHT.color : OFF);

  const angle = time * POINT_LIGHT.orbitSpeed;
  const pointPosition = [
    POINT_LIGHT.orbitRadius * Math.cos(angle),
    POINT_LIGHT.orbitHeight,
    POINT_LIGHT.orbitRadius * Math.sin(angle),
  ];
  gl.uniform3fv(uniforms.uPointLightPosition, pointPosition);
  gl.uniform3fv(uniforms.uPointLightColor, lightsOn.point ? POINT_LIGHT.color : OFF);

  const spotDirection = vec3.subtract(vec3.create(), SPOT_LIGHT.target, SPOT_LIGHT.position);
  gl.uniform3fv(uniforms.uSpotLightPosition, SPOT_LIGHT.position);
  gl.uniform3fv(uniforms.uSpotLightDirection, spotDirection);
  gl.uniform3fv(uniforms.uSpotLightColor, lightsOn.spot ? SPOT_LIGHT.color : OFF);
  gl.uniform1f(uniforms.uSpotInnerCos, Math.cos(SPOT_LIGHT.innerAngleDeg * Math.PI / 180));
  gl.uniform1f(uniforms.uSpotOuterCos, Math.cos(SPOT_LIGHT.outerAngleDeg * Math.PI / 180));

  gl.uniform3fv(uniforms.uCameraPosition, camera.getPosition());
  gl.uniform1f(uniforms.uKa, MATERIAL.ka);
  gl.uniform1f(uniforms.uKd, MATERIAL.kd);
  gl.uniform1f(uniforms.uKs, MATERIAL.ks);
  gl.uniform1f(uniforms.uShininess, MATERIAL.shininess);
  gl.uniform3fv(uniforms.uSpecularColor, MATERIAL.specularColor);

  gl.bindVertexArray(current.vao);
  gl.drawElements(gl.TRIANGLES, current.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);

  requestAnimationFrame(render);
}
