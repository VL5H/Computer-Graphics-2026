import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, getUniforms, createAttributeBuffer, createIndexBuffer, createTexture,
  OrbitCamera,
} from './gl_helpers.js';
import { basicVertexShaderSource, basicFragmentShaderSource } from './shaders.js';

const { mat3, mat4 } = glMatrix;

const MODELS = {
  teapot: { obj: 'models/teapot.obj', texture: 'models/bricks.png' },
  spot:   { obj: 'models/spot.obj',   texture: 'models/spot_texture.png' },
};
const DEFAULT_MODEL = 'teapot';

const ATTRIB = { position: 0, normal: 1, texCoord: 2 };

const BACKGROUND_COLOR = [0.02, 0.02, 0.06, 1.0];
const FALLBACK_COLOR = [1.0, 0.0, 1.0];
const FIELD_OF_VIEW = (45 * Math.PI) / 180;

const TIME_WRAP_SECONDS = 1000;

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

  program = createProgram(gl, basicVertexShaderSource.trim(), basicFragmentShaderSource.trim());
  uniforms = getUniforms(gl, program, [
    'uModel', 'uView', 'uProjection', 'uNormalMatrix',
    'uTexture', 'uHasTexture', 'uFallbackColor', 'uTime',
  ]);

  camera = new OrbitCamera(canvas);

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

function render(timeMs) {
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
  gl.uniform1f(uniforms.uTime, (timeMs / 1000) % TIME_WRAP_SECONDS);

  const current = models[currentModelName];

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, current.texture);
  gl.uniform1i(uniforms.uTexture, 0);
  gl.uniform1i(uniforms.uHasTexture, current.hasUVs ? 1 : 0);
  gl.uniform3fv(uniforms.uFallbackColor, FALLBACK_COLOR);

  gl.bindVertexArray(current.vao);
  gl.drawElements(gl.TRIANGLES, current.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);

  requestAnimationFrame(render);
}
