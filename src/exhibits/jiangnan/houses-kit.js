import * as T from 'three';

// Each house is drawn in a right-handed local frame: the street is on +Z.
// Bake the transforms and metric UVs once. One draw per surface, even for the
// many small muntins, eave tiles and packages on the shop shelves.
export function houseKit(scene, mats) {
  const root = new T.Group();
  root.name = '沿街民居与南货店';
  scene.add(root);
  let seed = 19960719;
  const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  const pick = a => a[Math.floor(rand() * a.length)];
  const batches = new Map();
  const standard = new T.MeshStandardMaterial({ roughness: .76 });
  const materials = {
    plain: standard, metal: new T.MeshStandardMaterial({ metalness: .46, roughness: .41 }),
    lit: new T.MeshBasicMaterial(),
    glass: new T.MeshStandardMaterial({ metalness: .12, roughness: .22 }),
    signs: new T.MeshStandardMaterial({ roughness: .83 }),
    windows: new T.MeshBasicMaterial(),
    shelfGlass: new T.MeshStandardMaterial({ color: 0x8fcdc1, metalness: .38, roughness: .079,
      transparent: true, opacity: .39, depthWrite: false }),
  };
  for (const key of ['plaster','brick','concrete','wood','tile','moss'])
    materials[key] = mats[key] ?? standard;

  const origin = new T.Matrix4(), transform = new T.Matrix4(), normal = new T.Matrix3();
  const p = new T.Vector3(), n = new T.Vector3(), color = new T.Color();
  const rotation = new T.Quaternion(), scale = new T.Vector3(), euler = new T.Euler();
  const cube = new T.BoxGeometry(), panel = new T.PlaneGeometry();
  const pipe = new T.CylinderGeometry(.5, .5, 1, 8), bulb = new T.SphereGeometry(.5, 12, 8);
  // Triangular prism under the two roof planes.
  const gable = new T.BufferGeometry();
  const a = [-.5,0,.5], b = [.5,0,.5], c = [.5,1,0], d = [-.5,1,0],
    e = [-.5,0,-.5], f = [.5,0,-.5];
  gable.setAttribute('position',new T.Float32BufferAttribute(
    [a,b,c,d,f,e,d,c,e,a,d,b,f,c,e,f,b,a].flat(),3));
  gable.setIndex([0,1,2,0,2,3,4,5,6,4,6,7,8,9,10,11,12,13,14,15,16,14,16,17]);
  gable.computeVertexNormals();
  const up = new T.Vector3(0,1,0);
  const lights = [];
  const tvPanes = [];
  let wallOffset = 0;
  function locate(x, z, angle) {
    wallOffset = Math.sin(x*15.37+z*3.12);
    origin.makeRotationY(angle).setPosition(x, 0, z);
  }
  function light(x,y,z,hex,power) {
    p.set(x,y,z).applyMatrix4(origin);
    lights.push({x:p.x,y:p.y,z:p.z,color:hex,power});
  }
  function add(shape, type, tint, x,y,z, w,h,d, turns, uvRect, gain=1) {
    if (!batches.has(type)) batches.set(type, {positions:[], normals:[], uv:[], colors:[], indices:[]});
    const out = batches.get(type);
    const offset = out.positions.length / 3;
    const {position, normal: normals, uv} = shape.attributes;
    if (turns?.isQuaternion) rotation.copy(turns);
    else rotation.setFromEuler(euler.set(...(turns || [0,0,0]), 'YXZ'));
    transform.compose(p.set(x,y,z), rotation, scale.set(w,h,d)).premultiply(origin);
    normal.getNormalMatrix(transform);
    color.set(tint).multiplyScalar(gain);
    for (let i=0; i<position.count; i++) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normals, i);
      if (uvRect) {
        const [u,v,du,dv] = uvRect;
        out.uv.push(u + du*uv.getX(i), v + dv*uv.getY(i));
      } else if (Math.abs(n.z)>.99) {
        out.uv.push((x+p.x*w)/3, (y+p.y*h)/3);
      } else if (Math.abs(n.x)>.99) {
        out.uv.push((z+p.z*d)/3, (y+p.y*h)/3);
      } else {
        out.uv.push((x+p.x*w)/3, (z+p.z*d)/3);
      }
      // Keep the courses continuous around openings but offset adjacent houses.
      if(type==='plaster'||type==='moss'||type==='brick') out.uv[out.uv.length-2]+=wallOffset;
      p.applyMatrix4(transform);
      n.applyMatrix3(normal).normalize();
      out.positions.push(p.x,p.y,p.z);
      out.normals.push(n.x,n.y,n.z);
      const damp=type==='moss'? .49+.51*T.MathUtils.smoothstep(p.y,.08,.48):1;
      out.colors.push(color.r*damp,color.g*damp,color.b*damp);
    }
    for (let i=0; i<shape.index.count; i++) out.indices.push(offset + shape.index.getX(i));
  }
  function box(type,tint,x,y,z,w,h,d,turns,gain) {
    add(cube,type,tint,x,y,z,w,h,d,turns,null,gain);
  }
  function ellipse(type,tint,x,y,z,w,h,d,turns,gain) {
    add(bulb,type,tint,x,y,z,w,h,d,turns,null,gain);
  }
  function attic(type,tint,x,y,z,w,h,d) {
    add(gable,type,tint,x,y,z,w,h,d);
  }
  const along = new T.Quaternion(), diff = new T.Vector3();
  function rod(type,tint,x,y,z,X,Y,Z,r) {
    diff.set(X-x,Y-y,Z-z);
    const length = diff.length();
    along.setFromUnitVectors(up,diff.normalize());
    add(pipe,type,tint,(x+X)/2,(y+Y)/2,(z+Z)/2,2*r,length,2*r,along);
  }
  function atlas(key,size) {
    let ctx;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      ctx = canvas.getContext('2d');
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
      materials[key].map = map;
    }
    const rects = new Map();
    let left=0, top=0, row=0;
    function stamp(id,width,height,draw) {
      if (rects.has(id)) return;
      if (left+width+4>size) { left=0; top+=row; row=0; }
      if (top+height+4>size) throw new Error('House texture atlas exhausted');
      row=Math.max(row,height+4);
      if (ctx) {
        ctx.save();
        ctx.translate(left+2,top+2);
        ctx.beginPath();
        ctx.rect(0,0,width,height);
        ctx.clip();
        draw(ctx,width,height);
        ctx.restore();
      }
      rects.set(id, [(left+3)/size, 1-(top+height+1)/size,(width-2)/size,(height-2)/size]);
      left+=width+4;
    }
    function paint(id,x,y,z,w,h,turns,gain=1,tint=0xffffff) {
      add(panel,key,tint,x,y,z,w,h,1,turns,rects.get(id),gain);
      if(key==='windows' && id===3) {
        tvPanes.push({index:batches.get(key).colors.length/3-4, gain, phase:x+y+z});
      }
    }
    return { stamp, paint };
  }
  function finish() {
    let windows;
    for (const [key,batch] of batches) {
      const geometry = new T.BufferGeometry();
      for (const [name,attr,size] of [['position','positions',3],['normal','normals',3],
        ['color','colors',3],['uv','uv',2]]) {
        geometry.setAttribute(name, new T.Float32BufferAttribute(batch[attr],size));
      }
      geometry.setIndex(batch.indices);
      geometry.computeBoundingSphere();
      if (key==='windows') windows = geometry.attributes.color;
      const material = materials[key].clone();
      material.vertexColors = true;
      const mesh = new T.Mesh(geometry,material);
      mesh.name = '民居 / ' + key;
      mesh.castShadow = !['lit','signs','windows','shelfGlass'].includes(key);
      mesh.receiveShadow = true;
      root.add(mesh);
    }
    for (const geometry of [cube,panel,pipe,bulb,gable]) geometry.dispose();
    // Animate only the blue-lit curtain panes. A fixed time keeps captures
    // repeatable, and the static houses still share a single window batch.
    function update(t) {
      for (const {index,gain,phase} of tvPanes) {
        const k = gain*(1+.052*Math.sin(phase+t*17)+.078*Math.sin(phase*8+t*4.6)
          +.15*Math.sin(Math.floor(t*1.71+phase)*2.36));
        for(let i=0;i<4;i++) windows.setXYZ(index+i,k,k,k);
      }
      if(tvPanes.length) windows.needsUpdate=true;
    }
    return {lights,root,update};
  }
  return {box,ellipse,rod,attic,locate,light,rand,pick,atlas,finish};
}
