import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const surfaceModes = ['albedo', 'normal', 'roughness', 'metalness', 'depth'];

export function surfaceChannels(scene, subjects, camera) {
  const mode = { value: 0 };
  const depthRange = { value: new T.Vector2() };
  const surfaces = [];
  const materials = new Map();
  const clayMat = new T.MeshStandardMaterial({ name: '白模', color: 0xbac2bd, roughness: 0.72, metalness: 0.04 });

  subjects.traverse(part => {
    if (part.isMesh) surfaces.push({ part, original: part.material, visible: part.visible });
  });

  const studioParts = scene.children.filter(part => part.isMesh);
  const background = scene.background;
  const fog = scene.fog;
  const neutral = new T.Color(0x20272c);
  const bounds = new T.Box3();
  const localBounds = new T.Box3();
  const point = new T.Vector3();

  function materialFor(original) {
    if (materials.has(original)) return materials.get(original);
    const material = original.clone();
    material.color = original.color;
    material.name = original.name + ' · 检视';
    material.toneMapped = false;
    material.onBeforeCompile = shader => {
      shader.uniforms.walkerMode = mode;
      shader.uniforms.walkerDepthRange = depthRange;
      const preamble = 'uniform int walkerMode;\nuniform vec2 walkerDepthRange;\n';
      const beforeLighting = shader.fragmentShader.split('#include <lights_physical_fragment>')[0];
      shader.fragmentShader =
        preamble +
        beforeLighting +
        `
        vec3 value = diffuseColor.rgb;
        if (walkerMode != 0) {
          vec3 data;
          if (walkerMode == 1) data = normalize(normal) * 0.5 + 0.5;
          else if (walkerMode == 2) data = vec3(roughnessFactor);
          else if (walkerMode == 3) data = vec3(metalnessFactor);
          else data = vec3(1.0 - clamp((vViewPosition.z - walkerDepthRange.x) /
                     max(0.001, walkerDepthRange.y - walkerDepthRange.x), 0.0, 1.0));
          value = sRGBTransferEOTF(vec4(data, 1.0)).rgb;
        }
        gl_FragColor = vec4(value, diffuseColor.a);
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`;
    };
    material.customProgramCacheKey = () => 'walker-surface-channels';
    materials.set(original, material);
    return material;
  }

  function select(channel) {
    mode.value = surfaceModes.indexOf(channel);
    const inspection = mode.value >= 0;
    const isClay = channel === 'clay';
    for (const { part, original, visible } of surfaces) {
      if (isClay) {
        part.material = clayMat;
        part.visible = visible && !original.transparent;
      } else {
        part.material = inspection ? materialFor(original) : original;
        const geometric = channel === 'normal' || channel === 'depth';
        part.visible = visible && !(geometric && original.transparent);
      }
    }
    for (const part of studioParts) part.visible = !inspection;
    scene.background = inspection ? neutral : background;
    scene.fog = inspection ? null : fog;
  }

  function updateDepth() {
    camera.updateMatrixWorld();
    subjects.updateWorldMatrix(true, true);
    bounds.makeEmpty();
    subjects.traverseVisible(part => {
      if (!part.isMesh) return;
      const source = part.isInstancedMesh ? part : part.geometry;
      if (!source.boundingBox) source.computeBoundingBox();
      bounds.union(localBounds.copy(source.boundingBox).applyMatrix4(part.matrixWorld));
    });
    let near = Infinity;
    let far = -Infinity;
    for (const x of [bounds.min.x, bounds.max.x])
      for (const y of [bounds.min.y, bounds.max.y])
        for (const z of [bounds.min.z, bounds.max.z]) {
          const depth = -point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
          near = Math.min(near, depth);
          far = Math.max(far, depth);
        }
    depthRange.value.set(Math.max(camera.near, near), far);
  }

  return { select, updateDepth };
}

function triangleGeometry(source) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', source.getAttribute('position'));
  geometry.setIndex(source.index);
  const triangles = source.index ? geometry.toNonIndexed() : geometry;
  const count = triangles.getAttribute('position').count;
  const barycentric = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) barycentric[i * 3 + (i % 3)] = 1;
  triangles.setAttribute('barycentric', new T.BufferAttribute(barycentric, 3));
  return triangles;
}

export class WireOverlay extends ShaderPass {
  constructor(subjects, camera) {
    super({
      uniforms: { tDiffuse: { value: null }, wireMask: { value: null }, wireOnly: { value: false } },
      vertexShader: `varying vec2 screenUv;
        void main(){ screenUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse, wireMask;
        uniform bool wireOnly; varying vec2 screenUv;
        void main(){
          vec3 base = wireOnly ? vec3(0.06, 0.085, 0.105) : texture2D(tDiffuse, screenUv).rgb;
          float lightness = dot(base, vec3(0.2126, 0.7152, 0.0722));
          vec3 ink = mix(vec3(0.62, 0.96, 0.92), vec3(0.04, 0.11, 0.14), smoothstep(0.32, 0.76, lightness));
          float edge = texture2D(wireMask, screenUv).r;
          gl_FragColor = vec4(mix(base, ink, edge * (wireOnly ? 1.0 : 0.78)), 1.0);
        }`,
    });
    this.subjects = subjects;
    this.camera = camera;
    this.enabled = false;
    this.mask = new T.WebGLRenderTarget(1, 1, { generateMipmaps: false });
    this.uniforms.wireMask.value = this.mask.texture;
    this.clearColor = new T.Color();
  }

  createMeshes() {
    this.meshes = new T.Scene();
    this.proxies = new Map();
    this.depthMaterial = new T.MeshBasicMaterial({ colorWrite: false });
    this.edgeMaterial = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `attribute vec3 barycentric; varying vec3 bary;
        void main(){
          bary = barycentric;
          #include <begin_vertex>
          #include <project_vertex>
        }`,
      fragmentShader: `varying vec3 bary;
        void main(){
          vec3 gradient = max(fwidth(bary), vec3(0.00001));
          vec3 distancePx = bary / gradient;
          vec3 edges = (1.0 - smoothstep(vec3(0.06), vec3(0.94), distancePx)) / (1.0 + 1.65 * gradient);
          float edge = max(edges.x, max(edges.y, edges.z));
          if (edge < 0.018) discard;
          gl_FragColor = vec4(1.0, 1.0, 1.0, edge);
        }`,
    });
    const geometries = new Map();
    this.subjects.updateWorldMatrix(true, true);
    this.subjects.traverse(part => {
      if (!part.isMesh || part.material.transparent) return;
      let geometry = geometries.get(part.geometry);
      if (!geometry) {
        geometry = triangleGeometry(part.geometry);
        geometries.set(part.geometry, geometry);
      }
      const proxy = new T.Mesh(geometry, this.edgeMaterial);
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(part.matrixWorld);
      this.proxies.set(part, proxy);
      this.meshes.add(proxy);
    });
  }

  setSize(width, height) {
    this.mask.setSize(width, height);
  }

  render(renderer, writeBuffer, readBuffer, delta, stencil) {
    if (!this.meshes) this.createMeshes();
    this.subjects.updateWorldMatrix(true, true);
    for (const proxy of this.proxies.values()) proxy.visible = false;
    this.subjects.traverseVisible(part => {
      const proxy = this.proxies.get(part);
      if (proxy) {
        proxy.visible = true;
        proxy.matrix.copy(part.matrixWorld);
        proxy.matrixWorldNeedsUpdate = true;
      }
    });
    const autoClear = renderer.autoClear;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(this.mask);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      this.meshes.overrideMaterial = this.depthMaterial;
      renderer.render(this.meshes, this.camera);
      this.meshes.overrideMaterial = null;
      renderer.render(this.meshes, this.camera);
    } finally {
      this.meshes.overrideMaterial = null;
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.clearColor, clearAlpha);
    }
    super.render(renderer, writeBuffer, readBuffer, delta, stencil);
  }
}
