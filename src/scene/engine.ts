import { ARRIVAL, CAR_SHOTS, HOTSPOTS, SCENES, SURFACES, src, type CarShot, type Pt, type Rect, type SceneId, type SurfaceId } from './scenes';
import { useScene, type ViewId } from './store';

/* =====================================================================
 * Moteur de mise en scène photo (façon AERIS / VANTA R).
 * Deux calques d'image superposés ; une « caméra » (point visé + zoom)
 * par calque. Toutes les animations tournent sur requestAnimationFrame
 * avec performance.now(), sans re-rendu React pendant le mouvement :
 * les transformations sont écrites directement dans le DOM.
 * ===================================================================== */

interface Cam { x: number; y: number; z: number }
interface Layer { el: HTMLDivElement; plate: HTMLDivElement; img: HTMLImageElement; fire: HTMLDivElement; scene: SceneId | null; cam: Cam }

const OVERSCAN = 1.03; // marge pour le léger mouvement de « tête » (parallaxe)
const ROOM_SCENE: Partial<Record<ViewId, SceneId>> = { office: 'office', kitchen: 'kitchen', living: 'living', bedroom: 'bedroom', car: 'car-side' };
export const HOTSPOT_OF_VIEW: Partial<Record<ViewId, string>> = { office: 'office', kitchen: 'kitchen', living: 'living', bedroom: 'bedroom', car: 'garage' };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const outCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const outExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
const smooth = (a: number, b: number, t: number) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

let root: HTMLDivElement | null = null;
let layers: [Layer, Layer] | null = null;
let front = 0; // index du calque visible
let occ: { el: HTMLDivElement; plate: HTMLDivElement } | null = null;
const surfaces = new Map<SurfaceId, HTMLElement>();
const pins = new Map<string, HTMLElement>();
let gen = 0; // annule une animation en cours quand une autre démarre
let reduced = false;
let compact = false;
const parallax = { x: 0, y: 0, cx: 0, cy: 0 };
let raf = 0;
let origin: { pt: Pt; screen: [number, number] } | null = null;

/* ------------------------------ géométrie ----------------------------- */
function base(aspect: number) {
  const vw = innerWidth, vh = innerHeight;
  const W = Math.max(vw, vh * aspect) * OVERSCAN;
  return { vw, vh, W, H: W / aspect };
}
/** Ancre verticale : sur téléphone, en pièce, le sujet monte au-dessus du panneau du bas. */
const anchorY = () => (compact && ['office', 'kitchen', 'living', 'bedroom'].includes(useScene.getState().view) ? 0.3 : compact && useScene.getState().view === 'car' ? 0.27 : 0.5);
function place(aspect: number, cam: Cam, par = true) {
  const { vw, vh, W, H } = base(aspect);
  const Wz = W * cam.z, Hz = H * cam.z;
  let tx = vw / 2 - cam.x * Wz, ty = vh * anchorY() - cam.y * Hz;
  if (par) { tx -= parallax.cx * vw * 0.012; ty -= parallax.cy * vh * 0.01; }
  // plus petite que l'écran (voiture sur téléphone) : centrée ; sinon jamais de bord vide
  tx = Wz < vw ? (vw - Wz) / 2 : clamp(tx, vw - Wz, 0);
  ty = Hz < vh ? clamp(ty, 0, vh - Hz) : clamp(ty, vh - Hz, 0);
  return { W, H, tx, ty, z: cam.z };
}
function fit(id: SceneId, r?: Rect, fill = 0.9): Cam {
  if (!r) return { x: 0.5, y: 0.5, z: 1 };
  const { vw, vh, W, H } = base(SCENES[id].aspect);
  const usableH = compact ? vh * 0.42 : vh * 0.8; // place laissée à la barre / au panneau mobile
  let z = Math.min((vw * fill) / ((r[2] - r[0]) * W), (usableH * fill) / ((r[3] - r[1]) * H));
  // la voiture peut être plus petite que l'écran (fond studio noir) ; les pièces jamais
  if (!id.startsWith('car')) z = Math.max(compact ? 1.3 : 1, z);
  return { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, z };
}
function camFor(id: SceneId): Cam {
  if (id === 'hall') return { x: compact ? 0.5 : 0.5, y: 0.5, z: 1 };
  return fit(id, SCENES[id].focus);
}
export function toScreen(pt: Pt): [number, number] | null {
  const L = layers?.[front];
  if (!L?.scene) return null;
  const p = place(SCENES[L.scene].aspect, L.cam);
  return [p.tx + pt[0] * p.W * p.z, p.ty + pt[1] * p.H * p.z];
}

/* ------------------------------ rendu ------------------------------ */
function write(L: Layer) {
  if (!L.scene) return;
  const p = place(SCENES[L.scene].aspect, L.cam);
  L.plate.style.width = `${p.W}px`; L.plate.style.height = `${p.H}px`;
  L.plate.style.transform = `translate3d(${p.tx.toFixed(2)}px,${p.ty.toFixed(2)}px,0) scale(${p.z.toFixed(5)})`;
  if (L === layers![front]) attach(p, L.scene);
}
/** Recale widgets, points cliquables et éléments « devant » sur la photo visible. */
function attach(p: ReturnType<typeof place>, scene: SceneId) {
  const sx = p.W * p.z, sy = p.H * p.z;
  for (const [id, el] of surfaces) {
    const s = SURFACES[id];
    if (s.scene !== scene) { el.style.visibility = 'hidden'; continue; }
    const r = s.rect, w = (r[2] - r[0]) * sx;
    el.style.visibility = 'visible';
    el.style.transform = `translate3d(${(p.tx + r[0] * sx).toFixed(2)}px,${(p.ty + r[1] * sy).toFixed(2)}px,0) scale(${(w / s.w).toFixed(5)})`;
  }
  for (const [id, el] of pins) {
    const h = HOTSPOTS.find((x) => x.id === id);
    if (!h || scene !== 'hall') { el.style.visibility = 'hidden'; continue; }
    el.style.visibility = 'visible';
    el.style.transform = `translate3d(${(p.tx + h.at[0] * sx).toFixed(1)}px,${(p.ty + h.at[1] * sy).toFixed(1)}px,0)`;
  }
  if (occ) {
    const oc = SCENES[scene].occluders;
    occ.el.style.display = oc ? 'block' : 'none';
    if (oc) {
      occ.plate.style.width = `${p.W}px`; occ.plate.style.height = `${p.H}px`;
      occ.plate.style.transform = `translate3d(${p.tx.toFixed(2)}px,${p.ty.toFixed(2)}px,0) scale(${p.z.toFixed(5)})`;
    }
  }
}
function setScene(L: Layer, id: SceneId) {
  if (L.scene === id) return;
  L.scene = id;
  L.img.src = src(id);
  const f = SCENES[id].fire;
  L.fire.style.display = f ? 'block' : 'none';
  if (f) Object.assign(L.fire.style, { left: `${f[0] * 100}%`, top: `${f[1] * 100}%`, width: `${(f[2] - f[0]) * 100}%`, height: `${(f[3] - f[1]) * 100}%` });
  if (occ) {
    occ.plate.innerHTML = '';
    for (const r of SCENES[id].occluders ?? []) {
      const i = document.createElement('img');
      i.src = src(id); i.alt = ''; i.draggable = false;
      i.style.clipPath = `inset(${r[1] * 100}% ${(1 - r[2]) * 100}% ${(1 - r[3]) * 100}% ${r[0] * 100}%)`;
      occ.plate.appendChild(i);
    }
  }
}
const loaded = new Map<string, Promise<void>>();
export function preload(id: SceneId) {
  const u = src(id);
  if (!loaded.has(u)) loaded.set(u, new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = i.onerror = () => { (i.decode?.() ?? Promise.resolve()).catch(() => {}).finally(() => res()); }; i.src = u; }));
  return loaded.get(u)!;
}

function tween(ms: number, fn: (t: number) => void): Promise<boolean> {
  const g = gen;
  if (reduced) ms = Math.min(ms, 180);
  return new Promise((res) => {
    const t0 = performance.now();
    const step = (now: number) => {
      if (g !== gen) return res(false);
      const t = Math.min(1, (now - t0) / ms);
      fn(t);
      if (t < 1) requestAnimationFrame(step); else res(true);
    };
    requestAnimationFrame(step);
  });
}
const back = () => layers![1 - front];
function swap() { front = 1 - front; const [a, b] = [layers![front], layers![1 - front]]; a.el.style.zIndex = '2'; b.el.style.zIndex = '1'; b.el.style.opacity = '0'; a.el.style.opacity = '1'; a.el.style.clipPath = 'none'; write(a); }
const tick = () => useScene.setState((s) => ({ camTick: s.camTick + 1 }));

/* --------------------------- transitions --------------------------- */
/** Coupe directe. */
function cut(id: SceneId, cam = camFor(id)) {
  const L = layers![front]; setScene(L, id); L.cam = cam; L.el.style.opacity = '1'; write(L);
}
/** Plongée AERIS : on fonce vers le point de passage, l'image suivante apparaît en s'ouvrant. */
async function dive(next: SceneId, ms = 1500) {
  const C = layers![front], N = back();
  const at = SCENES[C.scene!].dive ?? [0.5, 0.5];
  await preload(next);
  setScene(N, next);
  const c0 = { ...C.cam }, n1 = camFor(next);
  N.el.style.zIndex = '2'; C.el.style.zIndex = '1'; N.el.style.clipPath = 'none';
  const ok = await tween(ms, (t) => {
    const k = inOut(t);
    C.cam = { x: lerp(c0.x, at[0], k), y: lerp(c0.y, at[1], k), z: c0.z * Math.pow(2.6, k) };
    const kn = smooth(0.3, 1, t);
    N.cam = { ...n1, z: n1.z * lerp(1.9, 1, outCubic(kn)) };
    N.el.style.opacity = String(smooth(0.32, 0.8, t));
    write(C); write(N);
  });
  if (ok) swap();
  return ok;
}
/** Révélation VANTA R : zoom vers le point cliqué, puis un cercle s'ouvre sur la nouvelle image qui se pose (3× → 1×). */
async function circle(next: SceneId, cam: Cam, from: { pt?: Pt; screen?: [number, number] } = {}) {
  const C = layers![front], N = back();
  const { vw, vh } = base(1);
  const load = preload(next);
  if (from.pt && C.scene) {
    const c0 = { ...C.cam };
    await tween(520, (t) => { const k = inOut(t); C.cam = { x: lerp(c0.x, from.pt![0], k), y: lerp(c0.y, from.pt![1], k), z: c0.z * lerp(1, 1.9, k) }; write(C); });
  }
  await load;
  setScene(N, next);
  const o = (from.pt && C.scene ? toScreen(from.pt) : null) ?? from.screen ?? [vw / 2, vh / 2];
  const R = Math.hypot(Math.max(o[0], vw - o[0]), Math.max(o[1], vh - o[1])) + 4;
  N.el.style.zIndex = '2'; C.el.style.zIndex = '1'; N.el.style.opacity = '1';
  const ok = await tween(1050, (t) => {
    // rayon interpolé en échelle logarithmique : démarrage net, fin douce
    const r = Math.exp(lerp(Math.log(2), Math.log(R), outExpo(t)));
    N.el.style.clipPath = `circle(${r.toFixed(1)}px at ${o[0].toFixed(0)}px ${o[1].toFixed(0)}px)`;
    N.cam = { ...cam, z: cam.z * lerp(2.4, 1, outCubic(t)) };
    write(N);
  });
  if (ok) swap();
  return ok;
}
/** Déplacement de caméra sur la même photo (ex. zoom sur la roue avant). */
async function pan(cam: Cam, ms = 1100) {
  const C = layers![front]; const c0 = { ...C.cam };
  return tween(ms, (t) => { const k = inOut(t); C.cam = { x: lerp(c0.x, cam.x, k), y: lerp(c0.y, cam.y, k), z: lerp(c0.z, cam.z, k) }; write(C); });
}

/* ----------------------------- API ------------------------------ */
export const stage = {
  mount(el: HTMLDivElement, occEl: HTMLDivElement) {
    root = el;
    const mk = (): Layer => {
      const d = document.createElement('div'); d.className = 'stage__layer';
      const plate = document.createElement('div'); plate.className = 'stage__plate';
      const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.decoding = 'async';
      const fire = document.createElement('div'); fire.className = 'stage__fire'; fire.innerHTML = '<i></i><i></i><i></i>';
      plate.append(img, fire); d.append(plate); el.append(d);
      return { el: d, plate, img, fire, scene: null, cam: { x: 0.5, y: 0.5, z: 1 } };
    };
    layers = [mk(), mk()];
    layers[0].el.style.zIndex = '2'; layers[1].el.style.opacity = '0';
    const op = document.createElement('div'); op.className = 'stage__plate'; occEl.append(op);
    occ = { el: occEl, plate: op };
    const onResize = () => { compact = innerWidth < 760 || innerWidth / innerHeight < 0.8; const L = layers![front]; if (L.scene) { if (!useScene.getState().busy) L.cam = stage.restCam(); write(L); tick(); } };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') { parallax.x = (e.clientX / innerWidth) * 2 - 1; parallax.y = (e.clientY / innerHeight) * 2 - 1; } };
    addEventListener('resize', onResize); addEventListener('pointermove', onMove, { passive: true });
    onResize();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (reduced || document.hidden || useScene.getState().view === 'away') return;
      const dx = parallax.x - parallax.cx, dy = parallax.y - parallax.cy;
      if (Math.abs(dx) + Math.abs(dy) < 0.0005) return;
      parallax.cx += dx * 0.06; parallax.cy += dy * 0.06;
      if (!useScene.getState().busy) write(layers![front]);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', onResize); removeEventListener('pointermove', onMove); el.innerHTML = ''; occEl.innerHTML = ''; layers = null; root = null; occ = null; };
  },
  setReduced(v: boolean) { reduced = v; },
  surface: (id: SurfaceId) => (el: HTMLElement | null) => { if (el) { surfaces.set(id, el); const L = layers?.[front]; if (L?.scene) write(L); } else surfaces.delete(id); },
  pin: (id: string) => (el: HTMLElement | null) => { if (el) { pins.set(id, el); const L = layers?.[front]; if (L?.scene) write(L); } else pins.delete(id); },
  /** Mémorise le point d'où part la prochaine transition (point cliqué dans le hall). */
  from(pt: Pt) { const s = toScreen(pt); origin = s ? { pt, screen: s } : null; },
  /** Cadrage « au repos » de la vue courante. */
  restCam(): Cam {
    const s = useScene.getState();
    const L = layers?.[front];
    if (s.view === 'car') { const sh = CAR_SHOTS[s.carShot]; return fit(sh.scene, 'focus' in sh ? sh.focus : SCENES[sh.scene].focus); }
    return L?.scene ? camFor(L.scene) : { x: 0.5, y: 0.5, z: 1 };
  },
  /** Glisser au doigt dans le hall (téléphone) pour regarder à gauche / à droite. */
  drag(dxPx: number) {
    const L = layers?.[front]; if (!L?.scene || useScene.getState().busy) return;
    const { W } = base(SCENES[L.scene].aspect);
    L.cam = { ...L.cam, x: clamp(L.cam.x - dxPx / (W * L.cam.z), 0, 1) };
    // borne : on ne dépasse pas les bords de la photo
    const p = place(SCENES[L.scene].aspect, L.cam, false);
    L.cam.x = (innerWidth / 2 - p.tx) / (p.W * p.z);
    write(L);
  },
  async go(view: ViewId) {
    if (!layers) return;
    const g = ++gen;
    const st = useScene.getState();
    const L = layers[front];
    if (view === 'away') { st.set({ busy: false }); return; }
    st.set({ busy: true, arrived: null });
    const done = (v: ViewId) => { if (g === gen) { useScene.setState({ busy: false, arrived: v }); tick(); } };
    const o = origin; origin = null;

    if (view === 'intro') {
      ARRIVAL.forEach(preload);
      await preload('aerial');
      cut('aerial'); tick();
      for (let i = 1; i < ARRIVAL.length; i++) { if (!(await dive(ARRIVAL[i], i === ARRIVAL.length - 1 ? 1700 : 1500))) return; }
      try { sessionStorage.setItem('hp.intro', '1'); } catch { /* */ }
      useScene.setState({ introPlayed: true, view: 'hub' });
      done('hub');
      ['office', 'kitchen', 'living', 'bedroom', 'car-side'].forEach((s) => preload(s as SceneId));
      return;
    }
    if (view === 'hub') {
      if (L.scene === 'hall') { if (await pan(camFor('hall'), 600)) done('hub'); return; }
      if (!L.scene) { await preload('hall'); cut('hall'); done('hub'); }
      else if (await circle('hall', camFor('hall'))) done('hub');
      ['office', 'kitchen', 'living', 'bedroom', 'car-side'].forEach((s) => preload(s as SceneId));
      return;
    }
    // pièce ou voiture
    const scene = view === 'car' ? CAR_SHOTS[st.carShot].scene : ROOM_SCENE[view]!;
    const cam = (() => { if (view !== 'car') return camFor(scene); const sh = CAR_SHOTS[st.carShot]; return fit(sh.scene, 'focus' in sh ? sh.focus : SCENES[sh.scene].focus); })();
    if (!L.scene) { await preload(scene); cut(scene, { ...cam, z: cam.z * 1.15 }); if (await pan(cam, 900)) done(view); return; }
    const hp = HOTSPOTS.find((h) => h.id === HOTSPOT_OF_VIEW[view]);
    const from = L.scene === 'hall' ? (o ?? (hp ? { pt: hp.at, screen: toScreen(hp.at) ?? undefined } : {})) : {};
    if (await circle(scene, cam, from as { pt?: Pt; screen?: [number, number] })) done(view);
  },
  /** Aperçu d'un lieu avant d'ouvrir sa page (piscine → Vacances, jardin → Activités). */
  async peek(scene: SceneId, pt: Pt) {
    if (!layers) return false;
    ++gen;
    useScene.setState({ busy: true, arrived: null });
    const ok = await circle(scene, camFor(scene), { pt, screen: toScreen(pt) ?? undefined });
    useScene.setState({ busy: false });
    return ok;
  },
  /** Plans de la voiture (VANTA R) : profil, roue avant, face avant. */
  async car(shot: CarShot) {
    if (!layers) return;
    useScene.setState({ carShot: shot });
    if (useScene.getState().view !== 'car') return;
    const g = ++gen; useScene.setState({ busy: true });
    const L = layers[front], sh = CAR_SHOTS[shot];
    const cam = fit(sh.scene, 'focus' in sh ? sh.focus : SCENES[sh.scene].focus);
    const { vw, vh } = base(1);
    const ok = L.scene === sh.scene ? await pan(cam) : await circle(sh.scene, cam, { screen: toScreen([0.5, 0.56]) ?? [vw / 2, vh / 2] });
    if (ok && g === gen) { useScene.setState({ busy: false }); tick(); }
  },
  get root() { return root; },
};
