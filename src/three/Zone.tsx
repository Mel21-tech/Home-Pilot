import { createContext, useContext, useRef, type ReactNode, type MutableRefObject } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { ZONES, type ZoneDef } from '../config/zones';
import { useHouse } from './houseStore';

/** Valeur 0→1 lissée : intensité du survol/activation de la zone. */
const ZoneCtx = createContext<MutableRefObject<number>>({ current: 0 });
export const useZoneHover = () => useContext(ZoneCtx);

/** Projette la position 3D de l'étiquette de la zone active vers l'élément DOM superposé. */
export function LabelProjector() {
  const v = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    const { hovered, active, labelEl } = useHouse.getState();
    const id = hovered ?? active;
    if (!labelEl) return;
    const z = id ? ZONES.find((x) => x.id === id) : undefined;
    if (!z) { labelEl.style.opacity = '0'; return; }
    v.current.set(...z.label3d).project(camera);
    const x = (v.current.x * 0.5 + 0.5) * size.width;
    const y = (-v.current.y * 0.5 + 0.5) * size.height;
    labelEl.style.opacity = '1';
    labelEl.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
  });
  return null;
}

/** Facteur global d'animation (0 = animations coupées). */
export const MotionCtx = createContext(1);
export const useMotion = () => useContext(MotionCtx);

export function Zone({ def, children, onOpen }: { def: ZoneDef; children: ReactNode; onOpen: (d: ZoneDef) => void }) {
  const hover = useRef(0);
  const { hovered, active, setHovered, setActive } = useHouse();
  const on = hovered === def.id || active === def.id;

  useFrame((_, dt) => {
    hover.current = THREE.MathUtils.damp(hover.current, on ? 1 : 0, 5, dt);
  });

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') { setHovered(def.id); document.body.style.cursor = 'pointer'; }
  };
  const out = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') { if (useHouse.getState().hovered === def.id) setHovered(null); document.body.style.cursor = ''; }
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const pt = (e.nativeEvent as PointerEvent).pointerType;
    if (pt === 'touch' && active !== def.id) { setActive(def.id); return; } // 1er appui = animation
    document.body.style.cursor = '';
    onOpen(def);
  };

  return (
    <ZoneCtx.Provider value={hover}>
      <group>
        {children}
        <mesh position={def.hit.center} onPointerOver={over} onPointerOut={out} onClick={click}>
          <boxGeometry args={def.hit.size} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      </group>
    </ZoneCtx.Provider>
  );
}
