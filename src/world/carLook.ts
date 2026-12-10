import { useMemo } from 'react';
import { create } from 'zustand';
import { db, useKind } from '../lib/data';
import type { VehicleData } from '../lib/types';
import type { CarBody } from './Car';

/* Apparence de la voiture affichée devant la maison.
 * Elle est enregistrée sur le véhicule lui-même (champ `look`) quand le foyer
 * en a un, sinon dans un réglage partagé du foyer (`car_config`). */

export interface CarLook { body: CarBody; color: string }
type WithLook = VehicleData & { look?: CarLook };
const DEFAULT: CarLook = { body: 'berline', color: 'noir' };
const KEY = 'hp.car.selected';
const useSel = create<{ id: string | null }>(() => ({ id: (() => { try { return localStorage.getItem(KEY); } catch { return null; } })() }));

export function useCarLook() {
  const vehicles = useKind<WithLook>('vehicle');
  const configs = useKind<CarLook>('car_config');
  const selectedId = useSel((s) => s.id);
  const vehicle = useMemo(() => vehicles.find((v) => v.id === selectedId) ?? [...vehicles].sort((a, b) => (a.created_at < b.created_at ? -1 : 1))[0], [vehicles, selectedId]);
  const look: CarLook = { ...DEFAULT, ...(vehicle ? vehicle.data.look : configs[0]?.data) };
  const save = async (p: Partial<CarLook>) => {
    const next = { ...look, ...p };
    if (vehicle) await db.update<WithLook>(vehicle.id, { look: next });
    else if (configs[0]) await db.update<CarLook>(configs[0].id, next);
    else await db.create<CarLook>('car_config', next);
  };
  const select = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* */ } useSel.setState({ id }); };
  // 2e voiture du foyer (couples) : garée plus loin dans l'allée
  const other = vehicles.find((v) => v.id !== vehicle?.id);
  const look2: CarLook | null = other ? { ...DEFAULT, ...(other.data.look ?? { color: 'blanc' }) } : null;
  return { look, look2, save, vehicle, vehicles, select };
}
