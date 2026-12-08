import { Component, Suspense, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';

/**
 * Emplacement de modèle remplaçable.
 * - Sans `url` : affiche le modèle procédural (fallback).
 * - Avec `url` (ex. '/models/car.glb') : charge le modèle professionnel ;
 *   en cas d'erreur de chargement, revient automatiquement au procédural.
 */
export function Swappable({ url, fallback, scale = 1, position, rotation }: {
  url?: string; fallback: ReactNode; scale?: number;
  position?: [number, number, number]; rotation?: [number, number, number];
}) {
  if (!url) return <>{fallback}</>;
  return (
    <Boundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <Gltf url={url} scale={scale} position={position} rotation={rotation} />
      </Suspense>
    </Boundary>
  );
}

function Gltf({ url, ...p }: { url: string; scale: number; position?: [number, number, number]; rotation?: [number, number, number] }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene.clone()} {...p} />;
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  render() { return this.state.err ? this.props.fallback : this.props.children; }
}
