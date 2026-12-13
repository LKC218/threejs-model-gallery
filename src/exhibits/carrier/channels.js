import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const surfaceModes = ['albedo', 'normal', 'roughness', 'metalness', 'depth'];

// 材质通道复用原涂装、透明度、粗糙度与凹凸采样，绕过灯光和艺术补色。
export function surfaceChannels(scene, vehicle, camera) {
  const mode = { value: 0 };
  const depthRange = { value: new T.Vector2() };
  const surfaces = [];
  const materials = new Map();
  vehicle.traverse(part => {
    if (part.isMesh) surfaces.push({ part, original: part.material, visible: part.visible });
  });
  const studioParts = scene.children.filter(part => part.isMesh);
  const background = scene.background;
  const neutral = new T.Color(0x29313a);
  const bounds = new T.Box3(),localBounds=new T.Box3();
  const point = new T.Vector3();

  function materialFor(original) {
    if (materials.has(original)) return materials.get(original);
    const material = original.clone();
    material.color = original.color;
    material.name = original.name + ' · 检视';
    material.toneMapped = false;
    material.onBeforeCompile = shader => {
      shader.uniforms.carrierMode = mode;
      shader.uniforms.carrierDepthRange = depthRange;
      const preamble = 'uniform int carrierMode;\nuniform vec2 carrierDepthRange;\n';
      const beforeLighting = shader.fragmentShader.split('#include <lights_physical_fragment>')[0];
      shader.fragmentShader = preamble + beforeLighting + `
        vec3 value = diffuseColor.rgb;
        if (carrierMode != 0) {
          vec3 data;
          if (carrierMode == 1) data = normalize(normal) * 0.5 + 0.5;
          else if (carrierMode == 2) data = vec3(roughnessFactor);
          else if (carrierMode == 3) data = vec3(metalnessFactor);
          else data = vec3(1.0 - clamp((vViewPosition.z - carrierDepthRange.x) /
                     max(0.001, carrierDepthRange.y - carrierDepthRange.x), 0.0, 1.0));
          // 输出通道统一转回 sRGB，数值 0.5 最终应显示为约 128 灰阶。
          value = sRGBTransferEOTF(vec4(data, 1.)).rgb;
        }
        gl_FragColor = vec4(value, diffuseColor.a);
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }`;
    };
    material.customProgramCacheKey = () => 'carrier-surface-channels';
    materials.set(original, material);
    return material;
  }
  function select(channel) {
    mode.value = surfaceModes.indexOf(channel);
    const inspection = mode.value >= 0;
    for (const {part, original, visible} of surfaces) {
      part.material = inspection ? materialFor(original) : original;
      const geometric = channel === 'normal' || channel === 'depth';
      part.visible = visible && !(geometric && original.transparent);
    }
    for (const part of studioParts) part.visible = !inspection;
    scene.background = inspection ? neutral : background;
  }
  function updateDepth() {
    camera.updateMatrixWorld();
    vehicle.updateWorldMatrix(true,true);
    bounds.makeEmpty();
    vehicle.traverseVisible(part=>{
      if(!part.isMesh)return;
      const source=part.isInstancedMesh?part:part.geometry;
      if(!source.boundingBox)source.computeBoundingBox();
      bounds.union(localBounds.copy(source.boundingBox).applyMatrix4(part.matrixWorld));
    });
    let near = Infinity, far = -Infinity;
    for(const x of [bounds.min.x,bounds.max.x]) for(const y of [bounds.min.y,bounds.max.y]) for(const z of [bounds.min.z,bounds.max.z]){
      const depth = -point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse).z;
      near = Math.min(near, depth);
      far = Math.max(far, depth);
    }
    depthRange.value.set(Math.max(camera.near, near), far);
  }
  return {select, updateDepth};
}

// 展开索引只为三角形分配重心坐标，网格共用原模型的顶点位置及胎块实例矩阵。
function triangleGeometry(source) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', source.getAttribute('position'));
  geometry.setIndex(source.index);
  const triangles = source.index ? geometry.toNonIndexed() : geometry;
  const count = triangles.getAttribute('position').count;
  const barycentric = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) barycentric[i * 3 + i % 3] = 1;
  triangles.setAttribute('barycentric', new T.BufferAttribute(barycentric, 3));
  return triangles;
}

export class WireOverlay extends ShaderPass {
  constructor(vehicle, camera) {
    super({
      uniforms: {tDiffuse:{value:null}, wireMask:{value:null}, wireOnly:{value:false}},
      vertexShader: `varying vec2 screenUv;
        void main(){screenUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform sampler2D tDiffuse, wireMask;
        uniform bool wireOnly; varying vec2 screenUv;
        void main(){
          vec3 base=wireOnly ? vec3(.075,.105,.135) : texture2D(tDiffuse,screenUv).rgb;
          float lightness=dot(base,vec3(.2126,.7152,.0722));
          vec3 ink=mix(vec3(.66,.97,.97),vec3(.035,.105,.15),smoothstep(.27,.72,lightness));
          float edge=texture2D(wireMask,screenUv).r;
          gl_FragColor=vec4(mix(base,ink,edge*(wireOnly ? 1. : .78)),1.);
        }`,
    });
    this.vehicle = vehicle;
    this.camera = camera;
    this.enabled = false;
    this.mask = new T.WebGLRenderTarget(1,1,{generateMipmaps:false});
    this.uniforms.wireMask.value = this.mask.texture;
    this.clearColor = new T.Color();
  }

  createMeshes() {
    this.meshes = new T.Scene();
    this.proxies=new Map();
    this.depthMaterial = new T.MeshBasicMaterial({colorWrite:false});
    this.edgeMaterial = new T.ShaderMaterial({
      transparent:true, depthWrite:false, toneMapped:false,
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
    this.vehicle.updateWorldMatrix(true, true);
    this.vehicle.traverse(part => {
      if (!part.isMesh || part.material.transparent) return;
      let geometry = geometries.get(part.geometry);
      if (!geometry) {
        geometry = triangleGeometry(part.geometry);
        geometries.set(part.geometry, geometry);
      }
      let proxy;
      if (part.isInstancedMesh) {
        proxy = new T.InstancedMesh(geometry,this.edgeMaterial,part.count);
        proxy.instanceMatrix = part.instanceMatrix;
      } else {
        proxy = new T.Mesh(geometry,this.edgeMaterial);
      }
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(part.matrixWorld);
      this.proxies.set(part,proxy);
      this.meshes.add(proxy);
    });
  }

  setSize(width,height) { this.mask.setSize(width,height); }

  render(renderer, writeBuffer, readBuffer, delta, stencil) {
    if (!this.meshes) this.createMeshes();
    this.vehicle.updateWorldMatrix(true,true);
    for(const proxy of this.proxies.values())proxy.visible=false;
    this.vehicle.traverseVisible(part=>{
      const proxy=this.proxies.get(part);
      if(proxy){proxy.visible=true;proxy.matrix.copy(part.matrixWorld);proxy.matrixWorldNeedsUpdate=true;}
    });
    const autoClear = renderer.autoClear;
    const clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(this.mask);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      // 先写入实体表面的深度，再画可见三角边，背面的轮胎与车桥不会透出。
      this.meshes.overrideMaterial = this.depthMaterial;
      renderer.render(this.meshes,this.camera);
      this.meshes.overrideMaterial = null;
      renderer.render(this.meshes,this.camera);
    } finally {
      this.meshes.overrideMaterial = null;
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.clearColor, clearAlpha);
    }
    super.render(renderer, writeBuffer, readBuffer, delta, stencil);
  }
}

