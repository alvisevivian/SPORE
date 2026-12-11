import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {noise} from './sim.mjs';

const palette = {
  ground: 0xc3caab, campus: 0xc0cba6, farmland: 0xb2ba8e, grass: 0x9cad85, forest: 0x77936b,
  lawn: 0xa2b785, grove: 0x9cb382, parking: 0xbec5ba, path: 0xe7dcca, drive: 0xc7c6bb,
  road: 0xa9aea4, water: 0x729d91, 'water-center': 0x7d9d89,
};
const materials = {
  school: [0xdad7c7, 0xeeede1], glass: [0x788782, 0xd9ded3], brick: [0xcaac8e, 0xb1775e],
  residential: [0xe2d6c6, 0xc4c9bf], labs: [0xe4e5da, 0xf3eddd], arena: [0xc6cab9, 0x788984],
  hill: [0x7e8d7e, 0xa4b67f], dome: [0xd9d8c8, 0xe4e5da],
};
const limits = {pm25:[3,42],pm10:[6,66],no2:[4,48],ozone:[15,83],co2:[410,1250],temp:[0,34],humidity:[25,100],pressure:[985,1040],aqi:[10,90]};
const colors = [[55,134,103],[118,179,114],[229,208,112],[235,152,91],[208,94,83]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function localFeatures(campus) {
  const {origin, scale} = campus.spore;
  function local([lon,lat]) {return [(lon - origin[0]) * scale[0], (origin[1] - lat) * scale[1]];}
  return campus.features.map(({geometry,properties}) => ({
    ...properties,
    coordinates: geometry.type === 'Polygon' ? geometry.coordinates.map(ring => ring.map(local)) : [geometry.coordinates.map(local)],
    shape: geometry.type,
  }));
}
function paintColor(v, metric) {
  const [lo, hi] = limits[metric];
  const index = clamp((v - lo) / (hi - lo), 0, 0.99999) * (colors.length - 1);
  const a = Math.floor(index);
  return colors[a].map((channel, i) => Math.round(channel + (colors[a + 1][i] - channel) * (index - a)));
}
export function heatTexture(graph, points, metric, bounds) {
  const ctx = graph.getContext('2d');
  const {width:w, height:h} = graph;
  const pixels = ctx.createImageData(w,h);
  const [x0,z0,x1,z1] = bounds;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i / (w - 1) * (x1 - x0);
    const z = z0 + j / (h - 1) * (z1 - z0);
    let sum = 0, total = 0, radius = Infinity;
    for (const {x:sx,z:sz,value} of points) {
      const d = (x - sx) ** 2 + (z - sz) ** 2;
      const weight = 1 / Math.max(100,d);
      sum += weight * value;
      total += weight;
      radius = Math.min(d,radius);
    }
    const offset = (j*w+i)*4;
    if (total) {
      const rgb = paintColor(sum/total,metric);
      pixels.data.set([...rgb, Math.round(193 * Math.exp(-radius / 50000))], offset);
    }
  }
  ctx.putImageData(pixels,0,0);
}
export function metricRange(metric) {return limits[metric];}
function polygonShape(rings) {
  const shape = new THREE.Shape();
  for (const [index, ring] of rings.entries()) {
    const path = index ? new THREE.Path() : shape;
    ring.forEach(([x,z],i) => i ? path.lineTo(x,-z) : path.moveTo(x,-z));
    path.closePath();
    if (index) shape.holes.push(path);
  }
  return shape;
}
function appendBatches(group, matrices, geometry, castShadow) {
  for (const [color, transforms] of matrices.entries()) {
    const batch = new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.92}),transforms.length);
    transforms.forEach((transform,i) => batch.setMatrixAt(i,transform));
    batch.castShadow = castShadow;
    batch.receiveShadow = true;
    group.add(batch);
  }
}
function matrixSink() {
  const object = new THREE.Object3D();
  const data = new Map();
  return {data, add(color,x,y,z,sx,sy,sz,rot=0) {
    object.position.set(x,y,z);
    object.scale.set(sx,sy,sz);
    object.rotation.set(0,rot,0);
    object.updateMatrix();
    if (!data.has(color)) data.set(color,[]);
    data.get(color).push(object.matrix.clone());
  }};
}
function pitchStyle(sport) {
  if (sport === 'soccer' || sport === 'rugby') return 0x84a86e;
  if (sport?.includes('tennis')) return 0x5d90a0;
  if (sport === 'beachvolleyball') return 0xd8c192;
  if (sport === 'basketball') return 0xbd8873;
  return 0xb0a992;
}
function length(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1]);}
function average(points) {return points.reduce(([x,z],[a,b])=>[x+a/points.length,z+b/points.length],[0,0]);}
function inside(x,z,ring) {
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [ax,az]=ring[i], [bx,bz]=ring[j];
    if ((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax) hit=!hit;
  }
  return hit;
}

function create3D(container, features, options, canvas, context) {
  const renderer = new THREE.WebGLRenderer({canvas,context,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setClearColor(0xe4e7d8);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  renderer.domElement.setAttribute('aria-label','Interactive 3D campus map');
  container.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe4e7d8,1850,3500);
  scene.add(new THREE.HemisphereLight(0xfffcf4,0x596c51,2.1));
  const sun = new THREE.DirectionalLight(0xffedce,2.15);
  sun.position.set(-490,590,-310);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-740,right:740,top:520,bottom:-560,near:80,far:1700});
  sun.shadow.normalBias = 1.25;
  sun.shadow.bias = -0.00015;
  scene.add(sun);
  const camera = new THREE.OrthographicCamera(-550,550,385,-385,.1,4200);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .125;
  controls.minZoom=.51;
  controls.maxZoom=3.4;
  controls.maxPolarAngle=Math.PI/2.1;
  controls.target.set(-8,0,-13);
  const geometric = new THREE.Group();
  scene.add(geometric);
  const markerLayer = document.createElement('div');
  markerLayer.className = 'map-markers';
  container.append(markerLayer);
  const pickables = [];
  const labels = [];
  const boxes = matrixSink();
  const trunks = matrixSink();
  const leaves = matrixSink();
  const materialsByColor = new Map();
  function standard(color) {
    if (!materialsByColor.has(color)) materialsByColor.set(color,new THREE.MeshStandardMaterial({color,roughness:.91,side:THREE.DoubleSide}));
    return materialsByColor.get(color);
  }
  const base = new THREE.Mesh(new THREE.PlaneGeometry(3350,2400), standard(palette.ground));
  base.rotation.x=-Math.PI/2;
  base.position.y=-.65;
  base.receiveShadow=true;
  geometric.add(base);
  const groundPick = new THREE.Plane(v3(0,1,0),0);
  function polygon(feature,color,height=.1) {
    const geometry = new THREE.ShapeGeometry(polygonShape(feature.coordinates));
    geometry.rotateX(-Math.PI/2);
    const tile = new THREE.Mesh(geometry,standard(color));
    tile.position.y=height;
    tile.receiveShadow=true;
    geometric.add(tile);
    return tile;
  }
  function line(a,b,width,y,color) {
    const theta=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const dist=length(a,b);
    if (dist>.1) boxes.add(color,(a[0]+b[0])/2,y,(a[1]+b[1])/2,dist+.12,.13,width,-theta);
  }
  function lines(points,width,y,color) {
    for(let i=1;i<points.length;i++) line(points[i-1],points[i],width,y,color);
  }
  function tree(x,z,seed,large=false) {
    const height=3.8+noise(seed,2)*4.7+(large?2.2:0);
    const spread=2.1+noise(seed,7)*2+(large?1:0);
    const color=[0x748e62,0x5d8056,0x91a36b,0x64855f,0x819765][Math.floor(noise(seed,10)*5)];
    trunks.add(0x736b55,x,height*.27,z,.38,height*.55,.38);
    leaves.add(color,x,height*.73,z,spread,height*.57,spread*.89,noise(seed,4)*2);
    leaves.add(color,x+spread*.55,height*.66,z-spread*.28,spread*.64,height*.4,spread*.66);
  }
  function pitch(feature) {
    const [points] = feature.coordinates;
    const ring=points.slice(0,-1);
    const tile=polygon(feature,pitchStyle(feature.sport),.44);
    const paint=0xecebdd;
    const [cx,cz]=average(ring);
    const inset=points.map(([x,z])=>[cx+(x-cx)*.90,cz+(z-cz)*.90]);
    lines(inset,.42,.62,paint);
    if (ring.length===4) {
      const [a,b,c,d]=inset;
      const shortAB=length(a,b)<length(b,c);
      const middle=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
      const p=shortAB?middle(b,c):middle(a,b);
      const q=shortAB?middle(d,a):middle(c,d);
      line(p,q,.44,.62,paint);
      if (['soccer','rugby','basketball'].includes(feature.sport)) {
        const radius=Math.min(length(a,b),length(b,c))*.17;
        const circle=Array.from({length:25},(_,i)=>[cx+Math.cos(i*Math.PI/12)*radius,cz+Math.sin(i*Math.PI/12)*radius]);
        lines(circle,.39,.62,paint);
      }
    }
    return tile;
  }

  for(const feature of features) {
    const {coordinates,kind,style,height,anchor}=feature;
    const [points]=coordinates;
    if(kind==='building') {
      const [wall,roof]=materials[style] ?? materials.school;
      const prism=new THREE.ExtrudeGeometry(polygonShape(coordinates),{depth:style==='hill'?2.4:height,bevelEnabled:false,curveSegments:2});
      prism.rotateX(-Math.PI/2);
      const mesh=new THREE.Mesh(prism,[standard(roof),standard(wall)]);
      mesh.position.y=.35;
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.userData.feature=feature;
      pickables.push(mesh);
      geometric.add(mesh);
      if(style==='hill') {
        const [cx,cz]=anchor;
        const radians=22*Math.PI/180;
        const axis=(dx,dz)=>[cx+dx*Math.cos(radians)-dz*Math.sin(radians),cz+dx*Math.sin(radians)+dz*Math.cos(radians)];
        const p=axis(-78,-10),q=axis(78,-10),r=axis(78,10),s=axis(-78,10);
        polygon({coordinates:[[p,q,r,s,p]]},0x83936d,.75);
        const deck=new THREE.BufferGeometry();
        const coords=[];
        const profile=[[-101,1.3],[-73,3],[-48,8.8],[-18,9],[18,9],[48,8.8],[73,3],[101,1.3]];
        for(let i=1;i<profile.length;i++) {
          const [a,h1]=profile[i-1], [b,h2]=profile[i];
          const [ax,az]=axis(a,-15),[bx,bz]=axis(b,-15),[cx,cz]=axis(b,15),[dx,dz]=axis(a,15);
          coords.push(ax,h1,az,bx,h2,bz,cx,h2,cz,ax,h1,az,cx,h2,cz,dx,h1,dz);
        }
        deck.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
        deck.computeVertexNormals();
        const roofMesh=new THREE.Mesh(deck,standard(0xa6b783));
        roofMesh.castShadow=roofMesh.receiveShadow=true;
        roofMesh.userData.feature=feature;
        geometric.add(roofMesh);
        pickables.push(roofMesh);
        for(const z of [-12,12]) for(const x of [-43,-36,-29,-22,-15,-8,-1,6,13,20,27,34,41]) {
          const [wx,wz]=axis(x,z);
          boxes.add(0x6d8881,wx,4.35,wz,6.6,6.5,.9,-radians);
          boxes.add(0xdcd4b1,wx+2.9,4.55,wz+1.12,.33,7.2,1.16,-radians);
        }
      } else {
        for(const ring of coordinates) for(let i=1;i<ring.length;i++) {
          const a=ring[i-1],b=ring[i],dist=length(a,b);
          const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
          const count=Math.floor(dist/5.6);
          for(let index=0;index<count;index++) {
            const ratio=(index+.5)/count;
            const x=a[0]+(b[0]-a[0])*ratio,z=a[1]+(b[1]-a[1])*ratio;
            const countFloors=height>7.5?2:1;
            for(let floor=0;floor<countFloors;floor++) boxes.add(style==='brick'?0x777e70:0x819b99,x,2.35+floor*3.35,z,3.35,1.6,.6,-angle);
          }
          if(dist>5) line(a,b,.38,height+.45,roof);
        }
        if(['school','arena','residential','glass'].includes(style)) {
          for (let i=-3;i<=3;i++) for(let j=-2;j<=2;j++) {
            const x=anchor[0]+i*9,z=anchor[1]+j*7;
            if(inside(x,z,points) && !coordinates.slice(1).some(ring=>inside(x,z,ring))) {
              boxes.add(0x5a6c72,x,height+.7,z,6.1,.24,4.1,-.38);
            }
          }
        }
        if(style==='dome') {
          const dome=new THREE.Mesh(new THREE.SphereGeometry(5.4,18,8,0,Math.PI*2,0,Math.PI/2),standard(0xe6e5d7));
          dome.position.set(anchor[0],height+.32,anchor[1]);
          geometric.add(dome);
        }
      }
      if(feature.site) labels.push({...feature, elevation:height+6});
    } else if(kind==='pitch') {
      const selectable=pitch(feature);
      selectable.userData.feature=feature;
      pickables.push(selectable);
    } else if(kind==='tree-row') {
      for(let i=1;i<points.length;i++) {
        const a=points[i-1],b=points[i],total=length(a,b);
        for(let d=3;d<total;d+=8.3) tree(a[0]+(b[0]-a[0])*d/total,a[1]+(b[1]-a[1])*d/total,Math.round(a[0]*73+b[1]*10+d*31));
      }
    } else if(feature.shape==='LineString') {
      const y=kind==='road'?.43:kind==='drive'?.35:kind==='path'?.26:.03;
      lines(points,feature.width ?? 3,y,palette[kind] ?? palette.path);
      if(kind==='road') lines(points,.24,y+.19,0xdedbc8);
    } else {
      const y={campus:.05,farmland:-.15,grass:.03,forest:.12,grove:.19,lawn:.18,parking:.32,water:.10}[kind] ?? .03;
      const tile=polygon(feature,palette[kind] ?? palette.grass,y);
      if(feature.pickable) {
        tile.userData.feature=feature;
        pickables.push(tile);
      }
      if(kind==='grove'||kind==='forest'||kind==='lawn') {
        const xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
        for(let x=Math.min(...xs)+3;x<Math.max(...xs);x+=kind==='lawn'?17:8) for(let z=Math.min(...zs)+3;z<Math.max(...zs);z+=kind==='lawn'?17:8) {
          const seed=Math.round(x*53+z*11);
          const a=x+noise(seed,11)*5,b=z+noise(seed,3)*5;
          if(inside(a,b,points) && (kind!=='lawn'||noise(seed,6)>.38)) tree(a,b,seed,kind==='grove');
        }
      }
      if(kind==='parking') {
        const [cx,cz]=anchor;
        for(let xi=-65;xi<=65;xi+=13) for(let zi=-62;zi<=62;zi+=6) {
          const x=cx+xi-.31*zi, z=cz+zi+.28*xi;
          if (!inside(x,z,points)) continue;
          if ((xi+65)%26===0) line([x-3,z-1],[x+3,z+1],.22,.56,0xf0edde);
          else if(noise(xi*311+zi,6)>.68) boxes.add([0xf2eee3,0x78928b,0x7d827a,0xd2c7a8][Math.abs(zi)%4],x,.86,z,4.6,1,2.15,-.28);
        }
      }
      if(kind==='farmland') {
        const xs=points.map(p=>p[0]), zs=points.map(p=>p[1]);
        for(let x=Math.max(-950,Math.min(...xs));x<Math.min(970,Math.max(...xs));x+=6.5) {
          for(let z=Math.max(-600,Math.min(...zs));z<Math.min(680,Math.max(...zs));z+=38) {
            if(inside(x,z,points)&&inside(x-11,z+38,points)) line([x,z],[x-11,z+38],.55,-.01,0xaab584);
          }
        }
      }
    }
  }
  const routes=features.filter(feature=>feature.kind==='path' && length(...feature.coordinates[0].slice(0,2))>4);
  for(const [index,route] of routes.entries()) {
    const [points]=route.coordinates;
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],dist=length(a,b);
      for(let d=14;d<dist;d+=18) {
        const x=a[0]+(b[0]-a[0])*d/dist-(b[1]-a[1])*5/dist;
        const z=a[1]+(b[1]-a[1])*d/dist+(b[0]-a[0])*5/dist;
        const seed=index*380+Math.round(d)+i*81;
        if(!features.some(feature=>['building','pitch'].includes(feature.kind)&&inside(x,z,feature.coordinates[0]))) tree(x,z,seed);
      }
    }
  }
  appendBatches(geometric,boxes.data,new THREE.BoxGeometry(1,1,1),true);
  appendBatches(geometric,trunks.data,new THREE.CylinderGeometry(.42,.55,1,5),true);
  appendBatches(geometric,leaves.data,new THREE.IcosahedronGeometry(1,1),true);
  const [x0,z0,x1,z1]=options.extent;
  const heat=document.createElement('canvas');
  heat.width=151; heat.height=82;
  const heatMap=new THREE.CanvasTexture(heat);
  heatMap.colorSpace=THREE.SRGBColorSpace;
  const heatMaterial=new THREE.MeshBasicMaterial({map:heatMap,opacity:.73,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const heatPlane=new THREE.Mesh(new THREE.PlaneGeometry(x1-x0,z1-z0),heatMaterial);
  heatPlane.rotation.x=-Math.PI/2;
  heatPlane.position.set((x0+x1)/2,.85,(z0+z1)/2);
  heatPlane.visible=false;
  scene.add(heatPlane);
  const highlight=new THREE.Mesh(new THREE.RingGeometry(9,12,32),new THREE.MeshBasicMaterial({color:0xdef47e,side:THREE.DoubleSide,depthTest:false}));
  highlight.rotation.x=-Math.PI/2;
  highlight.visible=false;
  scene.add(highlight);
  let entries=[], active=true, moving=null, dirty=true, painted=false, resizing=true, size=[1,1];
  const requestPaint=()=>{dirty=true;};
  controls.addEventListener('change',requestPaint);
  function animate() {
    if(!active)return;
    requestAnimationFrame(animate);
    if(moving) {
      const immediate=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const now=immediate?1:Math.min((performance.now()-moving.start)/420,1);
      const eased=1-(1-now)**3;
      camera.position.lerpVectors(moving.from,moving.to,eased);
      controls.target.lerpVectors(moving.oldTarget,moving.target,eased);
      camera.zoom=moving.fromZoom+(moving.zoom-moving.fromZoom)*eased;
      camera.updateProjectionMatrix();
      if(now>=1) moving=null;
      dirty=true;
    }
    controls.update();
    if(!dirty||size[0]<2||size[1]<2)return;
    const point=v3(0,0,0);
    for(const entry of entries) {
      point.set(entry.x,entry.y,entry.z).project(camera);
      entry.button.style.transform=`translate3d(${(point.x+1)*size[0]/2}px,${(1-point.y)*size[1]/2}px,0)`;
      entry.button.classList.toggle('outside',Math.abs(point.x)>1.05||Math.abs(point.y)>1.1||point.z>=1);
    }
    renderer.render(scene,camera);
    dirty=false;
    painted=true;
  }
  const resize=new ResizeObserver(([entry])=>{
    size=[Math.round(entry.contentRect.width),Math.round(entry.contentRect.height)];
    if(size[0]===0||size[1]===0)return;
    const aspect=size[0]/size[1];
    const spread=Math.max(650,1050/aspect);
    Object.assign(camera,{left:-spread*aspect/2,right:spread*aspect/2,top:spread/2,bottom:-spread/2});
    camera.updateProjectionMatrix();
    renderer.setSize(...size,false);
    resizing=false;
    dirty=true;
  });
  resize.observe(container);
  function transition(target,offset,zoom,immediate=false) {
    if(immediate) {
      controls.target.copy(target);
      camera.position.copy(offset).add(target);
      camera.zoom=zoom;
      camera.updateProjectionMatrix();
      controls.update();
      dirty=true;
      return;
    }
    moving={from:camera.position.clone(),to:offset.add(target),oldTarget:controls.target.clone(),target,fromZoom:camera.zoom,zoom,start:performance.now()};
  }
  function reset(view='iso',immediate=false){
    transition(v3(-13,0,-5),view==='top'?v3(0,910,.01):v3(270,560,780),1,immediate);
  }
  reset('iso',true);
  requestAnimationFrame(animate);
  let pointer;
  const raycaster=new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown',event=>{pointer=[event.clientX,event.clientY];});
  renderer.domElement.addEventListener('pointerup',event=>{
    if(!options.interactive||event.button!==0||!pointer||Math.hypot(event.clientX-pointer[0],event.clientY-pointer[1])>6)return;
    const bounds=renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((event.clientX-bounds.left)/bounds.width*2-1,-(event.clientY-bounds.top)/bounds.height*2+1),camera);
    const point=v3(0,0,0);
    const ground=raycaster.ray.intersectPlane(groundPick,point);
    if(options.isPlacing()) {
      if(ground&&point.x>=x0&&point.x<=x1&&point.z>=z0&&point.z<=z1) options.onPlace(point.x,point.z);
      return;
    }
    const [hit]=raycaster.intersectObjects(pickables,false);
    if(hit) options.onBuilding(hit.object.userData.feature);
  });
  return {
    entries(items,showLabels) {
      markerLayer.replaceChildren();
      entries=[];
      if(options.interactive) {
        for(const marker of items) {
          const button=options.marker(marker);
          markerLayer.append(button);
          entries.push({button,x:marker.x,y:marker.y??23,z:marker.z});
        }
        if(showLabels) for(const feature of labels) {
          const button=document.createElement('button');
          button.className='map-label';
          button.textContent=feature.name.split(' · ')[0];
          button.onclick=()=>options.onBuilding(feature);
          markerLayer.append(button);
          entries.push({button,x:feature.anchor[0],y:feature.elevation,z:feature.anchor[1]});
        }
      }
      dirty=true;
    },
    heat(points,metric,opacity) {
      heatPlane.visible=points.length>0&&opacity>0;
      if(heatPlane.visible) {
        heatTexture(heat,points,metric,options.extent);
        heatMap.needsUpdate=true;
      }
      heatMaterial.opacity=opacity;
      dirty=true;
    },
    reset,
    focus(x,z,elevation=0) {
      highlight.position.set(x,elevation+.5,z);
      highlight.visible=true;
      transition(v3(x,3,z),v3(145,383,459),1.65);
    },
    clearFocus(){highlight.visible=false;dirty=true;},
    zoom(factor){transition(controls.target.clone(),camera.position.clone().sub(controls.target),clamp(camera.zoom*factor,.51,3.4));},
    quality(enabled){renderer.shadowMap.enabled=enabled;renderer.setPixelRatio(enabled?Math.min(window.devicePixelRatio||1,1.65):1);dirty=true;},
    destroy(){active=false;resize.disconnect();controls.dispose();renderer.dispose();renderer.forceContextLoss();},
    get ready(){return painted&&!resizing;},
  };
}

function create2D(container,features,options) {
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-label','Interactive 2D campus map');
  container.prepend(canvas);
  const markers=document.createElement('div');
  markers.className='map-markers';
  container.append(markers);
  const ctx=canvas.getContext('2d');
  const overlay=document.createElement('canvas');
  overlay.width=151;overlay.height=82;
  const [x0,z0,x1,z1]=options.extent;
  let activePoints=[],metric='pm25',opacity=0,items=[],showLabels=false,zoom=1,tx=0,tz=0,w=1,h=1,start,dragged=false;
  const factor=()=>Math.min(w/(x1-x0+30),h/(z1-z0+30))*zoom;
  const screen=(x,z)=>[w/2+(x-(x0+x1)/2-tx)*factor(),h/2+(z-(z0+z1)/2-tz)*factor()];
  const world=(x,y)=>[(x-w/2)/factor()+(x0+x1)/2+tx,(y-h/2)/factor()+(z0+z1)/2+tz];
  const css=color=>'#'+color.toString(16).padStart(6,'0');
  function draw() {
    if(w<2||h<2)return;
    ctx.fillStyle=css(palette.ground);
    ctx.fillRect(0,0,w,h);
    const order=['farmland','water-center','water','campus','grass','forest','lawn','grove','parking','path','drive','road','pitch','building'];
    for(const kind of order) for(const item of features.filter(feature=>feature.kind===kind)) {
      ctx.beginPath();
      for(const path of item.coordinates) path.forEach(([x,z],i)=>i?ctx.lineTo(...screen(x,z)):ctx.moveTo(...screen(x,z)));
      const color=kind==='building'?(materials[item.style]??materials.school)[1]:kind==='pitch'?pitchStyle(item.sport):palette[kind]??palette.path;
      if(item.shape==='LineString') {
        ctx.lineWidth=Math.max(.6,(item.width??3)*factor());
        ctx.strokeStyle=css(color);ctx.stroke();
      } else {
        ctx.fillStyle=css(color);ctx.fill('evenodd');
        if(kind==='building'){ctx.lineWidth=1;ctx.strokeStyle='#7d8678';ctx.stroke();}
      }
    }
    if(activePoints.length&&opacity>0) {
      const [x,y]=screen(x0,z0);
      ctx.globalAlpha=opacity;
      ctx.drawImage(overlay,x,y,(x1-x0)*factor(),(z1-z0)*factor());
      ctx.globalAlpha=1;
    }
    markers.replaceChildren();
    function add(button,x,z) {
      const [a,b]=screen(x,z);
      if(a<0||b<0||a>w||b>h)return;
      button.style.transform=`translate3d(${a}px,${b}px,0)`;
      markers.append(button);
    }
    if(options.interactive) {
      for(const item of items) add(options.marker(item),item.x,item.z);
      if(showLabels) for(const feature of features.filter(item=>item.site&&item.kind==='building')) {
        const button=document.createElement('button');
        button.className='map-label';
        button.textContent=feature.name.split(' · ')[0];
        button.onclick=()=>options.onBuilding(feature);
        add(button,...feature.anchor);
      }
    }
  }
  const observer=new ResizeObserver(([entry])=>{
    w=Math.round(entry.contentRect.width);h=Math.round(entry.contentRect.height);
    canvas.width=w;canvas.height=h;draw();
  });
  observer.observe(container);
  canvas.addEventListener('pointerdown',event=>{start=[event.clientX,event.clientY];dragged=false;canvas.setPointerCapture(event.pointerId);});
  canvas.addEventListener('pointermove',event=>{
    if(!start||!options.interactive)return;
    const dx=event.clientX-start[0],dy=event.clientY-start[1];
    if(dragged||Math.abs(dx)+Math.abs(dy)>4){dragged=true;tx-=dx/factor();tz-=dy/factor();start=[event.clientX,event.clientY];draw();}
  });
  canvas.addEventListener('pointerup',event=>{
    start=null;
    if(dragged||!options.interactive)return;
    const bounds=canvas.getBoundingClientRect();
    const [x,z]=world(event.clientX-bounds.left,event.clientY-bounds.top);
    if(options.isPlacing()&&x>=x0&&x<=x1&&z>=z0&&z<=z1)options.onPlace(x,z);
    else if(!options.isPlacing()) {
      const feature=features.find(item=>item.kind==='building'&&inside(x,z,item.coordinates[0]));
      if(feature)options.onBuilding(feature);
    }
  });
  canvas.addEventListener('pointercancel',()=>{start=null;});
  canvas.addEventListener('wheel',event=>{if(options.interactive){event.preventDefault();zoom=clamp(zoom*Math.exp(-event.deltaY/500),.5,4);draw();}},{passive:false});
  return {
    entries(next,labels){items=next;showLabels=labels;draw();},
    heat(points,key,strength){activePoints=points;metric=key;opacity=strength;heatTexture(overlay,points,metric,options.extent);draw();},
    reset(){zoom=1;tx=tz=0;draw();},
    zoom(factor){zoom=clamp(zoom*factor,.5,4);draw();},
    focus(x,z){tx=x-(x0+x1)/2;tz=z-(z0+z1)/2;zoom=2;draw();},
    quality(){},
    clearFocus(){},
    destroy(){observer.disconnect();},
    ready:true,
  };
}

export function makeCampus(container,campus,options={}) {
  const config={extent:campus.spore.extent,interactive:true,...options};
  const features=localFeatures(campus);
  try {
    const canvas=document.createElement('canvas');
    const forced2D=new URLSearchParams(location.search).has('map2d');
    const context=forced2D?null:canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
    if(!context)return Object.assign(create2D(container,features,config),{mode:'2D'});
    const map=create3D(container,features,config,canvas,context);
    if(!options.interactive) {
      container.querySelector('canvas').style.pointerEvents='none';
    }
    return Object.assign(map,{mode:'3D'});
  } catch {
    container.replaceChildren();
    return Object.assign(create2D(container,features,config),{mode:'2D'});
  }
}

export function contextAt(x,z,features) {
  const contained=features.find(item=>['parking','pitch','grove','forest','building'].includes(item.kind)&&inside(x,z,item.coordinates[0]));
  if(contained) return {parking:'parking',pitch:'sports',grove:'green',forest:'green',building:contained.style==='residential'?'residential':'education'}[contained.kind];
  for(const feature of features.filter(item=>item.kind==='road')){
    const [points]=feature.coordinates;
    for(let i=1;i<points.length;i++){
      const [ax,az]=points[i-1],[bx,bz]=points[i];
      const dx=bx-ax,dz=bz-az;
      const part=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1);
      if(Math.hypot(x-ax-part*dx,z-az-part*dz)<18)return 'roadside';
    }
  }
  return 'outdoor';
}
