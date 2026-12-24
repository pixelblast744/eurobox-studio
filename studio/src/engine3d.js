// Eurobox Studio 7.3 – Three.js-3D-Engine
// Quelle für vendor/engine3d.js (gebündelt mit esbuild, siehe build.mjs).
// Koordinaten der App: x = Breite, y = Höhe, z = Tiefe (0 = Front), alles in mm.
// Three.js: 1 Einheit = 1 m, Front zeigt nach +z.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

const MM = 0.001;
const VIEWS = {
  iso: { dir: [1, 0.82, 1], ortho: true },
  persp: { dir: [1.1, 0.55, 1.35], ortho: false },
  front: { dir: [0, 0, 1], ortho: true },
  side: { dir: [1, 0, 0], ortho: true },
  top: { dir: [0, 1, 0.0001], ortho: true },
};

function grainTexture(base, line) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 64, 512);
  g.strokeStyle = line;
  for (let i = 0; i < 26; i++) {
    let x = Math.random() * 64;
    g.globalAlpha = 0.08 + Math.random() * 0.14;
    g.lineWidth = 0.6 + Math.random() * 1.6;
    g.beginPath();
    g.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) g.lineTo(x + Math.sin(y / 70 + i) * 2.5, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function labelTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#f7f8f5';
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#1f272b';
  g.font = '700 38px Archivo, Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillText(text, 14, 36);
  if (sub) {
    g.font = '500 24px Archivo, Arial, sans-serif';
    g.fillStyle = '#4f5a5e';
    g.fillText(sub, 14, 74);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createEngine(container, opts = {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (err) {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.domElement.className = 'gl';
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = 'gl-labels';
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f88, 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.5);
  scene.add(fill);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.18 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const persp = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  let camera = ortho;
  let controls;
  function makeControls() {
    const target = controls ? controls.target.clone() : new THREE.Vector3();
    const auto = controls ? controls.autoRotate : false;
    controls?.dispose();
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = !reduced;
    controls.dampingFactor = 0.09;
    controls.autoRotate = auto;
    controls.autoRotateSpeed = 0.7;
    controls.minZoom = 0.3;
    controls.maxZoom = 6;
    controls.maxPolarAngle = Math.PI * 0.499;
    controls.addEventListener('start', () => {
      if (controls.autoRotate) {
        controls.autoRotate = false;
        opts.onAutoRotate?.(false);
      }
      if (view !== 'iso' && view !== 'persp') setViewName(camera === ortho ? 'iso' : 'persp');
    });
  }
  makeControls();

  const woodTex = grainTexture('#d9b27c', '#8b5e2b');
  const mats = {
    wood: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.82 }),
    panel: new THREE.MeshStandardMaterial({ color: 0xe6d4b2, roughness: 0.9, transparent: true, opacity: 0.94 }),
    box: new THREE.MeshStandardMaterial({ color: 0x8c979b, roughness: 0.55, metalness: 0.02 }),
    edge: new THREE.LineBasicMaterial({ color: 0x1f272b, transparent: true, opacity: 0.32 }),
    dim: new THREE.LineBasicMaterial({ color: 0x1f272b }),
  };
  const hoverColor = new THREE.Color(0xf5b400);

  let model = new THREE.Group();
  let dimGroup = new THREE.Group();
  scene.add(model, dimGroup);
  const boxes = new Map(); // key -> { group, target, mat, depth }
  let size = { W: 1, H: 1, T: 1, outer: 1, left: 0 };
  let radius = 1;
  let view = 'iso';
  let showBoxes = true;
  let showDims = true;
  let fitted = false;

  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !Object.values(mats).includes(o.material)) {
        o.material.map?.dispose();
        o.material.dispose();
      }
      if (o.isCSS2DObject) o.element.remove();
    });
  }

  function toWorld(p) {
    return new THREE.Vector3(
      (p.x + p.w / 2 - size.W / 2) * MM,
      (p.y + p.h / 2) * MM,
      (size.T / 2 - (p.z + p.d / 2)) * MM,
    );
  }

  function cuboid(p, mat, group) {
    const geo = new THREE.BoxGeometry(p.w * MM, p.h * MM, p.d * MM);
    if (mat === mats.wood) {
      // Maserung entlang der längsten Kante
      const L = Math.max(p.w, p.h, p.d);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (L / 500));
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(toWorld(p));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mats.edge);
    mesh.add(edges);
    group.add(mesh);
    return mesh;
  }

  function dimension(a, b, text, offset) {
    const pa = new THREE.Vector3(...a).multiplyScalar(MM),
      pb = new THREE.Vector3(...b).multiplyScalar(MM),
      off = new THREE.Vector3(...offset).multiplyScalar(MM);
    const A = pa.clone().add(off),
      B = pb.clone().add(off);
    const tick = off.clone().normalize().multiplyScalar(0.03);
    const pts = [pa, A.clone().add(tick), pb, B.clone().add(tick), A, B];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    dimGroup.add(new THREE.LineSegments(geo, mats.dim));
    const el = document.createElement('span');
    el.className = 'dim-label';
    el.textContent = text;
    const label = new CSS2DObject(el);
    label.position.copy(A.clone().add(B).multiplyScalar(0.5));
    dimGroup.add(label);
  }

  function setModel(parts, meta) {
    disposeGroup(model);
    disposeGroup(dimGroup);
    scene.remove(model, dimGroup);
    model = new THREE.Group();
    dimGroup = new THREE.Group();
    scene.add(model, dimGroup);
    const prevTargets = new Map([...boxes].map(([k, b]) => [k, b.group.position.z]));
    boxes.clear();
    size = meta;

    for (const p of parts) {
      if (p.type === 'box') continue;
      cuboid(p, mats[p.type] || mats.wood, model);
    }
    // Boxen gruppieren, damit sie als Ganzes ausgezogen werden können
    const byKey = new Map();
    for (const p of parts) if (p.type === 'box') (byKey.get(p.key) || byKey.set(p.key, []).get(p.key)).push(p);
    for (const [key, ps] of byKey) {
      const group = new THREE.Group();
      group.userData.key = key;
      const mat = mats.box.clone();
      for (const p of ps) cuboid(p, mat, group).userData.key = key;
      const info = meta.boxInfo?.(key);
      const front = ps.find((p) => p.part === 'front');
      if (info && front) {
        const w = Math.min(front.w * 0.55, 150),
          h = Math.min(w * 0.375, front.h * 0.55);
        const card = new THREE.Mesh(
          new THREE.PlaneGeometry(w * MM, h * MM),
          new THREE.MeshStandardMaterial({ map: labelTexture(info.art, info.price), roughness: 0.7 }),
        );
        const c = toWorld(front);
        card.position.set(c.x, c.y + front.h * 0.12 * MM, c.z + (front.d / 2 + 0.6) * MM);
        card.userData.key = key;
        group.add(card);
      }
      const depth = ps[0].boxDepth || 400;
      group.position.z = prevTargets.get(key) ?? 0;
      group.visible = showBoxes;
      model.add(group);
      boxes.set(key, { group, target: group.position.z, mat, depth });
    }

    const W = meta.W,
      T = meta.T,
      H = meta.H;
    const x0 = -W / 2 - meta.left,
      x1 = W / 2 + meta.right;
    const zf = T / 2;
    dimension([x0, 0, zf], [x1, 0, zf], meta.outer + ' mm', [0, -90, 90]);
    dimension([x0, 0, zf], [x0, H, zf], H + ' mm', [-120, 0, 60]);
    dimension([x1, 0, zf], [x1, 0, -T / 2], T + ' mm', [120, 0, 0]);
    dimGroup.visible = showDims;

    radius = Math.hypot(meta.outer, H, T) * MM * 0.5;
    ground.scale.set(radius * 8, radius * 8, 1);
    sun.position.set(radius * 1.6, radius * 3.2, radius * 2.4);
    sun.target.position.set(0, 0, 0);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -radius * 1.6;
    sc.right = sc.top = radius * 1.6;
    sc.near = 0.1;
    sc.far = radius * 10;
    sc.updateProjectionMatrix();
    fill.position.set(-radius * 2, radius, -radius);
    if (!fitted) {
      fit();
      fitted = true;
    } else updateFrustum();
    setPulled(opts.pulled?.() || new Set(), true);
  }

  function updateFrustum() {
    const w = container.clientWidth || 1,
      h = container.clientHeight || 1,
      aspect = w / h,
      half = radius * 1.3;
    ortho.left = -half * aspect;
    ortho.right = half * aspect;
    ortho.top = half;
    ortho.bottom = -half;
    ortho.near = 0.01;
    ortho.far = radius * 40;
    ortho.updateProjectionMatrix();
    persp.aspect = aspect;
    persp.far = radius * 40;
    persp.updateProjectionMatrix();
  }

  function fit(name = view) {
    const v = VIEWS[name];
    const next = v.ortho ? ortho : persp;
    if (next !== camera) {
      camera = next;
      makeControls();
    }
    // Modell leicht unter die Mitte setzen, damit die Massangabe oben frei bleibt
    const target = new THREE.Vector3(0, (size.H * MM) / 2 + radius * 0.14, 0);
    controls.target.copy(target);
    const dir = new THREE.Vector3(...v.dir).normalize();
    const dist = v.ortho ? radius * 6 : radius / Math.sin(THREE.MathUtils.degToRad(persp.fov / 2)) * 1.12;
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.up.set(0, 1, 0);
    ortho.zoom = 1;
    updateFrustum();
    camera.lookAt(target);
    controls.update();
  }

  function setViewName(name) {
    view = name;
    opts.onView?.(name);
  }

  function setView(name) {
    setViewName(name);
    fit(name);
  }

  function setPulled(keys, instant = false) {
    for (const [key, b] of boxes) {
      b.target = keys.has(key) ? b.depth * 0.42 * MM : 0;
      if (instant || reduced) b.group.position.z = b.target;
    }
  }

  // Hover und Klick auf Boxen
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered = null,
    down = null;
  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (!showBoxes) return null;
    const hit = ray.intersectObjects(model.children, true).find((h) => h.object.isMesh);
    return hit?.object.userData.key ?? null;
  }
  function setHover(key, e) {
    if (hovered && boxes.get(hovered)) boxes.get(hovered).mat.emissive.set(0x000000);
    hovered = key;
    if (key && boxes.get(key)) boxes.get(key).mat.emissive.copy(hoverColor).multiplyScalar(0.22);
    renderer.domElement.style.cursor = key ? 'pointer' : 'grab';
    opts.onHover?.(key, e);
  }
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (e.buttons) return;
    const k = pick(e);
    if (k !== hovered) setHover(k, e);
    else if (k) opts.onHover?.(k, e);
  });
  renderer.domElement.addEventListener('pointerleave', () => setHover(null));
  renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const k = pick(e);
    if (k) opts.onPick?.(k);
  });

  const ro = new ResizeObserver(() => {
    const w = container.clientWidth,
      h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    labels.setSize(w, h);
    updateFrustum();
  });
  ro.observe(container);

  let frames = 0;
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    for (const b of boxes.values()) {
      const d = b.target - b.group.position.z;
      b.group.position.z = Math.abs(d) < 1e-4 ? b.target : b.group.position.z + d * Math.min(1, dt * 9);
    }
    controls.update(dt);
    renderer.render(scene, camera);
    labels.render(scene, camera);
    frames++;
  });

  return {
    setModel,
    setView,
    setPulled,
    reset: () => setView('iso'),
    zoom(f) {
      if (camera === ortho) {
        ortho.zoom = THREE.MathUtils.clamp(ortho.zoom * f, 0.3, 6);
        ortho.updateProjectionMatrix();
      } else {
        const off = camera.position.clone().sub(controls.target).divideScalar(f);
        camera.position.copy(controls.target).add(off);
      }
      controls.update();
    },
    setAutoRotate(on) {
      if (on && view !== 'iso' && view !== 'persp') setView('iso');
      controls.autoRotate = on && !reduced;
      return controls.autoRotate;
    },
    get autoRotate() {
      return controls.autoRotate;
    },
    setShowBoxes(on) {
      showBoxes = on;
      for (const b of boxes.values()) b.group.visible = on;
      if (!on) setHover(null);
    },
    setShowDims(on) {
      showDims = on;
      dimGroup.visible = on;
    },
    setInk(color) {
      mats.dim.color.set(color);
    },
    snapshot: () => renderer.domElement.toDataURL('image/png'),
    // Bildschirmposition einer Box (Mitte der Frontwand), z. B. für Tests
    screenPoint(key) {
      const b = boxes.get(key);
      if (!b) return null;
      const box = new THREE.Box3().setFromObject(b.group);
      const p = box.getCenter(new THREE.Vector3());
      p.z = box.max.z;
      p.project(camera);
      const r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
    },
    stats: () => ({
      frames,
      meshes: (() => {
        let n = 0;
        model.traverse((o) => o.isMesh && n++);
        return n;
      })(),
      boxes: boxes.size,
      camera: camera.isOrthographicCamera ? 'ortho' : 'persp',
      view,
      pulled: [...boxes].filter(([, b]) => b.target > 0).map(([k]) => k),
      revision: THREE.REVISION,
    }),
  };
}

window.Engine3D = { create: createEngine, REVISION: THREE.REVISION };
