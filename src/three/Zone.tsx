import { createContext, useContext, useRef, type ReactNode, type MutableRefObject } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { ZoneDef } from '../config/zones';
import { useHouse } from './houseStore';
import { useWorld } from '../world/store';

/** Valeur 0→1 lissée : intensité du survol/activation de la zone. */
const ZoneCtx = createContext<MutableRefObject<number>>({ current: 0 });
export const useZoneHover = () => useContext(ZoneCtx);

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

  const hub = () => { const w = useWorld.getState(); return w.view === 'hub' && !w.moving; };
  const over = (e: ThreeEvent<PointerEvent>) => {
    if (!hub()) return;
    e.stopPropagation();
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') { setHovered(def.id); document.body.style.cursor = 'pointer'; }
  };
  const out = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') { if (useHouse.getState().hovered === def.id) setHovered(null); document.body.style.cursor = ''; }
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (!hub()) return;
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
