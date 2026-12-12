import { CAR_SHOTS, CAR_SPRITE, HOTSPOTS, SCENES, SURFACES, nightSrc, src, type CarShot, type Pt, type Rect, type SceneId, type SurfaceId } from './scenes';
import { useScene, type ViewId } from './store';

/* =====================================================================
 * Moteur de mise en scène photo (façon AERIS / VANTA R).
 * Deux calques d'image superposés ; une « caméra » (point visé + zoom)
 * par calque. Toutes les animations tournent sur requestAnimationFrame
 * avec performance.now(), sans re-rendu React pendant le mouvement :
 * les transformations sont écrites directement dans le DOM.
 * ===================================================================== */

interface Cam { x: number; y: number; z: number }
interface Layer { el: HTMLDivElement; plate: HTMLDivElement; img: HTMLImageElement; nightImg: HTMLImageElement; car: HTMLDivElement; carImg: HTMLImageElement; sprite: HTMLDivElement; spDay: HTMLImageElement; spNight: HTMLImageElement; sprite2: HTMLDivElement; sp2Day: HTMLImageElement; sp2Night: HTMLImageElement; scene: SceneId | null; cam: Cam }

const OVERSCAN = 1.03; // marge pour le léger mouvement de « tête » (parallaxe)
const ROOM_SCENE: Partial<Record<ViewId, SceneId>> = { hub: 'global', hall: 'hall', office: 'office', kitchen: 'kitchen', living: 'living', bedroom: 'bedroom', library: 'library', shed: 'shed', pool: 'pool', garden: 'garden', car: 'studio' };
/** Pièces dont les widgets sont posés sur le décor : sur téléphone le sujet remonte au-dessus du panneau. */
const SURFACE_VIEWS: ViewId[] = ['office', 'kitchen', 'living', 'bedroom', 'library', 'shed'];
const sceneOf = (v: ViewId): SceneId => (v === 'panel' ? useScene.getState().panelScene : ROOM_SCENE[v] ?? 'global');

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const outCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const outExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

let root: HTMLDivElement | null = null;
let layers: [Layer, Layer] | null = null;
let front = 0; // index du calque visible
const surfaces = new Map<SurfaceId, HTMLElement>();
const pins = new Map<string, HTMLElement>();
let gen = 0; // annule une animation en cours quand une autre démarre
let reduced = false;
let compact = false;
const parallax = { x: 0, y: 0, cx: 0, cy: 0 };
let raf = 0;
let origin: { pt: Pt; screen: [number, number] } | null = null;
let night = false;
/** Cadrage des pièces : vue d'ensemble à l'arrivée, puis zoom sur le décor (cuisine) ou pièce décalée à côté du panneau. */
let roomMode: 'overview' | 'focus' | 'dock' = 'overview';
let dockPx = 0;
let carKey = '';
let carKey2 = '';

/* ------------------------------ géométrie ----------------------------- */
function base(aspect: number) {
  const vw = innerWidth, vh = innerHeight;
  const W = Math.max(vw, vh * aspect) * OVERSCAN;
  return { vw, vh, W, H: W / aspect };
}
/** Téléphone : toute la maison tient en largeur (on rogne 4 % de chaque côté), juste sous la barre du haut. */
const HUB_FIT = 0.92;
// hauteur de la zone de l'heure / batterie (appli installée sur iPhone)
let safeTop = -1;
const readSafeTop = () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden;pointer-events:none'; document.body.appendChild(d); const h = d.getBoundingClientRect().height; d.remove(); return h; };
const hubTop = () => { if (safeTop < 0 && typeof document !== 'undefined' && document.body) safeTop = readSafeTop(); return 64 + Math.max(0, safeTop); };
/** Ancre verticale : sur téléphone, en pièce, le sujet monte au-dessus du panneau du bas. */
const anchorY = () => { const v = useScene.getState().view; if (compact && v === 'hub') { const { vw, vh, W, H } = base(SCENES.global.aspect); const h = H * (vw / (W * HUB_FIT)); return (hubTop() + h / 2) / vh; } if (compact && roomMode === 'dock' && v !== 'car') return 0.155; return compact && v === 'car' ? 0.3 : compact && roomMode === 'focus' && SURFACE_VIEWS.includes(v) ? 0.3 : 0.5; };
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
function fit(id: SceneId, r?: Rect, fill = SCENES[id].fill ?? 0.9): Cam {
  if (!r) return { x: 0.5, y: 0.5, z: 1 };
  const { vw, vh, W, H } = base(SCENES[id].aspect);
  const usableH = compact ? vh * 0.42 : vh * 0.8; // place laissée à la barre / au panneau mobile
  let z = Math.min((vw * fill) / ((r[2] - r[0]) * W), (usableH * fill) / ((r[3] - r[1]) * H));
  // la voiture peut être plus petite que l'écran (fond studio noir) ; les pièces jamais
  if (id !== 'studio') z = Math.max(compact ? 1.3 : 1, z);
  return { x: (r[0] + r[2]) / 2, y: (r[1] + r[3]) / 2, z };
}
function camFor(id: SceneId, view: ViewId = useScene.getState().view): Cam {
  if (view === 'panel') return { x: 0.5, y: 0.5, z: 1 };
  if (id === 'global') {
    // téléphone en portrait : toute la maison d'un coup (plus besoin de glisser), fond flouté autour
    // téléphone en portrait : la maison en grand en haut de l'écran (la moitié haute), cadrée sur la maison et la piscine
    if (compact && innerWidth / innerHeight < 0.8) { const { vw, W } = base(SCENES.global.aspect); return { x: 0.5, y: 0.5, z: vw / (W * HUB_FIT) }; }
    return { x: 0.5, y: 0.5, z: 1 };
  }
  if (id === 'studio') { const sh = CAR_SHOTS[useScene.getState().carShot]; return fit('studio', sh.focus, compact ? 0.98 : 0.9); }
  const f = SCENES[id].focus;
  if (roomMode === 'focus') return fit(id, f);
  const fx = f ? (f[0] + f[2]) / 2 : 0.5, fy = f ? (f[1] + f[3]) / 2 : 0.5;
  if (roomMode === 'dock') {
    if (compact) { const { vw, W } = base(SCENES[id].aspect); return { x: 0.5, y: 0.5, z: vw / W }; } // téléphone : la pièce entière en bandeau au-dessus du panneau
    // la pièce reste visible à gauche du panneau : son centre d'intérêt au milieu de l'espace libre
    const { vw, W } = base(SCENES[id].aspect); const z = 1.12;
    return { x: fx + (vw / 2 - (vw - dockPx) / 2) / (W * z), y: fy, z };
  }
  return { x: 0.5, y: 0.5, z: 1 };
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
    if (!h || scene !== 'global') { el.style.visibility = 'hidden'; continue; }
    el.style.visibility = 'visible';
    // le point reste toujours dans l'écran, et son étiquette part du côté où il y a la place
    const M = 18;
    const x = clamp(p.tx + h.at[0] * sx, M, innerWidth - M), y = clamp(p.ty + h.at[1] * sy, M + 60, innerHeight - M);
    const lw = (el.querySelector('.pin__label') as HTMLElement | null)?.offsetWidth ?? 0;
    const left = lw ? x + lw + 24 > innerWidth - 6 && x - lw - 24 >= 6 : h.at[0] > 0.78;
    el.dataset.side = left ? 'left' : 'right';
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
  }
}
function setScene(L: Layer, id: SceneId) {
  if (L.scene === id) return;
  L.scene = id;
  L.img.classList.remove('is-loaded');
  L.img.src = src(id);
  if (L.img.complete && L.img.naturalWidth) L.img.classList.add('is-loaded');
  setNightImg(L);
  applyCar(L);
}
function placeSprite(el: HTMLDivElement, day: HTMLImageElement, nightEl: HTMLImageElement, c: { cx: number; bottom: number; w: number }, key: string, asp: number) {
  Object.assign(el.style, {
    left: `${(c.cx - c.w / 2 - CAR_SPRITE.left * c.w) * 100}%`,
    width: `${CAR_SPRITE.width * c.w * 100}%`,
    bottom: `${(1 - c.bottom - CAR_SPRITE.bottom * c.w * asp) * 100}%`,
  });
  const d = `/cars/scene/${key}-day.webp`;
  if (day.getAttribute('src') !== d) day.src = d;
  const n = night ? `/cars/scene/${key}-night.webp` : '';
  if (n && nightEl.getAttribute('src') !== n) nightEl.src = n;
  nightEl.style.display = n ? 'block' : 'none';
}
/** Voiture du foyer : version préparée pour la photo (vue globale) ou détourage brut (studio). */
function applyCar(L: Layer) {
  const c = L.scene ? SCENES[L.scene].car : undefined;
  const sceneMode = !!c?.scene;
  L.car.style.display = c && carKey && !sceneMode ? 'block' : 'none';
  L.sprite.style.display = c && carKey && sceneMode ? 'block' : 'none';
  if (!sceneMode) L.sprite2.style.display = 'none';
  if (!c || !carKey) return;
  if (sceneMode) {
    const asp = SCENES[L.scene!].aspect;
    placeSprite(L.sprite, L.spDay, L.spNight, c, carKey, asp);
    const c2 = SCENES[L.scene!].car2;
    L.sprite2.style.display = c2 && carKey2 ? 'block' : 'none';
    if (c2 && carKey2) placeSprite(L.sprite2, L.sp2Day, L.sp2Night, c2, carKey2, asp);
  } else {
    L.car.dataset.scene = L.scene!;
    Object.assign(L.car.style, { left: `${(c.cx - c.w / 2) * 100}%`, width: `${c.w * 100}%`, bottom: `${(1 - c.bottom) * 100}%` });
    const u = `/cars/${carKey}.webp`;
    if (L.carImg.getAttribute('src') !== u) { L.carImg.src = u; L.car.style.setProperty('--car-url', `url(${u})`); }
  }
}
/** La photo de nuit n'est chargée que la nuit (économie de données). */
function setNightImg(L: Layer) {
  const want = night && L.scene && SCENES[L.scene].night ? nightSrc(L.scene) : '';
  if (want && L.nightImg.getAttribute('src') !== want) L.nightImg.src = want;
  L.nightImg.style.display = want ? 'block' : 'none';
}
const loaded = new Map<string, Promise<void>>();
function load(u: string) {
  if (!loaded.has(u)) loaded.set(u, new Promise((res) => { const i = new Image(); i.decoding = 'async'; i.onload = i.onerror = () => { (i.decode?.() ?? Promise.resolve()).catch(() => {}).finally(() => res()); }; i.src = u; }));
  return loaded.get(u)!;
}
/** Précharge la photo (et sa version de nuit quand il fait nuit). */
export function preload(id: SceneId) {
  return Promise.all([load(src(id)), night && SCENES[id].night ? load(nightSrc(id)) : null]).then(() => {});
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
/** Révélation VANTA R : zoom vers le point cliqué, puis un cercle s'ouvre sur la nouvelle image qui se pose (3× → 1×). */
async function circle(next: SceneId, cam: Cam, from: { pt?: Pt; screen?: [number, number] } = {}) {
  const C = layers![front], N = back();
  const { vw, vh } = base(1);
  const load = Promise.race([preload(next), new Promise<void>((r) => setTimeout(r, 4000))]);
  if (from.pt && C.scene && !compact) {
    const c0 = { ...C.cam };
    await tween(260, (t) => { const k = inOut(t); C.cam = { x: lerp(c0.x, from.pt![0], k), y: lerp(c0.y, from.pt![1], k), z: c0.z * lerp(1, 1.9, k) }; write(C); });
  }
  await load;
  setScene(N, next);
  const o = (from.pt && C.scene ? toScreen(from.pt) : null) ?? from.screen ?? [vw / 2, vh / 2];
  const R = Math.hypot(Math.max(o[0], vw - o[0]), Math.max(o[1], vh - o[1])) + 4;
  N.el.style.zIndex = '2'; C.el.style.zIndex = '1'; N.el.style.opacity = '1';
  const ok = await tween(650, (t) => {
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
  mount(el: HTMLDivElement) {
    root = el;
    const mk = (): Layer => {
      const d = document.createElement('div'); d.className = 'stage__layer';
      const plate = document.createElement('div'); plate.className = 'stage__plate';
      const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.decoding = 'async'; img.className = 'stage__photo';
      img.onload = () => img.classList.add('is-loaded'); img.onerror = () => img.classList.remove('is-loaded');
      const nightImg = document.createElement('img'); nightImg.alt = ''; nightImg.draggable = false; nightImg.decoding = 'async'; nightImg.className = 'stage__night';
      const car = document.createElement('div'); car.className = 'stage__car';
      const carImg = document.createElement('img'); carImg.alt = ''; carImg.draggable = false; carImg.decoding = 'async';
      car.append(carImg);
      const sprite = document.createElement('div'); sprite.className = 'stage__sprite';
      const spDay = document.createElement('img'); spDay.alt = ''; spDay.draggable = false; spDay.decoding = 'async';
      const spNight = document.createElement('img'); spNight.alt = ''; spNight.draggable = false; spNight.decoding = 'async'; spNight.className = 'stage__night';
      sprite.append(spDay, spNight);
      const sprite2 = sprite.cloneNode(true) as HTMLDivElement;
      const [sp2Day, sp2Night] = Array.from(sprite2.children) as HTMLImageElement[];
      plate.append(img, nightImg, sprite2, sprite, car); d.append(plate); el.append(d);
      return { el: d, plate, img, nightImg, car, carImg, sprite, spDay, spNight, sprite2, sp2Day, sp2Night, scene: null, cam: { x: 0.5, y: 0.5, z: 1 } };
    };
    layers = [mk(), mk()];
    layers[0].el.style.zIndex = '2'; layers[1].el.style.opacity = '0';
    const onResize = () => { compact = innerWidth < 760 || innerWidth / innerHeight < 0.8; const L = layers![front]; if (L.scene) { if (!useScene.getState().busy) L.cam = stage.restCam(); write(L); tick(); } };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse') { parallax.x = (e.clientX / innerWidth) * 2 - 1; parallax.y = (e.clientY / innerHeight) * 2 - 1; } };
    addEventListener('resize', onResize); addEventListener('pointermove', onMove, { passive: true });
    onResize();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (reduced || document.hidden) return;
      const dx = parallax.x - parallax.cx, dy = parallax.y - parallax.cy;
      if (Math.abs(dx) + Math.abs(dy) < 0.0005) return;
      parallax.cx += dx * 0.06; parallax.cy += dy * 0.06;
      if (!useScene.getState().busy) write(layers![front]);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', onResize); removeEventListener('pointermove', onMove); el.innerHTML = ''; layers = null; root = null; };
  },
  setReduced(v: boolean) { reduced = v; },
  /** Jour / nuit : charge les photos de nuit ; le fondu est fait en CSS. */
  setNight(v: boolean) { night = v; layers?.forEach((L) => { setNightImg(L); applyCar(L); }); },
  /** Voitures du foyer (`<silhouette>-<teinte>`) : la principale, et une 2e garée plus loin. */
  setCar(key: string, key2 = '') { carKey = key; carKey2 = key2; layers?.forEach(applyCar); },
  surface: (id: SurfaceId) => (el: HTMLElement | null) => { if (el) { surfaces.set(id, el); const L = layers?.[front]; if (L?.scene) write(L); } else surfaces.delete(id); },
  pin: (id: string) => (el: HTMLElement | null) => { if (el) { pins.set(id, el); const L = layers?.[front]; if (L?.scene) write(L); } else pins.delete(id); },
  /** Mémorise le point d'où part la prochaine transition (point cliqué sur la vue globale). */
  from(pt: Pt) { const s = toScreen(pt); origin = s ? { pt, screen: s } : null; },
  /** Cadrage « au repos » de la vue courante. */
  restCam(): Cam { const L = layers?.[front]; return L?.scene ? camFor(L.scene) : { x: 0.5, y: 0.5, z: 1 }; },
  /** Glisser au doigt (téléphone) pour regarder à gauche / à droite sur les grandes photos. */
  drag(dxPx: number) {
    const L = layers?.[front]; if (!L?.scene || useScene.getState().busy) return;
    const { W } = base(SCENES[L.scene].aspect);
    L.cam = { ...L.cam, x: clamp(L.cam.x - dxPx / (W * L.cam.z), 0, 1) };
    const p = place(SCENES[L.scene].aspect, L.cam, false);
    L.cam.x = (innerWidth / 2 - p.tx) / (p.W * p.z);
    write(L);
  },
  async go(view: ViewId) {
    if (!layers) return;
    const g = ++gen;
    const L = layers[front];
    useScene.setState({ busy: true, arrived: null });
    const done = () => { if (g === gen) { useScene.setState({ busy: false, arrived: view }); tick(); } };
    // filet de sécurité : quoi qu'il arrive (photo lente, animation bloquée), on est « arrivé » au bout de 3 s
    setTimeout(() => { if (g === gen && useScene.getState().arrived !== view) { useScene.setState({ busy: false, arrived: view }); tick(); } }, 3000);
    const o = origin; origin = null;
    roomMode = 'overview';
    const scene = sceneOf(view);
    const cam = camFor(scene, view);
    if (!L.scene) {
      // on n'attend jamais la photo plus de 2,5 s : le décor de secours s'affiche, la photo arrive par-dessus
      await Promise.race([preload(scene), new Promise((r) => setTimeout(r, 2500))]);
      if (g !== gen) return;
      cut(scene, view === 'hub' || view === 'panel' ? cam : { ...cam, z: cam.z * 1.12 });
      if (view === 'hub' || view === 'panel' || (await pan(cam, 900))) done();
    } else if (L.scene === scene) {
      if (await pan(cam, 700)) done();
    } else {
      // depuis la vue globale : on part du point de la pièce ; sinon du centre
      const hp = HOTSPOTS.find((h) => h.id === view);
      const from = L.scene === 'global' ? (o ?? (hp ? { pt: hp.at } : {})) : {};
      if (await circle(scene, cam, from)) done();
    }
    if (view === 'hub') ['hall', 'kitchen', 'living', 'office', 'bedroom'].forEach((s) => preload(s as SceneId));
  },
  /** Après la vue d'ensemble : zoom sur le décor (`focus`) ou pièce décalée à côté d'un panneau de `px` pixels (`dock`). */
  async room(mode: 'focus' | 'dock', px = 0) {
    if (!layers) return;
    roomMode = mode; dockPx = px;
    const L = layers[front]; if (!L.scene) return;
    const g = ++gen; useScene.setState({ busy: true });
    const ok = await pan(camFor(L.scene), mode === 'focus' ? 550 : 800);
    if (ok && g === gen) { useScene.setState({ busy: false }); tick(); }
  },
  /** Plans de la voiture (VANTA R) : profil, roue avant, face avant, style. */
  async car(shot: CarShot) {
    if (!layers) return;
    useScene.setState({ carShot: shot });
    if (useScene.getState().view !== 'car') return;
    const g = ++gen; useScene.setState({ busy: true });
    const ok = await pan(camFor('studio'), 1000);
    if (ok && g === gen) { useScene.setState({ busy: false }); tick(); }
  },
  get root() { return root; },
};
