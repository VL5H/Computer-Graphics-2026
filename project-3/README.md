# Project 3: Graphics-BLINK - A Computer Graphics festival of light and art

## Initial Design Plan

The initial design idea for this project was to have a single object as the main focus on the canvas with UI controls positioned around it so that user could customize the object's appearance. 

Design sketches and ideation were conditioned on paper as seen below:
(Design Sketch Image)

Preliminary code implementation was done using the given starter code as well as the Ray-Tracing Extra Credit Assignment as a base. 

## Project Description and Usage

The project features 5 distinct levels that each build on each other to display more complex computer graphics principles.

### Level 0

Level 0 features the two given models:
1. Spot the Cow: Keenan Crane, public domain [model repository](https://www.cs.cmu.edu/~kmcrane/Projects/ModelRepository/)
2. Utah Teapot: Univ. of Utah [CS 4600](https://graphics.cs.utah.edu/courses/cs4600/fall2026/?prj=4) (Cem Yuksel); Martin Newell's 1975 Utah teapot.

The models are rendered directly to the canvas with a single texture and no lighting or material models to account for lighting effects.

The model can be rotated around by clicking and dragging and zoomed in and out via the scroll wheel. 

Pressing the "r" key resets the view back to default. 

Pressing the "shift" key and then dragging the model moves the model around on the screen.

You can select your desired model using the drop-down directly below the instructions.

You can select you desired level by using the drop-down in the top right corner.

<img width="1911" height="1026" alt="image" src="https://github.com/user-attachments/assets/bd4764d9-8822-48c8-9668-acf062be648f" /> 

<img width="1915" height="1025" alt="image" src="https://github.com/user-attachments/assets/94c9e283-1a8f-4aed-bcf8-49e7e55ad60b" />

### Level 1

Level 1 features the same two models as level 0 but now with added logic for lighting and material models via the Phong method.

Lighting direction can be selected with the following controls:
- 1 Key: Directional light (warm, from directly above)
- 2 Key: Point light (warm, circles the model)
- 3 Key: Spot light (warm cone from above-front)

The remaining controls are the same as the previous level.
<img width="1910" height="1025" alt="image" src="https://github.com/user-attachments/assets/5b94b84a-2af5-41d7-8d44-d26cc687c258" />

<img width="1915" height="1032" alt="image" src="https://github.com/user-attachments/assets/159a4b32-84a8-4d1c-bd81-7517712eece6" />

### Level 2

Level 2 features the same models, movement controls, and lighting controls as level 1.

However, users now have the ability to change the texture of the models using the drop-down menu in the right of the screen. Users can also increase the intensity of the lighting as well as the shininess of the model's texture using the slider bars directly under the texture selector.

<img width="1907" height="1026" alt="image" src="https://github.com/user-attachments/assets/86642100-10a2-48b7-b87b-7b0a44da8c19" />

### Level 3

Level 3 features the same models, movement controls, lighting controls, and user customization options as level 2.

However, users can now select different fragment shaders to be used when coloring the model. 
The shader options are:
1. Standard (Phong) - The standard shader used in previous levels.
2. Ray Traced Mirror - Gives the object a mirror finish that reflect the light. Note: only the second lighting option "Point light (warm, circles the model)" available with this shader because of how ray tracing works.
3. Nearest Vertex - Shades each fragment based on the color of either a random nearby vertex, alternating vertexes, or half the left and right vertex of the given fragment. Note: only the 3rd lighting option "Spot light (warm cone from above-front)" is available with this shader.

Shader controls can be from the drop-down menu directly below the texture, light intensity, and shininess menu.

<img width="1916" height="1022" alt="image" src="https://github.com/user-attachments/assets/9d9ff0f7-14e7-44c7-9244-50c065889794" />

<img width="1912" height="1031" alt="image" src="https://github.com/user-attachments/assets/5020e98a-7ee0-4b43-9fc4-92c6a06e4d19" />

<img width="1910" height="1016" alt="image" src="https://github.com/user-attachments/assets/7031821c-bd25-46da-8300-a6f75cb98752" />

### Level 4

Level 4 takes all of the features from level 3 and combines them into a user-interaction based light show. By clicking and dragging to move the model, every 50 pixels worth of cursor movement in any direction will cause a random setting to be set to a random value (but never the same setting twice in a row). The cycling of settings will continue until the user stops holding down the right-click. 

Examples:

<img width="1911" height="1022" alt="image" src="https://github.com/user-attachments/assets/e27961cb-bd39-47bb-ab88-109fa18102c6" />

<img width="1915" height="1026" alt="image" src="https://github.com/user-attachments/assets/240e5953-eef8-499e-b49c-3b8531a77427" />

<img width="1910" height="1018" alt="image" src="https://github.com/user-attachments/assets/73b5098d-73e6-4fc5-8c71-05776015203c" />


## Implementation Documentation and Course Concept Connection

This project is implemented entirely in HTML, CSS, and JavaScript with the native WebGL library as the main driver (in this case WebGL 2.0). Matrix math is handled by the gl-matrix library (`lib/gl-matrix-min.js`).

Each level is its own page (`index.html`, `level1.html` … `level4.html`) with its own script (`script0.js` … `script4.js`). Every level script imports three shared files:

**gl_helpers.js** - the WebGL setup functions:

    loadText() / loadImage() - load the OBJ model files and texture images
    getWebGL2Context() - gets the WebGL 2 context from the canvas
    resizeCanvasToDisplaySize() - keeps the canvas resolution matched to the window
    createProgram() - compiles a vertex and fragment shader and links them into a WebGL "program"
    getUniforms() - looks up the location of each uniform a shader expects
    createAttributeBuffer() - copies one vertex attribute (positions, normals, etc.) into GPU memory
    createIndexBuffer() - copies the triangle indices into GPU memory
    createTexture() - uploads an image as a texture with mipmaps and REPEAT wrapping
    OrbitCamera - the camera: drag to orbit, Shift/right-drag to pan, scroll to zoom, R to reset

**obj-loader.js** - `parseOBJ()` reads an OBJ file into position, normal, texture coordinate, and index arrays. If a model has no normals (Spot the cow) it calculates smooth normals by averaging the normals of every triangle touching a vertex. Every model is centered and scaled into the cube -1..1 so the same camera works for all of them.

**shaders.js** - the GLSL source for every shader pair:

    basicVertexShaderSource / basicFragmentShaderSource - texture color only, no lighting (Level 0)
    standardVertexShaderSource / standardFragmentShaderSource - Phong lighting (Levels 1-4)
    raytraceVertexShaderSource / raytracefragmentShaderSource - ray traced mirror reflections (Levels 3-4)
    vertexbasedVertexShaderSource / vertexbasedFragmentShaderSource - nearest-vertex coloring (Levels 3-4)

Every level draws one of two models, the Utah teapot or Spot the cow, chosen from the Model dropdown in the info box. Both models are loaded at startup, so switching between them is instant.

### Level 0 - Textured Model

The selected model is drawn with the basic shaders: each fragment is just the texture color at its texture coordinate. The teapot uses the brick texture and Spot uses its own texture.

### Level 1 - Phong Lighting

The standard fragment shader uses the Phong light and material model from class. Each fragment's color is an ambient term plus a diffuse and a specular term from each light:

    color = ka * ambient * base + sum over lights of: lightColor * (kd * base * max(N·L, 0) + ks * max(R·V, 0)^shininess)

where `R = reflect(-L, N)`. There are three warm-colored lights, each toggled by a key (all start off):

    1 - Directional light: parallel rays pointing straight down from above the model
    2 - Point light: orbits the model, fading with distance by 1 / (1 + 0.05 * d²)
    3 - Spot light: a point light limited to a cone; smoothstep() between a 12° inner and 18° outer angle gives a soft edge

A light is switched off by sending its color as (0, 0, 0), so the shader needs no on/off flags. Because the teapot is open (no back-face culling), the normal is flipped to face the viewer whenever `dot(N, V) < 0`.

The material values used:

```js
const MATERIAL = {
  ka: 1.0,
  kd: 0.9,
  ks: 0.6,
  shininess: 32.0,
  specularColor: [1, 1, 1],
};
```

### Level 2 - Lighting, Material and Texture Controls

A control panel adds three options:

    Texture - magma, bricks, water, stone, lightning, or Spot's own texture (all preloaded at startup)
    Light Intensity - scales every light's color from 1x to 3x the default
    Shininess - scales both the Phong exponent (32 to 320) and ks from 1x to 10x

The intensity slider simply multiplies each light's color before it is sent to the shader:

```js
function lightColor(isOn, color) {
  return isOn ? color.map((c) => c * ui.lightScale) : OFF;
}
```

Shininess also scales ks because a higher exponent alone only makes the highlight smaller, which was hard to see.

### Level 3 - Swappable Shaders

A Shader Options panel switches between three shader programs. As the project description requires, all three are compiled once at startup and the selected one is swapped in with `useProgram()` each frame.

**Standard (Phong)** - the Level 1/2 lighting.

**Ray Traced Mirror** - the model is rasterized normally, then each fragment traces a reflection ray (`reflect(-V, N)`) into a simple analytic scene: a checkerboard ground plane and a sky gradient. The ray-plane intersection is the one learned in class, `t = dot(n, q - p) / dot(n, d)`. The reflection is mixed with Blinn-Phong shading from the point light by a user-controlled Mirror slider (0-100%). The ground quad is drawn by the same program and placed just under the model's lowest point.

**Nearest Vertex** - every fragment takes the color of the nearest vertex of its triangle. To know which corner is nearest, every triangle gets three vertices of its own, plus two extra vertex attribute buffers:

    aBarycentric - (1,0,0), (0,1,0) or (0,0,1): which corner of its triangle the vertex is
    aVertexInfo  - the vertex's original index number, and a random 0-1 value fixed for that vertex

```js
for (let i = 0; i < count; i++) {
  const v = mesh.indices[i];
  positions.set(mesh.positions.subarray(v * 3, v * 3 + 3), i * 3);
  normals.set(mesh.normals.subarray(v * 3, v * 3 + 3), i * 3);
  uvs.set(mesh.uvs.subarray(v * 2, v * 2 + 2), i * 2);
  barycentric[i * 3 + (i % 3)] = 1;
  vertexInfo[i * 2] = v;
  vertexInfo[i * 2 + 1] = randomFor(v);
}
```

The vertex shader lights each vertex and passes its color only in the slot of its own corner (`vCorner0 = aBarycentric.x * color`, etc.). After interpolation, the fragment shader picks the corner with the largest barycentric weight and divides that weight back out, giving that vertex's exact color. The result is a mosaic of flat cells, one around each vertex.

`aVertexInfo` gives variable behavior within the model: it splits the vertices into two groups (alternating index, random, or left/right halves), and each group is lit by its own directional light (one from the left, one from the right) in a user-picked color. An optional cell outline darkens fragments where the two nearest corners are almost tied.

### Level 4 - Mouse-Driven Chaos

Level 4 ties all of the Level 3 settings to the user's mouse. Starting from the default values, every 50 pixels of click-and-drag movement on the canvas (while orbiting or panning the model) changes one random setting. Changes keep cycling as long as the user drags, and the same setting can never change twice in a row.

There are 13 settings: model, texture, light intensity, shininess, shader, mirror, vertex groups, both group light colors, cell outlines, and the three lights. Each is defined with a `change()` function that picks a new value different from the current one:

```js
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
```

Drag distance is measured in any direction with `Math.hypot(dx, dy)`, and leftover distance carries over to the next drag. The panels update after every change, so the user can see (and still adjust) the current values, and a status box at the bottom shows the change count and the last change made.

## Future Plans

In the future I plan to add more complex features such as the following:
1. More models for users to select from beyond the standard teapot and cow.
2. A live demonstration for level 4 that users can simply "press play" on and observe instead of clicking and dragging themselves.
3. More customization options for level 3/4 so that users can create increasingly complex and artistic visuals.
4. A potential level 5 where users can create their own custom models and shaders.

## Demo Video

[Link to Demo Video](project-3/Project_3_Demo_Video_12_7_2026.mp4)

**Note: You will most likely need to download the demo video as the file is too large for GitHub to display.**

