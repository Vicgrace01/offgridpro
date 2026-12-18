(() => {
  'use strict';
  /* BUILD_ID: OFFGRIDPRO_STORY3D_V4_1 */
  const root = document.getElementById('offgridpro-entry');
  if (!root || root.dataset.story3dV4Booting === 'true' || root.dataset.story3dV4Initialized === 'true') return;

  // Claim the splash synchronously, before the asynchronous Three.js import.
  // This prevents duplicate script tags from starting two renderers and two timelines.
  root.dataset.story3dV4Booting = 'true';
  document.body.classList.add('og3d-locked');

  const STORY_KEY = 'offgridpro-cinematic-story-v4-seen';
  const replayRequested = new URLSearchParams(window.location.search).get('replay') === '1';
  try {
    const wasSeen = sessionStorage.getItem(STORY_KEY) === '1';
    if (wasSeen && !replayRequested) {
      document.body.classList.remove('og3d-locked');
      root.remove();
      return;
    }
  } catch (_) { /* Session storage is optional. */ }

  const fallback = () => {
    if (!root.isConnected) return;
    root.className = 'og3d-root og3d-fallback';
    root.removeAttribute('aria-hidden');
    root.setAttribute('role', 'status');
    root.innerHTML = '<div class="og3d-fallback-brand"><span>OffGrid<strong>Pro</strong></span><p>Energy, coordinated. Value, shared locally.</p></div>';
    document.body.classList.remove('og3d-locked');
    window.setTimeout(() => { if (root.isConnected) root.remove(); }, 1900);
  };

  (async () => {
    const sources = [
      'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
      'https://unpkg.com/three@0.160.0/build/three.module.js'
    ];
    let THREE = null;
    for (const source of sources) {
      try { THREE = await import(source); break; } catch (error) { console.warn('Three.js CDN unavailable:', source, error); }
    }
    try {
      if (!root.isConnected) return;
      if (THREE) startStory(THREE); else fallback();
    } catch (error) {
      console.error('OffGridPro 3D splash initialisation failed.', error);
      fallback();
    }
  })();

  function startStory(THREE) {
    if (!root.isConnected || root.dataset.story3dV4Initialized === 'true') return;
    root.dataset.story3dV4Initialized = 'true';
    root.className = 'og3d-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-hidden', 'false');

  const DURATION = 25.5;
  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const chapters = [
    { at: 0.00, until: 0.17, eyebrow: 'THE NEIGHBOURHOOD', title: 'Energy is already all around us.', copy: 'One street. Different homes. Different energy needs.' },
    { at: 0.17, until: 0.31, eyebrow: 'THE PRODUCER', title: 'One home generates more than it needs.', copy: 'Solar serves the household first. Eligible surplus can be offered locally.' },
    { at: 0.31, until: 0.51, eyebrow: 'THE DECISION', title: 'The owner stays in control.', copy: 'A compact Producer Node works beside the distribution board. The owner reviews the surplus on a phone.' },
    { at: 0.51, until: 0.68, eyebrow: 'GRIDFLOW COORDINATION', title: 'A local exchange, coordinated intelligently.', copy: 'Physical electricity follows the local feeder. GridFlow coordinates availability, reserves and receiving demand.' },
    { at: 0.68, until: 0.84, eyebrow: 'POWER WHERE IT IS NEEDED', title: 'Homes come online as supply is matched.', copy: 'Receiver connections activate individually. Windows and household loads come alive as energy arrives.' },
    { at: 0.84, until: 0.93, eyebrow: 'DEMAND CHANGES', title: 'When a home is done, its branch releases.', copy: 'One receiver disconnects. Other homes remain connected. Energy is allocated where it is still needed.' },
    { at: 0.93, until: 1.00, eyebrow: 'OFFGRIDPRO', title: 'Energy, coordinated. Value, shared locally.', copy: 'Produce locally. Share intelligently. Build stronger communities.' }
  ];

  root.setAttribute('aria-label', 'OffGridPro local energy sharing story');
  root.innerHTML = `
    <div class="og3d-viewport" aria-hidden="true"><canvas class="og3d-canvas"></canvas></div>
    <div class="og3d-grade" aria-hidden="true"></div>
    <header class="og3d-header">
      <div class="og3d-lockup"><span class="og3d-mark"><i></i><b></b></span><span>OffGrid<strong>Pro</strong></span></div>
      <div class="og3d-live"><i></i> LOCAL ENERGY NETWORK</div>
    </header>
    <div class="og3d-copy" aria-live="polite">
      <p class="og3d-eyebrow" data-story-eyebrow>THE NEIGHBOURHOOD</p>
      <h1 data-story-title>Energy is already all around us.</h1>
      <p class="og3d-description" data-story-copy>One street. Different homes. Different energy needs.</p>
    </div>
    <div class="og3d-gridflow" aria-hidden="true" data-gridflow-card>
      <span class="og3d-gridflow-kicker">GRIDFLOW / LIVE COORDINATION</span>
      <strong>Supply matched to demand</strong>
      <div class="og3d-gridflow-steps"><span>Reserve protected</span><span>Surplus allocated</span><span>Receiver confirmed</span></div>
    </div>
    <div class="og3d-toast" aria-hidden="true" data-owner-toast>
      <span class="og3d-toast-dot"></span><div><small>OFFGRIDPRO PRODUCER</small><strong data-toast-title>Surplus available</strong><p data-toast-copy>Your household reserve is protected.</p></div>
    </div>
    <div class="og3d-disconnect" aria-hidden="true" data-disconnect>RECEIVER 02 RELEASED <span>NO CURRENT DEMAND</span></div>
    <div class="og3d-endcard" aria-hidden="true" data-endcard><div>OffGrid<strong>Pro</strong></div><p>Energy, coordinated. Value, shared locally.</p><span>PRODUCE LOCALLY <i></i> SHARE INTELLIGENTLY <i></i> BUILD TOGETHER</span></div>
    <div class="og3d-progress" aria-hidden="true"><span data-story-progress></span></div>
    <footer class="og3d-footer"><span data-story-step>01 / 07</span><span>A LOCAL ENERGY STORY</span></footer>
    <button class="og3d-skip" type="button" data-story-skip>SKIP STORY</button>
  `;

  const canvas = root.querySelector('.og3d-canvas');
  const titleEl = root.querySelector('[data-story-title]');
  const copyEl = root.querySelector('[data-story-copy]');
  const eyebrowEl = root.querySelector('[data-story-eyebrow]');
  const progressEl = root.querySelector('[data-story-progress]');
  const stepEl = root.querySelector('[data-story-step]');
  const gridCard = root.querySelector('[data-gridflow-card]');
  const toast = root.querySelector('[data-owner-toast]');
  const toastTitle = root.querySelector('[data-toast-title]');
  const toastCopy = root.querySelector('[data-toast-copy]');
  const header = root.querySelector('.og3d-header');
  const disconnectCard = root.querySelector('[data-disconnect]');
  const endcard = root.querySelector('[data-endcard]');
  const skipButton = root.querySelector('[data-story-skip]');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101c18);
  scene.fog = new THREE.FogExp2(0x17231d, 0.0105);
  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 420);
  camera.position.set(-24, 32, 36);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); }
  catch (error) { console.error('OffGridPro 3D splash requires WebGL.', error); fallback(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const clock = new THREE.Clock();
  const ambient = new THREE.HemisphereLight(0xc5d9e7, 0x4b3d2c, 1.65);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffd5a0, 3.1);
  sun.position.set(-38, 42, -48);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -52;
  sun.shadow.camera.right = 52;
  sun.shadow.camera.top = 52;
  sun.shadow.camera.bottom = -52;
  sun.shadow.bias = -0.00015;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x83b7a0, 1.05);
  fill.position.set(28, 18, -30);
  scene.add(fill);
  const warmInterior = new THREE.PointLight(0xffba72, 0, 12, 2);
  warmInterior.position.set(-1.8, 2.8, 0.0);
  scene.add(warmInterior);

  let seed = 82371;
  function rand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  const mat = (color, roughness = 0.78, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const mats = {
    plaster: mat(0xc9c1aa, 0.92), cream: mat(0xe5d9bd, 0.9), white: mat(0xe9e6da, 0.82), concrete: mat(0x77766d, 0.95), darkConcrete: mat(0x343b37, 0.98), road: mat(0x333b39, 0.97), roof: mat(0x37413e, 0.83), tile: mat(0x644c3f, 0.9), metal: mat(0x6c7775, 0.45, 0.72), darkMetal: mat(0x1a2421, 0.5, 0.58), glass: new THREE.MeshPhysicalMaterial({ color: 0x203e4b, roughness: 0.16, metalness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.12 }), solar: new THREE.MeshPhysicalMaterial({ color: 0x112b46, roughness: 0.22, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.1 }), green: new THREE.MeshStandardMaterial({ color: 0x0c5236, roughness: 0.48, metalness: 0.28 }), gold: new THREE.MeshStandardMaterial({ color: 0xc9a45e, roughness: 0.38, metalness: 0.5 }), skin: mat(0x744c37, 0.72), hair: mat(0x171714, 0.94), cloth: mat(0x174c38, 0.88), cloth2: mat(0xb7a17e, 0.9), wood: mat(0x604733, 0.86) };

  function canvasTex(width, height, painter) {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const ctx = c.getContext('2d'); painter(ctx, width, height);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }
  const plasterTexture = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c9c0ad'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 14000; i++) { const a = rand() * 0.08; ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(45,38,26,${a})`; ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2); }
    ctx.strokeStyle = 'rgba(70,60,44,.05)'; for (let y = 22; y < h; y += 52) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y + 2); ctx.stroke(); }
  });
  const skyTexture = canvasTex(1024, 512, (ctx, w, h) => {
    const gradient=ctx.createLinearGradient(0,0,0,h);
    gradient.addColorStop(0,'#192b39'); gradient.addColorStop(0.42,'#53606a'); gradient.addColorStop(0.68,'#e8a16a'); gradient.addColorStop(0.79,'#b96f52'); gradient.addColorStop(1,'#253a35');
    ctx.fillStyle=gradient; ctx.fillRect(0,0,w,h);
    for(let i=0;i<42;i++){ const x=rand()*w, y=rand()*h*0.62, rw=45+rand()*210, rh=5+rand()*18; ctx.fillStyle=`rgba(255,221,187,${0.018+rand()*0.035})`; ctx.beginPath(); ctx.ellipse(x,y,rw,rh,rand()*0.08,0,Math.PI*2); ctx.fill(); }
    ctx.fillStyle='rgba(15,28,30,.64)';
    for(let x=0;x<w;x+=8+rand()*18){ const bh=12+rand()*52; ctx.fillRect(x,h-bh,3+rand()*9,bh); }
  });
  scene.background = null;
  const sky = mesh(new THREE.SphereGeometry(170,48,28),new THREE.MeshBasicMaterial({map:skyTexture,side:THREE.BackSide,depthWrite:false,fog:false}),scene,0,0,0,false,false);
  sky.renderOrder=-20;
  const sunDisc=mesh(new THREE.SphereGeometry(1.9,24,16),new THREE.MeshBasicMaterial({color:0xffc27c}),scene,-38,27,-88,false,false);
  const sunGlow=new THREE.PointLight(0xffb875,1.5,90,2); sunGlow.position.copy(sunDisc.position); scene.add(sunGlow);

  const asphaltTexture = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#333a37'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 23000; i++) { const s = rand() * 2.2; const v = 34 + Math.floor(rand() * 45); ctx.fillStyle = `rgba(${v},${v+3},${v+2},${0.08 + rand()*0.16})`; ctx.fillRect(rand()*w,rand()*h,s,s); }
  });
  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTexture, color: 0xffffff, roughness: 0.93 });
  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTexture, color: 0xffffff, roughness: 0.98 });

  function mesh(geometry, material, parent = scene, x = 0, y = 0, z = 0, cast = true, receive = true) {
    const o = new THREE.Mesh(geometry, material); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = receive; parent.add(o); return o;
  }
  function box(parent, x, y, z, sx, sy, sz, material, cast = true, receive = true) {
    return mesh(new THREE.BoxGeometry(sx, sy, sz), material, parent, x, y, z, cast, receive);
  }
  function cylinder(parent, x, y, z, rTop, rBottom, h, material, radial = 12) {
    return mesh(new THREE.CylinderGeometry(rTop, rBottom, h, radial), material, parent, x, y, z);
  }
  function sphere(parent, x, y, z, sx, sy, sz, material, detail = 16) {
    const o = mesh(new THREE.SphereGeometry(1, detail, Math.max(8, detail >> 1)), material, parent, x, y, z);
    o.scale.set(sx, sy, sz); return o;
  }
  function segment(parent, a, b, radius, material, radial = 10) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), delta = new THREE.Vector3().subVectors(B, A);
    const o = mesh(new THREE.CylinderGeometry(radius * 0.83, radius, delta.length(), radial), material, parent);
    o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), delta.normalize());
    return o;
  }
  function curveTube(parent, points, radius, material, tubular = 80) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const tube = mesh(new THREE.TubeGeometry(curve, tubular, radius, 7, false), material, parent, 0, 0, 0, false, false);
    return { curve, tube };
  }
  function plane(parent, x, y, z, sx, sy, material) {
    return mesh(new THREE.PlaneGeometry(sx, sy), material, parent, x, y, z, false, true);
  }

  // Textures used by the environment are generated at runtime; there are no bitmap scene dependencies.
  function addGround() {
    const ground = mesh(new THREE.PlaneGeometry(180, 150), mat(0x626d5b, 1), scene, 0, -0.18, -2, false, true);
    ground.rotation.x = -Math.PI / 2;
    // Road and sidewalks form the foreground residential street.
    const road = mesh(new THREE.PlaneGeometry(110, 9.4), roadMat, scene, 0, 0.015, 14, false, true); road.rotation.x = -Math.PI / 2;
    box(scene, 0, 0.10, 9.05, 110, 0.2, 0.45, mats.concrete, false);
    box(scene, 0, 0.10, 18.95, 110, 0.2, 0.45, mats.concrete, false);
    const dashMat = mat(0xd8d0ae, 0.88);
    for (let x = -50; x <= 50; x += 8) box(scene, x, 0.032, 14, 3.2, 0.018, 0.12, dashMat, false, false);
    // Compound paved forecourt and pedestrian path.
    const drive = mesh(new THREE.PlaneGeometry(19, 8), mat(0x85877c, 0.96), scene, 0, 0.01, 6.5, false, true); drive.rotation.x = -Math.PI/2;
    for (let x=-8; x<=8; x+=1.6) box(scene,x,0.026,7.7,0.035,0.012,3.1,mat(0x9b9a8c,0.98),false,false);
    for (let x=-48; x<48; x+=12) {
      box(scene, x, 0.14, 19.55, 11.8, 0.22, 0.75, mat(0xb2ac9d,0.95), false);
    }
    return ground;
  }

  function addWindow(parent, x, y, z, w, h, facing = 'front', lit = false) {
    const frame = mat(0x292f2c, 0.54, 0.32);
    const glass = new THREE.MeshStandardMaterial({ color: lit ? 0x7c6040 : 0x263d43, emissive: lit ? 0xffb765 : 0x101f22, emissiveIntensity: lit ? 0.65 : 0.12, roughness: 0.22, metalness: 0.25 });
    glass.userData.isWindow = true;
    const group = new THREE.Group(); parent.add(group); group.position.set(x,y,z);
    if (facing === 'front') {
      box(group,0,0,0,w+0.12,h+0.12,0.12,frame,false);
      box(group,0,0,0.075,w,h,0.035,glass,false,false);
      box(group,0,0,0.1,0.045,h,0.025,frame,false,false);
      box(group,0,0,0.1,w,0.045,0.025,frame,false,false);
      box(group,0,-h/2-0.17,0.16,w+0.38,0.08,0.34,mats.concrete,false);
    } else if (facing === 'side') {
      box(group,0,0,0,0.12,h+0.12,w+0.12,frame,false);
      box(group,0.075,0,0,0.035,h,w,glass,false,false);
      box(group,0.1,0,0,0.025,h,0.045,frame,false,false);
      box(group,0.1,0,0,0.025,0.045,w,frame,false,false);
      box(group,0.12,-h/2-0.15,0,0.36,0.08,w+0.35,mats.concrete,false);
    }
    return { group, glass };
  }

  function addSolarArray(parent, x, y, z, countX = 4, countZ = 2, scale = 1) {
    const g = new THREE.Group(); parent.add(g); g.position.set(x,y,z);
    const slope = Math.atan2(2.0, 4.25);
    g.rotation.x = slope;
    const panelW = 1.18 * scale, panelH = 0.92 * scale, gap = 0.09 * scale;
    for (let ix=0; ix<countX; ix++) for (let iz=0; iz<countZ; iz++) {
      const px = (ix-(countX-1)/2)*(panelW+gap), py = (iz-(countZ-1)/2)*(panelH+gap);
      box(g,px,py,0,panelW,panelH,0.065,mats.darkMetal,false);
      const glass = box(g,px,py,0.039,panelW-0.07,panelH-0.07,0.018,mats.solar,false,false);
      const cellMat = new THREE.LineBasicMaterial({ color: 0x7189a0, transparent:true, opacity:0.62 });
      const lines = new THREE.Group(); g.add(lines);
      for(let k=1;k<6;k++) {
        const xx = -panelW/2 + (panelW*k/6);
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(xx,-panelH/2+0.04,0.052),new THREE.Vector3(xx,panelH/2-0.04,0.052)]);
        lines.add(new THREE.Line(geo,cellMat));
      }
      for(let k=1;k<4;k++) {
        const yy = -panelH/2 + (panelH*k/4);
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-panelW/2+0.04,yy,0.052),new THREE.Vector3(panelW/2-0.04,yy,0.052)]);
        lines.add(new THREE.Line(geo,cellMat));
      }
      glass.userData.panel = true;
    }
    return g;
  }

  function addRoof(parent, width, depth, eaveY, ridgeY, material, solar = false) {
    const g = new THREE.Group(); parent.add(g);
    const x = width/2, z = depth/2;
    const ridge = ridgeY, eave = eaveY;
    const verticesA = new Float32Array([-x,eave,z, x,eave,z, x,ridge,0, -x,ridge,0]);
    const verticesB = new Float32Array([x,eave,-z, -x,eave,-z, -x,ridge,0, x,ridge,0]);
    const geometry = new THREE.BufferGeometry();
    const verts = new Float32Array([...verticesA, ...verticesB]);
    geometry.setAttribute('position',new THREE.BufferAttribute(verts,3));
    geometry.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]); geometry.computeVertexNormals();
    const roofMesh = mesh(geometry,material,g,0,0,0,true,true); roofMesh.material.side = THREE.DoubleSide;
    // Fascia and ridge cap.
    segment(g,[-x,eave,z],[x,eave,z],0.11,mats.darkMetal);
    segment(g,[-x,eave,-z],[x,eave,-z],0.11,mats.darkMetal);
    segment(g,[-x,ridge,0],[x,ridge,0],0.10,mats.darkMetal);
    for(let i=-x+0.4;i<x;i+=1.2) {
      segment(g,[i,eave,z],[i,ridge,0],0.025,mats.darkMetal,6);
      segment(g,[i,eave,-z],[i,ridge,0],0.025,mats.darkMetal,6);
    }
    for(let t=0.16;t<0.92;t+=0.16) {
      const yy=eave+(ridge-eave)*t, zz=z*(1-t);
      segment(g,[-x,yy,zz],[x,yy,zz],0.018,mats.darkMetal,5);
      segment(g,[-x,yy,-zz],[x,yy,-zz],0.018,mats.darkMetal,5);
    }
    if(solar) {
      addSolarArray(g,0,eave+0.9,1.9,4,2,0.92);
      addSolarArray(g,-1.35,eave+1.0,-1.85,2,1,0.76);
    }
    return g;
  }

  const receivingHomes = [];
  function createHouse(options = {}) {
    const { x=0, z=0, width=8, depth=7, eave=4.2, ridge=6.2, target=false, solar=false, color=0xc9c1aa, receiverId=null } = options;
    const g = new THREE.Group(); scene.add(g); g.position.set(x,0,z);
    const wallMat = target ? plasterMat : mat(color,0.94);
    box(g,0,0.32,0,width+0.4,0.55,depth+0.35,mats.darkConcrete);
    box(g,0,0.62,0,width,0.22,depth,mat(0x8b8374,0.92));
    // Back and side walls. The front is deliberately cut away in the producer compound for the fly-through.
    box(g,0,eave/2,-depth/2,width,eave,0.24,wallMat);
    box(g,-width/2,eave/2,0,0.24,eave,depth,wallMat);
    box(g,width/2,eave/2,0,0.24,eave,depth,wallMat);
    if(target) {
      box(g,-width*0.38,eave/2,depth/2,width*0.24,eave,0.24,wallMat);
      box(g,width*0.38,eave/2,depth/2,width*0.24,eave,0.24,wallMat);
      // A lintel frames the architectural cutaway opening.
      box(g,0,eave-0.16,depth/2,width*0.54,0.32,0.28,mats.white);
    } else {
      box(g,0,eave/2,depth/2,width,eave,0.24,wallMat);
      box(g,0,1.15,depth/2+0.14,1.25,2.2,0.12,mats.wood);
      box(g,0,1.15,depth/2+0.22,1.05,2.0,0.035,mats.darkMetal,false,false);
      sphere(g,0.4,1.15,depth/2+0.27,0.045,0.045,0.045,mats.gold,10);
    }
    addRoof(g,width+0.7,depth+0.7,eave,ridge,mat(target?0x46514d:0x554b41,0.86),solar);
    // Front windows and deep reveals. Keep explicit window materials for receiver-state animation.
    const windowMaterials=[];
    if(target) {
      // The façade is intentionally open for the camera move, so its windows belong on the side wall.
      windowMaterials.push(addWindow(g,-width/2+0.04,2.5,0.55,1.3,1.25,'side',true).glass);
      windowMaterials.push(addWindow(g,-width/2+0.04,2.5,-1.55,1.3,1.25,'side',true).glass);
    } else {
      windowMaterials.push(addWindow(g,-width*0.27,2.3,depth/2+0.15,1.15,1.2,'front',false).glass);
      windowMaterials.push(addWindow(g,width*0.27,2.3,depth/2+0.15,1.15,1.2,'front',false).glass);
      windowMaterials.push(addWindow(g,-width/2+0.04,2.2,-0.4,1.25,1.1,'side',false).glass);
    }
    // Eaves, gutters, downpipes and small exterior fittings.
    segment(g,[-width/2-0.18,eave,depth/2+0.28],[width/2+0.18,eave,depth/2+0.28],0.055,mats.darkMetal,8);
    cylinder(g,width/2-0.18,2.2,depth/2+0.32,0.045,0.045,3.9,mats.darkMetal,8);
    box(g,-width/2-0.16,1.65,depth/2+0.16,0.22,0.42,0.12,mats.darkMetal);
    // Meter and compact receiver control enclosure on the external side facing the street.
    const meterX = width/2+0.14, meterZ = depth*0.05;
    box(g,meterX,1.65,meterZ,0.14,0.42,0.30,mats.white,false);
    box(g,meterX+0.085,1.71,meterZ,0.025,0.16,0.20,mats.darkMetal,false,false);
    const led = sphere(g,meterX+0.105,1.55,meterZ+0.03,0.035,0.035,0.035,mat(0x274e39,0.25,0.25),10);
    if (receiverId !== null) {
      const receiverNode = new THREE.Group(); g.add(receiverNode); receiverNode.position.set(meterX+0.22,2.08,meterZ+0.1); receiverNode.rotation.y=Math.PI/2;
      box(receiverNode,0,0,0,0.25,0.34,0.095,mats.white,false);
      box(receiverNode,0,0,0.052,0.18,0.23,0.014,mats.green,false,false);
      box(receiverNode,0,-0.12,0.061,0.06,0.018,0.012,mats.gold,false,false);
      const receiverLed = sphere(receiverNode,-0.08,0.12,0.063,0.018,0.018,0.018,mat(0x263d31,0.25,0.2),8);
      receivingHomes.push({ id:receiverId, group:g, windows:windowMaterials, led:receiverLed, baseLed:led, active:false });
    }
    // Rooftop water tank and small satellite dish give residential scale cues.
    if(!target && rand()>0.35) {
      cylinder(g,width*0.25,ridge+0.7,-depth*0.12,0.62,0.62,1.25,mat(0x1c3030,0.62),18);
      cylinder(g,width*0.25,ridge+1.35,-depth*0.12,0.64,0.64,0.08,mats.darkMetal,18);
      const dish = mesh(new THREE.SphereGeometry(0.42,16,8,0,Math.PI*2,0,Math.PI/2),mat(0xbcc0b5,0.55,0.35),g,-width*0.25,ridge+0.35,-depth*0.25);
      dish.rotation.x=Math.PI;
    }
    return g;
  }

  function addWallDetail(parent, x, y, z, w, h) {
    box(parent,x,y,z,w,h,0.1,mats.darkMetal,false);
    for(let i=0;i<5;i++) box(parent,x-w*0.35+i*w*0.175,y,z+0.065,0.025,h*0.62,0.025,mats.metal,false);
  }

  function createTree(x,z,scale=1) {
    const g = new THREE.Group(); scene.add(g); g.position.set(x,0,z); g.scale.setScalar(scale);
    const trunkMat=mat(0x514133,0.98);
    cylinder(g,0,1.35,0,0.22,0.34,2.7,trunkMat,9);
    const foliage=[0x294f37,0x345e3d,0x416d47,0x2a4933].map(c=>mat(c,0.96));
    for(let i=0;i<8;i++) {
      const a=i*Math.PI*2/8, r=0.72+rand()*0.36, y=3.05+rand()*1.05;
      const leaf=sphere(g,Math.cos(a)*r,y,Math.sin(a)*r,0.75+rand()*0.2,0.82+rand()*0.26,0.74+rand()*0.2,foliage[i%foliage.length],11);
      leaf.castShadow=true;
    }
    sphere(g,0,3.75,0,0.9,0.85,0.88,foliage[1],12);
    return g;
  }

  function createHuman(parent, x, z, scale=1, options={}) {
    const g=new THREE.Group(); parent.add(g); g.position.set(x,0,z); g.scale.setScalar(scale);
    const skin=options.skin || mats.skin, clothes=options.clothes || mats.cloth;
    // Torso is a tapered sculpted volume, not a flat billboard silhouette.
    const torsoGeo=new THREE.BufferGeometry();
    const v=new Float32Array([
      -0.28,0.82,-0.13, 0.28,0.82,-0.13, 0.22,1.47,-0.10, -0.22,1.47,-0.10,
      -0.28,0.82,0.13, 0.28,0.82,0.13, 0.22,1.47,0.10, -0.22,1.47,0.10
    ]);
    torsoGeo.setAttribute('position',new THREE.BufferAttribute(v,3));
    torsoGeo.setIndex([0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0]); torsoGeo.computeVertexNormals();
    const torso=mesh(torsoGeo,clothes,g,0,0,0,true,true);
    const neck=cylinder(g,0,1.52,0,0.10,0.12,0.23,skin,12);
    sphere(g,0,1.79,-0.01,0.17,0.22,0.17,skin,18);
    // Head shape, ears, hairline and nose make the figure read as a person at close range.
    sphere(g,0,1.91,-0.015,0.18,0.20,0.18,skin,18);
    sphere(g,0,2.055,-0.025,0.182,0.105,0.18,mats.hair,16);
    sphere(g,-0.18,1.91,0.0,0.035,0.065,0.045,skin,10);
    sphere(g,0.18,1.91,0.0,0.035,0.065,0.045,skin,10);
    sphere(g,0,1.89,-0.17,0.035,0.045,0.065,skin,10);
    const eyeMat=mat(0x171614,0.35);
    sphere(g,-0.065,1.94,-0.145,0.022,0.018,0.012,eyeMat,8);
    sphere(g,0.065,1.94,-0.145,0.022,0.018,0.012,eyeMat,8);
    // Legs with articulated knees and shoes.
    for(const side of [-1,1]) {
      const hip=[side*0.13,0.79,0], knee=[side*0.15,0.43,0.015], ankle=[side*0.16,0.11,0.04];
      segment(g,hip,knee,0.105,clothes,12); sphere(g,...knee,0.105,0.105,0.105,clothes,10);
      segment(g,knee,ankle,0.075,options.trousers || mat(0x242e2b,0.9),10);
      box(g,side*0.16,0.055,0.14,0.16,0.11,0.32,mat(0x171c1a,0.75),true);
    }
    // Left arm relaxed. Right arm is bent to hold a phone in front of the torso.
    const shoulderL=[-0.28,1.39,0], elbowL=[-0.43,1.08,0.08], wristL=[-0.42,0.78,0.15];
    segment(g,shoulderL,elbowL,0.085,clothes,12); sphere(g,...elbowL,0.082,0.082,0.082,skin,10); segment(g,elbowL,wristL,0.06,skin,10); sphere(g,...wristL,0.065,0.075,0.065,skin,10);
    const shoulderR=[0.28,1.39,0], elbowR=[0.39,1.13,-0.19], wristR=[0.20,1.18,-0.44];
    segment(g,shoulderR,elbowR,0.09,clothes,12); sphere(g,...elbowR,0.087,0.087,0.087,skin,10); segment(g,elbowR,wristR,0.062,skin,10); sphere(g,...wristR,0.07,0.075,0.07,skin,10);
    // Phone screen is a crisp, canvas-rendered UI texture, independent of the camera text overlay.
    const phoneCanvas=document.createElement('canvas'); phoneCanvas.width=512; phoneCanvas.height=900;
    const pctx=phoneCanvas.getContext('2d');
    const grad=pctx.createLinearGradient(0,0,0,900); grad.addColorStop(0,'#0b251a'); grad.addColorStop(1,'#07140f'); pctx.fillStyle=grad; pctx.fillRect(0,0,512,900);
    pctx.fillStyle='#20d987'; pctx.font='bold 40px Arial'; pctx.fillText('OffGridPro',42,92);
    pctx.fillStyle='#d9e8dd'; pctx.font='28px Arial'; pctx.fillText('PRODUCER ACCOUNT',42,158);
    const phoneTex=new THREE.CanvasTexture(phoneCanvas); phoneTex.colorSpace=THREE.SRGBColorSpace; phoneTex.anisotropy=4;
    function paintPhone(approved) {
      const ctx=phoneCanvas.getContext('2d');
      const background=ctx.createLinearGradient(0,0,0,900); background.addColorStop(0,'#0b251a'); background.addColorStop(1,'#07140f');
      ctx.fillStyle=background; ctx.fillRect(0,0,512,900);
      ctx.fillStyle='#20d987'; ctx.font='bold 40px Arial'; ctx.textAlign='left'; ctx.fillText('OffGridPro',42,92);
      ctx.fillStyle='#d9e8dd'; ctx.font='28px Arial'; ctx.fillText('PRODUCER ACCOUNT',42,158);
      ctx.fillStyle='#173d2b'; ctx.beginPath(); ctx.roundRect(28,215,456,420,28); ctx.fill();
      ctx.fillStyle=approved?'#37df98':'#77e6a8'; ctx.beginPath(); ctx.arc(256,310,56,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#082215'; ctx.font='bold 66px Arial'; ctx.textAlign='center'; ctx.fillText(approved?'OK':'OK',256,333);
      ctx.fillStyle='#f1f5f0'; ctx.font='bold 42px Arial'; ctx.fillText(approved?'Sharing active':'Surplus available',256,430);
      ctx.fillStyle='#b9cbbd'; ctx.font='30px Arial'; ctx.fillText(approved?'2.4 kWh allocated':'4.8 kWh eligible to share',256,490);
      ctx.fillStyle=approved?'#c9a45e':'#16bd78'; ctx.beginPath(); ctx.roundRect(72,535,368,72,22); ctx.fill();
      ctx.fillStyle='#052116'; ctx.font='bold 34px Arial'; ctx.fillText(approved?'Approved':'Approve sharing',256,582);
      ctx.textAlign='left';
      phoneTex.needsUpdate=true;
    }
    paintPhone(false);
    const phoneMat=new THREE.MeshBasicMaterial({map:phoneTex});
    const phone=new THREE.Group(); g.add(phone); phone.position.set(0.19,1.20,-0.55); phone.rotation.x=0.05;
    box(phone,0,0,0,0.086,0.164,0.012,mat(0x080d0c,0.28,0.35),true);
    const screen=mesh(new THREE.PlaneGeometry(0.076,0.147),phoneMat,phone,0,0,0.0072,false,false);
    sphere(phone,0,0.074,0.008,0.012,0.0025,0.002,mat(0x303b37,0.35),8);
    // Fingers wrap the lower edge of the device.
    for(let i=0;i<3;i++) sphere(phone,-0.022+i*0.022,-0.078,0.009,0.010,0.018,0.009,skin,8);
    sphere(phone,0.046,-0.008,0.006,0.012,0.020,0.010,skin,8);
    // Clothing seams and subtle shoulder folds.
    for(let i=0;i<3;i++) segment(g,[-0.18+i*0.08,1.25,0.136],[-0.12+i*0.08,1.02,0.137],0.008,mat(0x4d725d,0.96),5);
    phone.userData.screenContext=phoneCanvas.getContext('2d');
    phone.userData.screenTexture=phoneTex;
    phone.userData.paintScreen=paintPhone;
    g.userData.phone=phone;
    return g;
  }

  function createProducerNode(parent,x,y,z) {
    const g=new THREE.Group(); parent.add(g); g.position.set(x,y,z);
    const enclosure=mat(0xd8ddd5,0.48,0.28);
    box(g,0,0,0,0.30,0.40,0.11,enclosure,true);
    box(g,0,0.035,0.058,0.24,0.26,0.014,mat(0x182d25,0.32,0.38),false,false);
    box(g,0,0.045,0.070,0.20,0.18,0.010,mat(0x0c2319,0.2,0.12),false,false);
    // Screen bezel and hardware controls.
    box(g,-0.085,0.17,0.073,0.022,0.012,0.009,mats.gold,false,false);
    box(g,0,0.17,0.073,0.022,0.012,0.009,mats.gold,false,false);
    for(let i=0;i<3;i++) sphere(g,-0.065+i*0.065,-0.145,0.073,0.014,0.014,0.012,mat(i===1?0x21d98a:0x486657,0.25,0.2),8);
    for(let i=0;i<4;i++) box(g,-0.09+i*0.06,-0.215,0.01,0.016,0.03,0.024,mats.darkMetal,false);
    // Glands and cable tails are visibly smaller than the enclosure.
    for(let i=0;i<3;i++) {
      cylinder(g,-0.075+i*0.075,-0.245,0,0.020,0.020,0.06,mats.darkMetal,10).rotation.x=Math.PI/2;
      curveTube(g,[[-0.075+i*0.075,-0.285,0.01],[-0.075+i*0.075,-0.39,0.06],[-0.06+i*0.075,-0.49,0.11]],0.012,mat(i===0?0x242c2a:i===1?0x2462a5:0xb34837,0.7),18);
    }
    // Small printed wordmark plaque.
    const plaqueTex=canvasTex(512,160,(ctx,w,h)=>{ctx.clearRect(0,0,w,h);ctx.fillStyle='#164d34';ctx.font='bold 58px Arial';ctx.textAlign='center';ctx.fillText('OffGridPro',w/2,104);});
    const plaque=mesh(new THREE.PlaneGeometry(0.26,0.075),new THREE.MeshBasicMaterial({map:plaqueTex,transparent:true}),g,0,0.13,0.086,false,false);
    return g;
  }

  function createDistributionBoard(parent,x,y,z) {
    const g=new THREE.Group(); parent.add(g); g.position.set(x,y,z);
    box(g,0,0,0,0.72,0.84,0.13,mat(0xe4e2d8,0.66),true);
    box(g,0,0,0.075,0.58,0.68,0.025,mat(0x242d2a,0.4,0.2),false,false);
    for(let i=0;i<4;i++) {
      box(g,-0.21+i*0.14,0.08,0.098,0.105,0.31,0.035,mat(0xc7c9c1,0.38,0.36),false,false);
      box(g,-0.21+i*0.14,0.13,0.121,0.055,0.08,0.023,mat(0x222b27,0.36),false,false);
      sphere(g,-0.21+i*0.14,-0.16,0.125,0.016,0.016,0.012,mat(0x65c987,0.28),8);
    }
    return g;
  }

  function addPole(x,z) {
    const g=new THREE.Group(); scene.add(g); g.position.set(x,0,z);
    const poleMat=mat(0x6c6555,0.85);
    cylinder(g,0,3.8,0,0.115,0.17,7.6,poleMat,10);
    segment(g,[-0.75,7.05,0],[0.75,7.05,0],0.075,mats.darkMetal,8);
    for(const xx of [-0.62,-0.2,0.2,0.62]) {
      cylinder(g,xx,7.2,0,0.055,0.055,0.28,mat(0xddd9ca,0.42),8);
      sphere(g,xx,7.36,0,0.06,0.05,0.06,mat(0xd7d4c8,0.45),8);
    }
    box(g,0,6.68,0,0.34,0.28,0.22,mat(0x88795d,0.65),false);
    return g;
  }

  const streetLamps=[];
  function addStreetLight(x,z) {
    const g=new THREE.Group(); scene.add(g); g.position.set(x,0,z);
    cylinder(g,0,4.2,0,0.07,0.105,8.4,mats.darkMetal,10);
    segment(g,[0,8.25,0],[0.85,8.4,0],0.06,mats.darkMetal,8);
    box(g,0.98,8.36,0,0.48,0.12,0.3,mat(0xd2c49d,0.35,0.15),false);
    const lamp=new THREE.PointLight(0xffd292,0,12,2); lamp.position.set(0.98,8.2,0); g.add(lamp);
    g.userData.lamp=lamp; streetLamps.push(lamp); return g;
  }

  function addCar(x,z,rotation=0,color=0x344e4a) {
    const g=new THREE.Group(); scene.add(g); g.position.set(x,0.12,z); g.rotation.y=rotation;
    const bodyMat=mat(color,0.34,0.45);
    box(g,0,0.48,0,3.25,0.78,1.55,bodyMat,true);
    box(g,0,0.99,-0.16,1.82,0.62,1.25,mat(0x1f3438,0.22,0.15),true);
    box(g,0,1.04,0.49,1.56,0.49,0.035,mat(0x142a30,0.16,0.2),false,false);
    box(g,0,1.04,-0.80,1.56,0.49,0.035,mat(0x142a30,0.16,0.2),false,false);
    for(const xx of [-1.05,1.05]) for(const zz of [-0.79,0.79]) {
      const wheel=cylinder(g,xx,0.32,zz,0.34,0.34,0.18,mat(0x171a19,0.95),14); wheel.rotation.z=Math.PI/2;
      const hub=cylinder(g,xx,0.32,zz+Math.sign(zz)*0.1,0.16,0.16,0.025,mats.metal,12); hub.rotation.z=Math.PI/2;
    }
    for(const xx of [-1.32,1.32]) box(g,xx,0.56,0.79,0.23,0.14,0.025,mat(0xffe8bd,0.25,0.05),false,false);
    return g;
  }

  function addFence() {
    const postMat=mat(0xd0c8b6,0.82), railMat=mat(0x252e2a,0.46,0.45);
    for(const z of [-8.4,8.4]) {
      for(let x=-9;x<=9;x+=1.4) box(scene,x,0.95,z,0.17,1.9,0.18,postMat,false);
      box(scene,0,1.4,z,18,0.09,0.09,railMat,false);
      box(scene,0,0.42,z,18,0.09,0.09,railMat,false);
      for(let x=-8.2;x<=8.2;x+=0.28) box(scene,x,0.91,z,0.045,0.92,0.045,railMat,false);
    }
    for(const x of [-9,9]) {
      box(scene,x,1.0,0,0.16,2.0,17,postMat,false);
    }
    // Sliding gate with visible frame and narrow metal infill.
    box(scene,0,1.0,8.4,4.0,1.95,0.12,railMat,false);
    for(let x=-1.85;x<=1.85;x+=0.25) box(scene,x,1.0,8.48,0.04,1.65,0.04,mat(0x545e56,0.5,0.48),false);
  }

  function addRoomInterior() {
    // Main producer compound is an architectural cutaway: front wall is open so the camera can fly in.
    const h = createHouse({x:0,z:0,width:8.4,depth:7.2,eave:4.35,ridge:6.35,target:true,solar:true});
    // Interior ceiling beams, skirting, flooring and a warm rug.
    box(h,0,0.18,0,8.0,0.12,6.85,mat(0x8d7961,0.9),false);
    box(h,0,0.115,0,4.4,0.035,3.3,mat(0x87705d,0.99),false);
    for(const x of [-3.9,3.9]) box(h,x,0.18,0,0.12,0.16,6.6,mats.wood,false);
    // Wall-mounted distribution board and compact node on the back wall.
    createDistributionBoard(h,-0.55,2.65,-3.52);
    createProducerNode(h,0.65,2.5,-3.51);
    // Utility conduits run vertically and then along the skirting. They are subtle, not glowing magic lines.
    const conduitMat=mat(0x7d827b,0.52,0.38);
    curveTube(h,[[-1.0,3.0,-3.35],[-1.0,3.9,-3.3],[-0.4,3.95,-3.3],[0.65,3.9,-3.3],[0.65,2.8,-3.3]],0.035,conduitMat,28);
    curveTube(h,[[0.65,2.1,-3.3],[0.65,0.36,-3.3],[1.0,0.26,-3.15]],0.032,conduitMat,22);
    // Living-room furniture, framed artwork and practical lighting.
    box(h,-1.8,0.72,-0.35,2.2,0.65,0.85,mat(0x635346,0.93));
    box(h,-1.8,1.13,-0.72,2.2,0.3,0.3,mat(0x725e4c,0.94));
    for(const x of [-2.55,-1.8,-1.05]) box(h,x,0.92,0.12,0.58,0.45,0.76,mat(0x75604c,0.92));
    box(h,0.2,0.42,0.95,1.4,0.13,0.75,mats.wood);
    for(const x of [-0.3,0.7]) box(h,x,0.22,0.7,0.08,0.35,0.08,mats.darkMetal,false);
    // Framed wall artwork.
    box(h,-2.6,2.85,-3.36,1.0,0.65,0.055,mats.darkMetal,false);
    box(h,-2.6,2.85,-3.32,0.88,0.53,0.02,mat(0x244f40,0.75),false,false);
    // Indoor plant.
    cylinder(h,3.0,0.35,-2.0,0.32,0.25,0.55,mat(0x8b6347,0.83),16);
    for(let i=0;i<7;i++) {
      const a=i*Math.PI*2/7; segment(h,[3,0.6,-2],[3+Math.cos(a)*0.25,1.35+rand()*0.45,-2+Math.sin(a)*0.22],0.035,mat(0x376b43,0.95),7);
      sphere(h,3+Math.cos(a)*0.28,1.37+rand()*0.36,-2+Math.sin(a)*0.25,0.13,0.32,0.12,mat(0x3b774b,0.96),10);
    }
    // Resident standing in the room, phone held toward the camera.
    const person=createHuman(h,-1.1,-0.15,0.98,{skin:mats.skin,clothes:mats.cloth});
    person.rotation.y=-0.55;
    warmInterior.position.set(-1.4,3.1,0.0); warmInterior.intensity=2.6;
    // Front and side cutaway edges are finished with plaster returns.
    box(h,-2.35,2.05,3.6,0.18,4.1,0.22,mats.white,false);
    box(h,2.35,2.05,3.6,0.18,4.1,0.22,mats.white,false);
    return {house:h,person,phone:person.userData.phone};
  }

  function addStreetProps() {
    // Utility poles on the local street feeder.
    const poles=[];
    for(const x of [-22,-11,0,11,22]) poles.push(addPole(x,13.25));
    addPole(0,-12.0);
    // Main overhead line along the street.
    const wireMat=mat(0x252c29,0.38,0.72);
    curveTube(scene,[[-22,7.1,13.25],[-16.5,6.7,13.25],[-11,7.1,13.25],[-5.5,6.75,13.25],[0,7.1,13.25],[5.5,6.75,13.25],[11,7.1,13.25],[16.5,6.75,13.25],[22,7.1,13.25]],0.027,wireMat,150);
    curveTube(scene,[[-22,6.75,13.25],[-11,6.45,13.25],[0,6.75,13.25],[11,6.45,13.25],[22,6.75,13.25]],0.022,wireMat,120);
    // Service drops to receiving houses.
    curveTube(scene,[[-11,6.7,13.25],[-12.4,5.2,9.5],[-13.0,3.7,4.5],[-13.1,2.15,-0.07]],0.025,wireMat,70);
    curveTube(scene,[[11,6.7,13.25],[14.5,5.2,9.5],[18,3.7,4.5],[20.9,2.15,-0.07]],0.025,wireMat,70);
    // Rear receiving connection follows a small lane pole.
    curveTube(scene,[[0,7.1,13.25],[6.5,6.0,9],[6.5,5.3,3],[6.5,4.5,-5],[5.2,3.2,-10],[3.9,2.15,-14.67]],0.025,wireMat,110);
    for(let x=-48;x<=48;x+=24) addStreetLight(x,10.0);
    addCar(-19,15.4,0,0x5d392d); addCar(18,12.2,Math.PI,0x324b50); addCar(35,16.4,0,0x8a8779);
  }

  function addCompoundLandscaping() {
    addFence();
    createTree(-7.5,5.0,1.15); createTree(7.6,5.7,1.0); createTree(-11,12.8,1.3); createTree(12,12.2,1.2);
    createTree(-24,-3,1.5); createTree(25,-2,1.45); createTree(-26,8,1.2); createTree(28,5,1.3);
    // Plant beds and low boundary shrubs.
    for(const x of [-8,-6.7,6.7,8]) for(let i=0;i<3;i++) sphere(scene,x,0.48,3+i*0.6,0.38,0.42,0.42,mat(0x315f3d,0.98),9);
    // Human silhouettes on the street and inside nearby compounds.
    createHuman(scene,-8.4,11.4,0.78,{clothes:mat(0xb38f5c,0.9)}).rotation.y=Math.PI;
    createHuman(scene,8.5,10.7,0.82,{clothes:mat(0x263d62,0.9)}).rotation.y=0;
    createHuman(scene,28,4.2,0.78,{clothes:mat(0xb3a17a,0.9)}).rotation.y=0.7;
  }

  function createReceiverHouse(x,z,id,solar=false) {
    const g=createHouse({x,z,width:7.3,depth:6.6,eave:3.9,ridge:5.65,solar,color:[0xc8bba4,0xbeb8aa,0xd2c2a8][id%3],receiverId:id});
    const record=receivingHomes.find(h=>h.id===id); record.homePosition=new THREE.Vector3(x,0,z);
    return g;
  }

  addGround();
  const producerRoom=addRoomInterior();
  const producerPhone=producerRoom.phone;
  let phoneApproved=false;
  // Reuse the house generator for the surrounding compounds; the solar producer sits in the centre.
  // Receiver homes are placed on the two feeder branches and the rear lane.
  createReceiverHouse(-17,-0.4,1,true);
  createReceiverHouse(17,-0.4,2,false);
  createReceiverHouse(0,-15,3,true);
  // More ordinary homes extend the street beyond the participating compounds.
  createHouse({x:-31,z:1,width:7.1,depth:6.5,eave:3.8,ridge:5.5,solar:false,color:0xbeb6a8});
  createHouse({x:31,z:1,width:7.1,depth:6.5,eave:3.8,ridge:5.5,solar:true,color:0xc8bda9});
  createHouse({x:-17,z:-28,width:7.2,depth:6.4,eave:3.9,ridge:5.6,solar:false,color:0xc9c0af});
  createHouse({x:17,z:-28,width:7.2,depth:6.4,eave:3.9,ridge:5.6,solar:true,color:0xb9b5a6});
  createHouse({x:-31,z:-15,width:7.0,depth:6.3,eave:3.8,ridge:5.45,solar:false,color:0xd0c5b1});
  createHouse({x:31,z:-15,width:7.0,depth:6.3,eave:3.8,ridge:5.45,solar:false,color:0xc2bba9});
  addStreetProps();
  addCompoundLandscaping();

  // Producer node's physical export path exits the house, reaches the pole line and travels to the receiver branches.
  const baseMaterial = new THREE.MeshStandardMaterial({ color:0x8a693d, emissive:0x4d2b0b, emissiveIntensity:0.12, transparent:true, opacity:0.62, roughness:0.5 });
  const feederMain = curveTube(scene,[[4.0,2.0,1.2],[5.2,2.0,4.6],[5.5,3.3,8.0],[5.5,6.4,13.25],[0,6.4,13.25]],0.045,baseMaterial,100);
  const feederLeft = curveTube(scene,[[0,6.4,13.25],[-11,6.4,13.25],[-22,6.4,13.25]],0.038,baseMaterial,90);
  const feederRight = curveTube(scene,[[0,6.4,13.25],[11,6.4,13.25],[22,6.4,13.25]],0.038,baseMaterial,90);
  const branchOne = curveTube(scene,[[-11,6.4,13.25],[-12.4,5.2,9.5],[-13.0,3.7,4.5],[-13.1,2.15,-0.07]],0.038,baseMaterial,80);
  const branchTwo = curveTube(scene,[[11,6.4,13.25],[14.5,5.2,9.5],[18,3.7,4.5],[20.9,2.15,-0.07]],0.038,baseMaterial,80);
  const branchThree = curveTube(scene,[[0,6.4,13.25],[6.5,6.0,9],[6.5,5.3,3],[6.5,4.5,-5],[5.2,3.2,-10],[3.9,2.15,-14.67]],0.038,baseMaterial,110);
  const powerPaths=[feederMain.curve,feederLeft.curve,feederRight.curve,branchOne.curve,branchTwo.curve,branchThree.curve];
  const pulseMaterial = new THREE.MeshStandardMaterial({ color:0xffd07a, emissive:0xff8a20, emissiveIntensity:2.4, roughness:0.24, metalness:0.1 });
  const powerPulses=[];
  const pulsePath=[0,0,1,1,2,2,3,3,4,4,5];
  for(let i=0;i<pulsePath.length;i++) {
    const pulse=sphere(scene,0,0,0,0.12,0.12,0.12,pulseMaterial,12); powerPulses.push({mesh:pulse,offset:(i%2)*0.48+(i/11)*0.06,pathIndex:pulsePath[i]});
  }
  // Digital coordination is a separate green information layer, not a physical glowing cable.
  const dataMaterial = new THREE.MeshBasicMaterial({ color:0x4ee69a, transparent:true, opacity:0.46 });
  const dataLineObjects=[
    curveTube(scene,[[0.6,3.15,-3.3],[1.8,5.8,-1.5],[0,9,1],[0,13,5],[0,18,12]],0.018,dataMaterial,90),
    curveTube(scene,[[0,18,12],[-9,18,7],[-17,13,5]],0.018,dataMaterial,60),
    curveTube(scene,[[0,18,12],[10,18,7],[17,13,5]],0.018,dataMaterial,60),
    curveTube(scene,[[0,18,12],[0,20,-1],[0,16,-10]],0.018,dataMaterial,60)
  ];
  const dataPaths=dataLineObjects.map(item=>item.curve);
  dataLineObjects.forEach(item=>{item.tube.visible=false;});
  const dataPulseMaterial = new THREE.MeshBasicMaterial({color:0x73ffb3});
  const dataPulses=[];
  for(let i=0;i<5;i++) { const p=sphere(scene,0,0,0,0.075,0.075,0.075,dataPulseMaterial,10); dataPulses.push({mesh:p,offset:i/5}); }

  const producerNodeGlow = new THREE.PointLight(0x39e891,0,2.8,2); producerNodeGlow.position.set(0.65,2.5,-3.30); scene.add(producerNodeGlow);
  const receiverLedLights = receivingHomes.map(home=>{const l=new THREE.PointLight(0x43e99a,0,2.2,2); const p=home.group.position; l.position.set(p.x+3.9,1.8,p.z+0.3); scene.add(l); return l;});
  const powerTubes=[feederMain,feederLeft,feederRight,branchOne,branchTwo,branchThree];
  powerTubes.forEach(item=>{item.tube.visible=false;});

  // Camera path: one continuous move from street height to rooftop, through the cutaway, then back over the feeder.
  const cameraPoints=[
    [-27,31,34],[-19,27,27],[-10,21,21],[-2,15,15],[0,10,10],
    [0.2,7.0,6.6],[0.1,4.0,3.8],[0.5,2.8,1.3],[0.2,2.45,-1.55],[0.7,2.35,-2.9],
    [1.6,2.5,-0.2],[2.8,4.6,6.8],[2.0,11.5,18.0],[0,19,28],[0,23,25],
    [-8,21,18],[-15,18,15],[-7,24,25],[0,29,34]
  ].map(p=>new THREE.Vector3(...p));
  const targetPoints=[
    [0,1,0],[0,1,0],[0,1,0],[0,2,0],[0,2,0],
    [0,2,-0.5],[0,2,-1.5],[0.3,2,-3.1],[0.65,2.1,-3.4],[0.5,1.8,-3.35],
    [-1.0,1.6,-0.7],[0,1.6,0],[0,0,0],[0,0,0],[0,0,0],
    [0,0,0],[0,0,0],[0,0,0],[0,0,0]
  ].map(p=>new THREE.Vector3(...p));
  const cameraPath=new THREE.CatmullRomCurve3(cameraPoints,false,'catmullrom',0.42);
  const targetPath=new THREE.CatmullRomCurve3(targetPoints,false,'catmullrom',0.42);

  function resize() {
    const w=Math.max(1,root.clientWidth), h=Math.max(1,root.clientHeight);
    camera.aspect=w/h; camera.updateProjectionMatrix(); renderer.setSize(w,h,false);
  }
  resize();
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (resizeObserver) resizeObserver.observe(root);
  else window.addEventListener('resize', resize, {passive:true});

  let currentChapter=-1, finished=false, raf=0, startAt=0;
  function setChapter(index) {
    if(index===currentChapter) return;
    currentChapter=index;
    const c=chapters[index];
    eyebrowEl.textContent=c.eyebrow; titleEl.textContent=c.title; copyEl.textContent=c.copy;
    stepEl.textContent=String(index+1).padStart(2,'0')+' / 07';
    const copy=root.querySelector('.og3d-copy');
    copy.classList.toggle('is-finale',index===chapters.length-1);
    copy.classList.remove('is-entering'); void copy.offsetWidth; copy.classList.add('is-entering');
  }
  function setReceiver(homeIndex,active) {
    const home=receivingHomes[homeIndex]; if(!home || home.active===active) return;
    home.active=active;
    home.windows.forEach(windowMaterial=>{
      if(!windowMaterial || !windowMaterial.emissive) return;
      windowMaterial.emissive.setHex(active?0xffb65e:0x101f22);
      windowMaterial.emissiveIntensity=active?1.8:0.10;
      if(active) windowMaterial.color.setHex(0x8a6741); else windowMaterial.color.setHex(0x263d43);
    });
    home.led.material.color.setHex(active?0x56f0a0:0x274e39);
    home.led.material.emissive = new THREE.Color(active?0x35db83:0x000000);
    home.led.material.emissiveIntensity=active?1.8:0;
    receiverLedLights[homeIndex].intensity=active?1.25:0;
  }
  function setSceneStates(t) {
    const network = t >= 15.4;
    gridCard.classList.toggle('is-visible',t>=13.1 && t<22.8);
    toast.classList.toggle('is-visible',t>=8.8 && t<13.6);
    const approved = t >= 11.8;
    if (approved !== phoneApproved) {
      phoneApproved = approved;
      toastTitle.textContent = approved ? 'Sharing approved' : 'Surplus available';
      toastCopy.textContent = approved
        ? 'Producer reserve remains protected.'
        : 'Your household reserve is protected.';
      producerPhone.userData.paintScreen(approved);
    }
    setReceiver(0,network && t>=16.1);
    setReceiver(1,network && t>=17.2 && t<22.0);
    setReceiver(2,network && t>=18.35);
    disconnectCard.classList.toggle('is-visible',t>=21.8 && t<23.7);
    header.classList.toggle('is-finale', t >= 23.55);
    endcard.classList.toggle('is-visible',t>=24.05);
    warmInterior.intensity = t>8.4 && t<13.8 ? 3.1 : 0.8;
    producerNodeGlow.intensity=t>8.5 && t<22.5 ? 1.0 : 0.1;
  }

  function animate(now) {
    if(finished) return;
    if(!startAt) startAt=now;
    const elapsed=(now-startAt)/1000;
    const t=Math.min(elapsed/DURATION,1);
    const time=clock.getElapsedTime();
    const chapterIndex=chapters.findIndex((c,i)=>t>=c.at && t<c.until);
    setChapter(chapterIndex<0?chapters.length-1:chapterIndex);
    progressEl.style.width=(t*100).toFixed(2)+'%';
    const cp=cameraPath.getPointAt(t);
    const tp=targetPath.getPointAt(t);
    camera.position.copy(cp);
    camera.lookAt(tp);
    const interiorFocus = Math.min(
      THREE.MathUtils.smoothstep(t, 0.30, 0.405),
      1 - THREE.MathUtils.smoothstep(t, 0.485, 0.585)
    );
    const desiredFov = THREE.MathUtils.lerp(43.5, 39.5, Math.max(0, interiorFocus));
    if (Math.abs(camera.fov - desiredFov) > 0.035) {
      camera.fov = desiredFov;
      camera.updateProjectionMatrix();
    }
    // Subtle drone stabilization and living-world motion.
    camera.position.y += Math.sin(time*0.55)*0.035;
    sun.intensity = THREE.MathUtils.lerp(3.0,2.1,Math.max(0,(t-0.48)/0.52));
    const streetNight=THREE.MathUtils.smoothstep(elapsed,14.2,19.8);
    streetLamps.forEach(lamp=>{lamp.intensity=streetNight*1.55;});
    sunGlow.intensity=THREE.MathUtils.lerp(1.5,0.65,streetNight);
    ambient.intensity = THREE.MathUtils.lerp(1.7,1.15,Math.max(0,(t-0.5)/0.5));
    scene.fog.color.set(t>0.56?0x101a20:0x17231d);
    scene.fog.density = THREE.MathUtils.lerp(0.009,0.012,Math.max(0,(t-0.55)/0.45));
    const powerActive=elapsed>=15.2;
    feederMain.tube.visible=powerActive;
    feederLeft.tube.visible=powerActive;
    feederRight.tube.visible=powerActive;
    branchOne.tube.visible=powerActive && elapsed>=16.1;
    branchTwo.tube.visible=powerActive && elapsed>=17.2 && elapsed<22.0;
    branchThree.tube.visible=powerActive && elapsed>=18.35;
    dataLineObjects.forEach(item=>{item.tube.visible=elapsed>=13.0;});
    powerPulses.forEach((p,i)=>{
      const pathIndex=p.pathIndex;
      const start=(elapsed*0.26+p.offset)%1;
      const pos=powerPaths[pathIndex].getPointAt(start);
      p.mesh.position.copy(pos); p.mesh.visible=powerActive && (pathIndex<=2 || (pathIndex===3 && elapsed>=16.1) || (pathIndex===4 && elapsed>=17.2 && elapsed<22.0) || (pathIndex===5 && elapsed>=18.35));
      const pulseScale=0.75+0.25*Math.sin(time*7+i); p.mesh.scale.setScalar(pulseScale);
    });
    dataPulses.forEach((p,i)=>{
      const pathIndex=i%dataPaths.length; const pos=dataPaths[pathIndex].getPointAt((elapsed*0.19+p.offset)%1);
      p.mesh.position.copy(pos); p.mesh.visible=elapsed>=13.0;
    });
    // Receiver windows are switched by their individual demand states below.
    setSceneStates(elapsed);
    renderer.render(scene,camera);
    header.classList.add('is-ready');
    if(elapsed>=DURATION) { finish(); return; }
    raf=requestAnimationFrame(animate);
  }

  let resourcesReleased = false;
  function releaseResources() {
    if (resourcesReleased) return;
    resourcesReleased = true;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    scene.traverse((object) => {
      if (object.geometry) geometries.add(object.geometry);
      const list = Array.isArray(object.material) ? object.material : (object.material ? [object.material] : []);
      list.forEach((material) => {
        materials.add(material);
        Object.values(material).forEach((value) => { if (value && value.isTexture) textures.add(value); });
      });
    });
    textures.forEach((texture) => texture.dispose());
    materials.forEach((material) => material.dispose());
    geometries.forEach((geometry) => geometry.dispose());
    if (renderer.renderLists && typeof renderer.renderLists.dispose === 'function') renderer.renderLists.dispose();
    renderer.dispose();
    if (renderer.forceContextLoss) renderer.forceContextLoss();
  }

  function finish() {
    if(finished) return; finished=true;
    if(raf) cancelAnimationFrame(raf);
    if (resizeObserver) resizeObserver.disconnect();
    else window.removeEventListener('resize', resize);
    root.classList.add('og3d-leaving');
    document.body.classList.remove('og3d-locked');
    window.setTimeout(()=>{ if(root.isConnected) root.remove(); releaseResources(); },900);
  }
  function skip() { finish(); }
  skipButton.addEventListener('click',skip);
  window.addEventListener('keydown',(event)=>{if(event.key==='Escape'&&!finished)skip();});
  document.body.classList.add('og3d-locked');
  try { sessionStorage.setItem(STORY_KEY, '1'); } catch (_) { /* Session storage is optional. */ }

  // Respect reduced-motion preferences while still showing the product story clearly.
  if(reducedMotion) {
    setChapter(chapters.length-1);
    camera.position.set(0,28,32); camera.lookAt(0,0,0);
    header.classList.add('is-ready','is-finale');
    endcard.classList.add('is-visible');
    progressEl.style.width='100%';
    renderer.render(scene,camera);
    window.setTimeout(finish,2100);
  } else {
    raf=requestAnimationFrame(animate);
  }

  window.addEventListener('pagehide',()=>{
    if (raf) cancelAnimationFrame(raf);
    if (resizeObserver) resizeObserver.disconnect();
    else window.removeEventListener('resize', resize);
    if (!finished) finished = true;
    document.body.classList.remove('og3d-locked');
    releaseResources();
  },{once:true});
  }
})();
