/* Rangement automatique de la liste de courses par rayon. */
/** Rayon probable d'un produit (pour ranger la liste de courses tout seul). */
export const RAYON_WORDS: [string, string[]][] = [
  ['Fruits & légumes', ['tomate', 'salade', 'oignon', 'ail', 'carotte', 'courgette', 'poivron', 'pomme', 'banane', 'citron', 'avocat', 'champignon', 'épinard', 'brocoli', 'concombre', 'poireau', 'patate', 'pomme de terre', 'herbes', 'basilic', 'persil', 'coriandre', 'fraise', 'orange', 'aubergine', 'chou', 'radis', 'échalote', 'gingembre']],
  ['Frais', ['lait', 'beurre', 'crème', 'yaourt', 'fromage', 'mozzarella', 'parmesan', 'emmental', 'oeuf', 'œuf', 'jambon', 'lardon', 'feta', 'ricotta', 'chèvre', 'pâte feuilletée', 'pâte brisée']],
  ['Boucherie', ['poulet', 'boeuf', 'bœuf', 'steak', 'viande', 'porc', 'saucisse', 'agneau', 'dinde', 'veau', 'haché', 'poisson', 'saumon', 'cabillaud', 'crevette', 'thon frais']],
  ['Boissons', ['eau', 'jus', 'vin', 'bière', 'soda', 'café', 'thé', 'sirop']],
  ['Surgelés', ['surgelé', 'glace', 'frites']],
  ['Hygiène', ['savon', 'shampoing', 'dentifrice', 'papier toilette', 'déodorant', 'gel douche']],
  ['Entretien', ['lessive', 'liquide vaisselle', 'éponge', 'sac poubelle', 'javel', 'nettoyant']],
  ['Épicerie', ['pâtes', 'riz', 'farine', 'sucre', 'sel', 'poivre', 'huile', 'vinaigre', 'sauce', 'conserve', 'thon', 'lentille', 'pois chiche', 'épice', 'curry', 'pain', 'céréale', 'chocolat', 'moutarde', 'bouillon', 'semoule', 'quinoa', 'lait de coco', 'miel', 'confiture']],
];
export function guessRayon(name: string) {
  const n = name.toLowerCase();
  for (const [r, words] of RAYON_WORDS) if (words.some((w) => n.includes(w))) return r;
  return 'Autre';
}
