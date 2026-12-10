/** Petites icônes au trait (une par lieu), pour le menu de la maison sur téléphone. */
const P: Record<string, string> = {
  hall: 'M4 21V9l8-6 8 6v12M9 21v-6h6v6',
  living: 'M4 13v-2a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v2M3 13h18v4H3zM6 17v3M18 17v3',
  kitchen: 'M6 3v8M9 3v8M6 7h3M7.5 11v10M16 3c-1.5 2-2 4-2 7h4c0-3-.5-5-2-7zM16 10v11',
  office: 'M3 5h18v11H3zM8 20h8M12 16v4',
  library: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 2.5 15.5-3.5 1z',
  bedroom: 'M3 18V8M3 14h18v4M21 18v-4a3 3 0 0 0-3-3h-7v3M7 11.5a1.5 1.5 0 1 0 0-.01',
  pool: 'M2 17c2 0 2 1.5 4 1.5S8 17 10 17s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M7 14V5a2 2 0 0 1 4 0M15 14V5a2 2 0 0 0-4 0M7 9h8',
  garden: 'M12 21v-8M12 13c-4 0-6-3-6-6 3 0 6 2 6 6zM12 11c0-4 3-6 6-6 0 3-2 6-6 6z',
  shed: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  car: 'M5 16h14M3 16v-3l2-5h14l2 5v3M7 19a1.5 1.5 0 1 0 0-.01M17 19a1.5 1.5 0 1 0 0-.01',
};
export function RoomIcon({ id, size = 22 }: { id: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[id] ?? P.hall} />
    </svg>
  );
}
