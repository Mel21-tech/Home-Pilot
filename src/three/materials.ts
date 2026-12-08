import * as THREE from 'three';

/* Textures procédurales (générées en canvas : aucun fichier externe, chargement instantané).
 * Elles pourront être remplacées par des textures PBR photo-scannées en Phase 4. */

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1]) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function woodTexture(base = '#6b4a2f', repeat: [number, number] = [1, 1]) {
  return canvasTex(512, 512, (c) => {
    const r = rand(7);
    c.fillStyle = base; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) { // lames
      const y = i * 32;
      c.fillStyle = `rgba(${r() > 0.5 ? '255,220,180' : '20,10,0'},${0.04 + r() * 0.08})`;
      c.fillRect(0, y, 512, 32);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, y, 512, 1);
      for (let k = 0; k < 14; k++) { // veinage
        c.strokeStyle = `rgba(30,15,5,${0.05 + r() * 0.12})`; c.lineWidth = 0.6 + r();
        c.beginPath(); const yy = y + r() * 32; c.moveTo(0, yy);
        for (let x = 0; x <= 512; x += 32) c.lineTo(x, yy + Math.sin(x * 0.02 + r() * 6) * 2);
        c.stroke();
      }
    }
  }, repeat);
}

export function concreteTexture(repeat: [number, number] = [1, 1], tone = 200) {
  return canvasTex(512, 512, (c) => {
    const r = rand(3);
    c.fillStyle = `rgb(${tone},${tone - 4},${tone - 10})`; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = r();
      c.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.02 + r() * 0.05})`;
      c.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3);
    }
    c.strokeStyle = 'rgba(0,0,0,0.08)'; c.lineWidth = 1; // joints de banches
    for (let y = 128; y < 512; y += 128) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
    c.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = 64; x < 512; x += 128) for (let y = 64; y < 512; y += 128) { c.beginPath(); c.arc(x, y, 2.5, 0, 7); c.fill(); }
  }, repeat);
}

export function stoneTexture(repeat: [number, number] = [1, 1]) {
  return canvasTex(512, 512, (c) => {
    const r = rand(11);
    c.fillStyle = '#3a3a3c'; c.fillRect(0, 0, 512, 512);
    const s = 128;
    for (let x = 0; x < 512; x += s) for (let y = 0; y < 512; y += s / 2) {
      const g = 50 + r() * 25; c.fillStyle = `rgb(${g},${g},${g + 3})`;
      c.fillRect(x + 2, y + 2, s - 4, s / 2 - 4);
      for (let k = 0; k < 120; k++) { c.fillStyle = `rgba(255,255,255,${r() * 0.04})`; c.fillRect(x + r() * s, y + r() * s / 2, 2, 2); }
    }
  }, repeat);
}

export function grassTexture(repeat: [number, number] = [1, 1]) {
  return canvasTex(512, 512, (c) => {
    const r = rand(5);
    c.fillStyle = '#1f3a1d'; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) {
      const g = 60 + r() * 70;
      c.fillStyle = `rgba(${g * 0.45},${g},${g * 0.35},${0.25 + r() * 0.4})`;
      c.fillRect(r() * 512, r() * 512, 1, 2 + r() * 4);
    }
    // bandes de tonte
    for (let x = 0; x < 512; x += 128) { c.fillStyle = 'rgba(255,255,255,0.025)'; c.fillRect(x, 0, 64, 512); }
  }, repeat);
}

export function stripeBallTexture(colors: string[]) {
  return canvasTex(512, 256, (c) => {
    const w = 512 / colors.length;
    colors.forEach((col, i) => { c.fillStyle = col; c.fillRect(i * w, 0, w + 1, 256); });
    c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 18); c.fillRect(0, 238, 512, 18);
  });
}

export function footballTexture() {
  return canvasTex(512, 256, (c) => {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, 512, 256);
    c.fillStyle = '#151515';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      const x = i * 90 + (j % 2) * 45 + 20, y = j * 85 + 40;
      c.beginPath();
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 - Math.PI / 2; c.lineTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22); }
      c.closePath(); c.fill();
    }
  });
}

export function screenTexture() {
  return canvasTex(512, 300, (c) => {
    const g = c.createLinearGradient(0, 0, 512, 300);
    g.addColorStop(0, '#0d1a33'); g.addColorStop(1, '#1d2b4f');
    c.fillStyle = g; c.fillRect(0, 0, 512, 300);
    c.fillStyle = 'rgba(226,196,151,0.9)'; c.font = '600 28px sans-serif'; c.fillText('Home Pilot', 28, 52);
    c.fillStyle = 'rgba(255,255,255,0.12)';
    [[28, 80, 220, 90], [264, 80, 220, 90], [28, 186, 456, 90]].forEach(([x, y, w, h]) => { c.fillRect(x, y, w, h); });
    c.strokeStyle = 'rgba(143,184,255,0.9)'; c.lineWidth = 3; c.beginPath();
    for (let x = 0; x <= 440; x += 20) c.lineTo(36 + x, 250 - Math.sin(x * 0.02) * 20 - x * 0.05);
    c.stroke();
  });
}

/* Matériaux partagés (créés une seule fois). */
let cache: ReturnType<typeof build> | null = null;
function build() {
  return {
    concrete: new THREE.MeshStandardMaterial({ map: concreteTexture([2, 1]), roughness: 0.92, metalness: 0 }),
    concreteDark: new THREE.MeshStandardMaterial({ map: concreteTexture([2, 1], 120), roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ map: woodTexture('#6b4a2f', [2, 2]), roughness: 0.65 }),
    woodLight: new THREE.MeshStandardMaterial({ map: woodTexture('#a07a52', [1, 1]), roughness: 0.6 }),
    woodDark: new THREE.MeshStandardMaterial({ map: woodTexture('#3b2a1c', [1, 1]), roughness: 0.55 }),
    deck: new THREE.MeshStandardMaterial({ map: woodTexture('#5a3d26', [6, 3]), roughness: 0.75 }),
    floor: new THREE.MeshStandardMaterial({ map: woodTexture('#8a6a4a', [4, 3]), roughness: 0.45, metalness: 0.05 }),
    stone: new THREE.MeshStandardMaterial({ map: stoneTexture([3, 3]), roughness: 0.8 }),
    stoneLight: new THREE.MeshStandardMaterial({ color: '#cfc8bc', roughness: 0.55 }),
    marble: new THREE.MeshPhysicalMaterial({ color: '#e9e4dc', roughness: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    grass: new THREE.MeshStandardMaterial({ map: grassTexture([24, 21]), roughness: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#9fb6d8', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.14, envMapIntensity: 2, depthWrite: false }),
    frame: new THREE.MeshStandardMaterial({ color: '#1a1b1f', roughness: 0.35, metalness: 0.7 }),
    brass: new THREE.MeshStandardMaterial({ color: '#c9a063', roughness: 0.3, metalness: 1 }),
    black: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.5, metalness: 0.2 }),
    fabric: new THREE.MeshStandardMaterial({ color: '#cdc3b4', roughness: 0.95 }),
    fabricDark: new THREE.MeshStandardMaterial({ color: '#3b3f4a', roughness: 0.95 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#2f5a2c', roughness: 0.85 }),
    leafDark: new THREE.MeshStandardMaterial({ color: '#1f3f22', roughness: 0.9 }),
    leafOlive: new THREE.MeshStandardMaterial({ color: '#4c5d3a', roughness: 0.85 }),
    bark: new THREE.MeshStandardMaterial({ color: '#3a2b20', roughness: 1 }),
    warmLight: new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffbf6e', emissiveIntensity: 3, toneMapped: false }),
    coolLight: new THREE.MeshStandardMaterial({ color: '#bfe2ff', emissive: '#7fc4ff', emissiveIntensity: 2.5, toneMapped: false }),
    white: new THREE.MeshStandardMaterial({ color: '#efece6', roughness: 0.6 }),
  };
}
export const mats = () => (cache ??= build());
