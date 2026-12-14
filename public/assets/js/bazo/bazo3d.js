// ─── Bracelet Bazo : aperçu 3D (Three.js r128) ──────────────────────────────
// Repris du visuel 3D de l'outil Custom Cover CD/DVD : anneau de 12 tuiles en
// bois peint (noir ou blanc), reliées par 2 perles ovales et 2 brins
// d'élastique ; une image collée sur la face extérieure de chaque tuile.
// Unités = mm. Les textures sont mises à jour en direct pendant l'édition.

const CFG = {
  tileMargin: 0.6,     // bois visible autour de l'image collée (mm)
  tileDepth: 4.5,      // épaisseur de la tuile
  beadGap: 3.2,        // espace entre 2 tuiles (occupé par les perles)
  beadY: 3.6,          // hauteur des 2 perles / brins d'élastique (± depuis le centre)
  colors: {
    black: { wood: 0x1b1b1d, bead: 0x232326, cord: 0x111111, grain: 26, empty: '#2a2a2f', emptyInk: 'rgba(255,255,255,.35)' },
    white: { wood: 0xf2f0eb, bead: 0xf6f5f1, cord: 0xd8d8d8, grain: 18, empty: '#dedbd3', emptyInk: 'rgba(0,0,0,.35)' },
  },
  cam: [0, 0, 95],
  PX: 28,              // px / mm des textures d'image
};

const VIEWS = { front: 0.32, side: 0.04, top: 1.35 };

function makeGrainTexture(baseHex, amp) {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S);
  const r0 = (baseHex >> 16) & 255, g0 = (baseHex >> 8) & 255, b0 = baseHex & 255;
  for (let i = 0; i < S * S; i++) {
    const n = (Math.random() - 0.5) * amp;
    img.data[i * 4] = Math.max(0, Math.min(255, r0 + n));
    img.data[i * 4 + 1] = Math.max(0, Math.min(255, g0 + n));
    img.data[i * 4 + 2] = Math.max(0, Math.min(255, b0 + n));
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.08, 0.08);
  return t;
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function createRenderer() {
  const attempts = [
    { antialias: true, alpha: true },
    { antialias: false, alpha: true, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
  ];
  let lastErr;
  for (const o of attempts) {
    try { return new THREE.WebGLRenderer(o); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

/**
 * @param container élément qui reçoit le canvas WebGL
 * @param S géométrie (tileW, tileH, tiles)
 * @param drawTileInto (ctx, index, w, h, emptyStyle) → dessine la tuile index dans le canvas texture
 */
export function createViewer(container, S, drawTileInto) {
  const N = S.tiles;
  const imgW = S.tileW, imgH = S.tileH;
  const W0 = container.clientWidth || 600, H0 = container.clientHeight || 420;

  const renderer = createRenderer();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W0, H0);
  renderer.setClearColor(0x000000, 0);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, W0 / H0, 1, 1000);
  camera.position.set(...CFG.cam);
  camera.lookAt(0, 0, 0);

  // ── Lumières ──
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 0.75);
  key.position.set(40, 80, 100); scene.add(key);
  const fill = new THREE.DirectionalLight(0xfff1c4, 0.35);
  fill.position.set(-80, 20, 60); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.3);
  rim.position.set(0, -40, -100); scene.add(rim);

  // ── Anneau : 12 tuiles en polygone régulier (côté = tuile + perles) ──
  const woodW = imgW + 2 * CFG.tileMargin, woodH = imgH + 2 * CFG.tileMargin;
  const D = CFG.tileDepth, bevel = 0.45;
  const step = Math.PI * 2 / N;
  const side = woodW + CFG.beadGap;
  const R = side / (2 * Math.tan(Math.PI / N));

  const ring = new THREE.Group();
  scene.add(ring);

  let colorKey = 'black';
  let col = CFG.colors[colorKey];
  const woodMat = new THREE.MeshPhongMaterial({ color: 0xffffff, map: makeGrainTexture(col.wood, col.grain), shininess: 30, specular: new THREE.Color(0.12, 0.12, 0.12) });
  const beadMat = new THREE.MeshPhongMaterial({ color: col.bead, shininess: 45, specular: new THREE.Color(0.2, 0.2, 0.2) });
  const cordMat = new THREE.MeshPhongMaterial({ color: col.cord, shininess: 20 });

  const tileGeo = new THREE.ExtrudeGeometry(roundedRectShape(woodW - 2 * bevel, woodH - 2 * bevel, 1.0), {
    depth: D - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6,
  });
  tileGeo.translate(0, 0, -(D - 2 * bevel) / 2);
  const imgGeo = new THREE.PlaneGeometry(imgW, imgH);
  const beadGeo = new THREE.SphereGeometry(1, 18, 14);
  const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1;

  const tw = Math.round(imgW * CFG.PX), th = Math.round(imgH * CFG.PX);
  const slots = []; // { canvas, ctx, tex, mesh }
  const emptyStyle = (index) => (g, x, y, w, h) => {
    g.fillStyle = col.empty; g.fillRect(x, y, w, h);
    g.fillStyle = col.emptyInk;
    g.font = `600 ${Math.round(h * 0.3)}px 'Space Grotesk', sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(index + 1), x + w / 2, y + h / 2);
  };

  for (let i = 0; i < N; i++) {
    const a = i * step;
    const grp = new THREE.Group();
    grp.position.set(R * Math.sin(a), 0, R * Math.cos(a));
    grp.rotation.y = a;
    ring.add(grp);
    grp.add(new THREE.Mesh(tileGeo, woodMat));

    // Image collée : tuile 1 face caméra, puis vers la droite
    const canvas = document.createElement('canvas');
    canvas.width = tw; canvas.height = th;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = maxAniso;
    const mesh = new THREE.Mesh(imgGeo, new THREE.MeshPhongMaterial({ map: tex, shininess: 40, specular: new THREE.Color(0.1, 0.1, 0.1) }));
    mesh.position.z = D / 2 + 0.03;
    mesh.userData.index = i;
    grp.add(mesh);
    slots.push({ canvas, ctx, tex, mesh });

    // 2 perles ovales entre cette tuile et la suivante
    const ab = a + step / 2;
    const rb = R / Math.cos(Math.PI / N) - 0.3;
    [-CFG.beadY, CFG.beadY].forEach((y) => {
      const b = new THREE.Mesh(beadGeo, beadMat);
      b.scale.set(1.55, 1.85, 1.7);
      b.position.set(rb * Math.sin(ab), y, rb * Math.cos(ab));
      b.rotation.y = ab;
      ring.add(b);
    });
  }
  // 2 brins d'élastique
  const torusGeo = new THREE.TorusGeometry(R, 0.35, 8, 96);
  [-CFG.beadY, CFG.beadY].forEach((y) => {
    const t = new THREE.Mesh(torusGeo, cordMat);
    t.rotation.x = Math.PI / 2;
    t.position.y = y;
    ring.add(t);
  });

  function updateTile(i) {
    const s = slots[i];
    s.ctx.clearRect(0, 0, tw, th);
    drawTileInto(s.ctx, i, tw, th, emptyStyle(i));
    s.tex.needsUpdate = true;
    wake();
  }
  function updateAll() { for (let i = 0; i < N; i++) updateTile(i); }

  function setColor(key) {
    if (!CFG.colors[key] || key === colorKey) return;
    colorKey = key; col = CFG.colors[key];
    woodMat.map.dispose();
    woodMat.map = makeGrainTexture(col.wood, col.grain);
    woodMat.shininess = key === 'white' ? 12 : 30;
    woodMat.needsUpdate = true;
    beadMat.color.setHex(col.bead);
    cordMat.color.setHex(col.cord);
    updateAll();
  }

  // ── Rotation souris / tactile ──
  const rot = { x: VIEWS.front, y: 0, dragging: false, lastX: 0, lastY: 0, moved: 0 };
  ring.rotation.x = rot.x;
  let autoRotate = true;
  let zoom = 1;
  const el = renderer.domElement;
  el.style.touchAction = 'pan-y';

  let clickCb = null;
  const raycaster = new THREE.Raycaster();
  const pickables = slots.map((s) => s.mesh);
  function pick(clientX, clientY) {
    if (!clickCb) return;
    const r = el.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(v, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    if (hit) clickCb(hit.object.userData.index);
  }

  const start = (x, y) => { rot.dragging = true; rot.lastX = x; rot.lastY = y; rot.moved = 0; wake(); };
  const move = (x, y) => {
    if (!rot.dragging) return;
    const dx = x - rot.lastX, dy = y - rot.lastY;
    rot.moved += Math.abs(dx) + Math.abs(dy);
    if (rot.moved > 4) autoRotate = false;
    rot.y += dx * 0.012;
    rot.x = Math.max(-1.5, Math.min(1.5, rot.x + dy * 0.012));
    rot.lastX = x; rot.lastY = y;
  };
  const end = (x, y) => {
    if (rot.dragging && rot.moved <= 4 && x != null) pick(x, y);
    rot.dragging = false;
  };
  const onDown = (e) => start(e.clientX, e.clientY);
  const onMove = (e) => move(e.clientX, e.clientY);
  const onUp = (e) => end(e.clientX, e.clientY);
  const onLeave = () => end();
  // Tactile : rotation horizontale seulement si le geste est horizontal (laisse défiler la page sinon)
  let touchAxis = null;
  const onTStart = (e) => { if (e.touches.length === 1) { touchAxis = null; start(e.touches[0].clientX, e.touches[0].clientY); } };
  const onTMove = (e) => {
    if (!rot.dragging || e.touches.length > 1) return;
    const t = e.touches[0];
    if (!touchAxis) touchAxis = Math.abs(t.clientX - rot.lastX) >= Math.abs(t.clientY - rot.lastY) ? 'x' : 'y';
    if (touchAxis === 'y') { rot.dragging = false; return; }
    e.preventDefault();
    move(t.clientX, rot.lastY);
  };
  const onTEnd = (e) => { const t = e.changedTouches[0]; end(t?.clientX, t?.clientY); };
  el.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  el.addEventListener('mouseleave', onLeave);
  el.addEventListener('touchstart', onTStart, { passive: true });
  el.addEventListener('touchmove', onTMove, { passive: false });
  el.addEventListener('touchend', onTEnd);
  const onWheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return; // laisse défiler la page ; pinch trackpad = ctrl+wheel
    e.preventDefault();
    setZoom(zoom * Math.exp(e.deltaY * 0.01));
  };
  el.addEventListener('wheel', onWheel, { passive: false });

  function setView(name) {
    if (!(name in VIEWS)) return;
    rot.x = VIEWS[name];
    if (name === 'front') { autoRotate = true; rot.y = Math.round(ring.rotation.y / (Math.PI * 2)) * Math.PI * 2; }
    else autoRotate = false;
    wake();
  }
  function setZoom(z) { zoom = Math.max(0.5, Math.min(1.8, z)); wake(); }

  /** Fait tourner l'anneau pour amener la tuile i face caméra. */
  function focusTile(i) {
    autoRotate = false;
    const target = -i * step;
    const turns = Math.round((ring.rotation.y - target) / (Math.PI * 2));
    rot.y = target + turns * Math.PI * 2;
    rot.x = VIEWS.front;
    wake();
  }

  // ── Boucle de rendu (en pause hors écran) ──
  let frameId = 0, visible = true, idleFrames = 0;
  function animate() {
    frameId = 0;
    if (!visible) return;
    if (autoRotate && !rot.dragging) rot.y -= 0.004;
    const prevX = ring.rotation.x, prevY = ring.rotation.y;
    ring.rotation.x += (rot.x - ring.rotation.x) * 0.12;
    ring.rotation.y += (rot.y - ring.rotation.y) * 0.12;
    const tz = CFG.cam[2] * zoom;
    const prevZ = camera.position.z;
    camera.position.z += (tz - camera.position.z) * 0.1;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const still = !autoRotate && !rot.dragging
      && Math.abs(ring.rotation.x - prevX) < 1e-5 && Math.abs(ring.rotation.y - prevY) < 1e-5
      && Math.abs(camera.position.z - prevZ) < 1e-4;
    idleFrames = still ? idleFrames + 1 : 0;
    if (idleFrames < 30) frameId = requestAnimationFrame(animate);
  }
  function wake() { idleFrames = 0; if (!frameId && visible) frameId = requestAnimationFrame(animate); }

  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
  io.observe(container);

  function onResize() {
    const W = container.clientWidth, H = container.clientHeight;
    if (!W || !H) return;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    renderer.setSize(W, H);
    wake();
  }
  const ro = new ResizeObserver(onResize);
  ro.observe(container);

  /** Capture JPEG de face (pour l'email / la confirmation). */
  function capture(width = 900, height = 600) {
    const prev = { x: ring.rotation.x, y: ring.rotation.y, z: camera.position.z, aspect: camera.aspect, size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio() };
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    ring.rotation.set(0.34, 0, 0); // tuile 1 de face
    camera.position.set(0, 0, CFG.cam[2] * 1.02);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    const g = out.getContext('2d');
    g.fillStyle = colorKey === 'white' ? '#16161a' : '#1c1c21';
    g.fillRect(0, 0, width, height);
    g.drawImage(renderer.domElement, 0, 0, width, height);
    // restauration
    renderer.setPixelRatio(prev.ratio);
    renderer.setSize(prev.size.x, prev.size.y);
    camera.aspect = prev.aspect;
    camera.updateProjectionMatrix();
    ring.rotation.x = prev.x; ring.rotation.y = prev.y;
    camera.position.set(0, 0, prev.z);
    wake();
    return out;
  }

  updateAll();
  wake();

  return {
    updateTile, updateAll, setColor, setView, setZoom, focusTile, capture,
    zoomIn: () => setZoom(zoom / 1.2),
    zoomOut: () => setZoom(zoom * 1.2),
    onTileClick(cb) { clickCb = cb; },
    get color() { return colorKey; },
  };
}
