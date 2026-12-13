import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const surfaceModes = ['albedo', 'normal', 'roughness', 'metalness', 'depth'];

export function surfaceChannels(scene, subject, camera, manualBlueMats) {
  const mode = { value: 0 };
  const depthRange = { value: new T.Vector2() };
  const surfaces = [];
  const inspectionMats = new Map();

  // 对标 A04 (D01-WM2024-13-0066) 的中性维修手册灰模光影材质
  const clayMaterial = new T.MeshStandardMaterial({
    name: '灰模中性材质',
    color: 0x9aa0a6,
    roughness: 0.68,
    metalness: 0.04,
    side: T.FrontSide,
  });

  const matteMaterial = new T.MeshBasicMaterial({
    name: '剪影遮罩材质',
    color: 0xffffff,
    toneMapped: false,
    side: T.DoubleSide,
  });

  subject.traverse(part => {
    if (part.isMesh) {
      surfaces.push({
        part,
        original: part.material,
        manualRole: part.userData.manualRole || 'tank',
        isDecal: Boolean(part.userData.isDecal),
      });
    }
  });

  const studioParts = scene.children.filter(part => part.isMesh);
  const beautyBg = scene.background.clone();
  const manualBlueBg = new T.Color(0xe6ebee);
  const clayBg = new T.Color(0xdcdedf);
  const inspectionBg = new T.Color(0x212830);
  const matteBg = new T.Color(0x000000);

  const bounds = new T.Box3();
  const localBounds = new T.Box3();
  const point = new T.Vector3();

  function materialFor(original) {
    if (inspectionMats.has(original)) return inspectionMats.get(original);
    const material = original.clone();
    material.color = original.color;
    material.name = original.name + ' · 检视';
    material.toneMapped = false;
    material.transparent = false;
    material.opacity = 1;
    material.depthWrite = true;
    material.onBeforeCompile = shader => {
      shader.uniforms.washerMode = mode;
      shader.uniforms.washerDepthRange = depthRange;
      const preamble = 'uniform int washerMode;\nuniform vec2 washerDepthRange;\n';
      const beforeLighting = shader.fragmentShader.split('#include <lights_physical_fragment>')[0];
      shader.fragmentShader = preamble + beforeLighting + `
        vec3 value = diffuseColor.rgb;
        if (washerMode != 0) {
          vec3 data;
          if (washerMode == 1) data = normalize(normal) * 0.5 + 0.5;
          else if (washerMode == 2) data = vec3(roughnessFactor);
          else if (washerMode == 3) data = vec3(metalnessFactor);
          else data = vec3(1.0 - clamp((vViewPosition.z - washerDepthRange.x) /
                     max(0.001, washerDepthRange.y - washerDepthRange.x), 0.0, 1.0));
          value = sRGBTransferEOTF(vec4(data, 1.)).rgb;
        }
        gl_FragColor = vec4(value, 1.0);
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`;
    };
    material.customProgramCacheKey = () => 'washer-surface-channels';
    inspectionMats.set(original, material);
    return material;
  }

  function restoreOriginal() {
    for (const { part, original } of surfaces) {
      part.material = original;
      part.visible = true;
    }
    for (const part of studioParts) part.visible = true;
    scene.background = beautyBg;
  }

  function select(channel, captureMode = null) {
    if (captureMode === 'matte') {
      for (const { part, isDecal } of surfaces) {
        part.material = matteMaterial;
        part.visible = !isDecal;
      }
      for (const part of studioParts) part.visible = false;
      scene.background = matteBg;
      return;
    }

    if (captureMode === 'blockout' || channel === 'clay') {
      for (const { part, isDecal } of surfaces) {
        part.material = clayMaterial;
        part.visible = !isDecal;
      }
      for (const part of studioParts) part.visible = true;
      scene.background = clayBg;
      return;
    }

    if (channel === 'manual-blue') {
      for (const { part, manualRole, isDecal } of surfaces) {
        part.material = manualBlueMats[manualRole] || manualBlueMats.tank;
        part.visible = !isDecal;
      }
      for (const part of studioParts) part.visible = true;
      scene.background = manualBlueBg;
      return;
    }

    mode.value = surfaceModes.indexOf(channel);
    const inspection = mode.value >= 0;
    for (const { part, original, isDecal } of surfaces) {
      part.material = inspection ? materialFor(original) : original;
      part.visible = inspection ? !isDecal : true;
    }
    for (const part of studioParts) part.visible = !inspection;
    scene.background = inspection ? inspectionBg : beautyBg;
  }

  function updateDepth() {
    camera.updateMatrixWorld();
    subject.updateWorldMatrix(true, true);
    bounds.makeEmpty();
    subject.traverseVisible(part => {
      if (!part.isMesh || part.userData.isDecal) return;
      const source = part.geometry;
      if (!source.boundingBox) source.computeBoundingBox();
      bounds.union(localBounds.copy(source.boundingBox).applyMatrix4(part.matrixWorld));
    });
    if (bounds.isEmpty()) return;
    let near = Infinity;
    let far = -Infinity;
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          const depth = -point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
          near = Math.min(near, depth);
          far = Math.max(far, depth);
        }
      }
    }
    depthRange.value.set(Math.max(camera.near, near), Math.max(near + 0.01, far));
  }

  return { select, updateDepth, restoreOriginal };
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
  constructor(subject, camera) {
    super({
      uniforms: { tDiffuse: { value: null }, wireMask: { value: null }, wireOnly: { value: false } },
      vertexShader: `varying vec2 screenUv;
        void main(){screenUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D tDiffuse, wireMask;
        uniform bool wireOnly; varying vec2 screenUv;
        void main(){
          vec3 base=wireOnly ? vec3(.08,.11,.14) : texture2D(tDiffuse,screenUv).rgb;
          float lightness=dot(base,vec3(.2126,.7152,.0722));
          vec3 ink=mix(vec3(.48,.92,1.0),vec3(.04,.14,.18),smoothstep(.28,.72,lightness));
          float edge=texture2D(wireMask,screenUv).r;
          gl_FragColor=vec4(mix(base,ink,edge*(wireOnly ? 1. : .72)),1.);
        }`,
    });
    this.subject = subject;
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
          bary=barycentric;
          #include <begin_vertex>
          #include <project_vertex>
        }`,
      fragmentShader: `varying vec3 bary;
        void main(){
          vec3 gradient=max(fwidth(bary),vec3(.00001));
          vec3 distancePx=bary/gradient;
          vec3 edges=(1.-smoothstep(vec3(.06),vec3(.94),distancePx))/(1.+1.65*gradient);
          float edge=max(edges.x,max(edges.y,edges.z));
          if(edge<.018) discard;
          gl_FragColor=vec4(1.,1.,1.,edge);
        }`,
    });

    const geometries = new Map();
    this.subject.updateWorldMatrix(true, true);
    this.subject.traverse(part => {
      if (!part.isMesh || part.userData.isDecal) return;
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
    this.subject.updateWorldMatrix(true, true);
    for (const proxy of this.proxies.values()) proxy.visible = false;
    this.subject.traverseVisible(part => {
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
