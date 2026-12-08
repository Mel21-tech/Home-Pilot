/**
 * Registre central des espaces de la maison.
 * Chaque zone relie : un espace 3D  ->  un module fonctionnel  ->  une route.
 * `modelUrl` permet de remplacer le modèle procédural par un modèle GLB professionnel
 * (déposé dans /public/models) sans toucher au reste du code.
 */
export type ZoneId = 'pool' | 'garden' | 'office' | 'living' | 'kitchen' | 'garage' | 'bedroom' | 'entrance';

export interface ZoneDef {
  id: ZoneId;
  label: string;          // nom de l'espace
  module: string;         // nom du module ouvert
  tagline: string;
  route: string;
  phase: 2 | 3;
  features: string[];     // fonctionnalités prévues (cahier des charges)
  /** boîte de détection [centre x,y,z] / [taille x,y,z] dans la scène */
  hit: { center: [number, number, number]; size: [number, number, number] };
  /** position de l'étiquette flottante */
  label3d: [number, number, number];
  modelUrl?: string;
}

export const ZONES: ZoneDef[] = [
  {
    id: 'pool', label: 'Piscine', module: 'Vacances et voyages', tagline: 'Rêver, planifier, partir.',
    route: '/espace/vacances', phase: 2,
    features: ['Destinations envisagées', 'Photos d’inspiration', 'Lieux à visiter', 'Idées de voyages', 'Budget prévisionnel', 'Dates envisagées', 'Suivi des projets de vacances', 'Infos utiles par voyage'],
    hit: { center: [5, 0.4, 10.5], size: [11, 1.4, 6.4] }, label3d: [5, 2.4, 10.5],
  },
  {
    id: 'garden', label: 'Jardin', module: 'Sports et activités', tagline: 'Bouger, progresser, ensemble.',
    route: '/espace/activites', phase: 2,
    features: ['Activités personnelles', 'Activités communes', 'Suivi des entraînements', 'Objectifs sportifs', 'Séances', 'Habitudes', 'Rappels', 'Progrès'],
    hit: { center: [-8.5, 0.8, 11.5], size: [13, 2.4, 8] }, label3d: [-8.5, 3, 11.5],
  },
  {
    id: 'office', label: 'Bureau', module: 'Administration et documents', tagline: 'Tout est classé, rien n’est oublié.',
    route: '/espace/administration', phase: 2,
    features: ['Documents administratifs', 'Contrats', 'Assurances', 'Factures', 'Échéances', 'Démarches', 'Rappels administratifs', 'Classement intelligent'],
    hit: { center: [-3.5, 1.6, -1], size: [5, 3.2, 8] }, label3d: [-3.5, 4.4, -1],
  },
  {
    id: 'living', label: 'Salon', module: 'Vie quotidienne', tagline: 'Le rythme de la maison.',
    route: '/espace/quotidien', phase: 2,
    features: ['Tâches quotidiennes', 'Organisation de la maison', 'Rappels', 'Habitudes', 'Activités communes'],
    hit: { center: [2.5, 1.6, -1], size: [7, 3.2, 8] }, label3d: [2.5, 4.4, -1],
  },
  {
    id: 'kitchen', label: 'Cuisine', module: 'Organisation domestique', tagline: 'Courses, stocks et intendance.',
    route: '/espace/cuisine', phase: 2,
    features: ['Liste de courses', 'Produits à acheter', 'Organisation domestique', 'Stocks', 'Tâches liées à la cuisine', 'Repas & menus (V2)'],
    hit: { center: [8.5, 1.6, -1], size: [5, 3.2, 8] }, label3d: [8.5, 4.4, -1],
  },
  {
    id: 'garage', label: 'Garage', module: 'Véhicules', tagline: 'Entretien et échéances sous contrôle.',
    route: '/espace/vehicules', phase: 2,
    features: ['Gestion des véhicules', 'Entretien', 'Révisions', 'Contrôle technique', 'Assurance', 'Réparations', 'Dépenses véhicules', 'Rappels d’échéances'],
    hit: { center: [-12, 1.6, -1], size: [6, 3.2, 8] }, label3d: [-12, 2.2, 4.6],
  },
  {
    id: 'bedroom', label: 'Chambre', module: 'Espace personnel', tagline: 'Vos objectifs, en privé.',
    route: '/espace/personnel', phase: 2,
    features: ['Objectifs personnels', 'Habitudes', 'Organisation individuelle', 'Rappels personnels', 'Informations privées'],
    hit: { center: [-12.5, 4.9, -0.5], size: [7, 3, 9] }, label3d: [-12.5, 7.6, 1.5],
  },
  {
    id: 'entrance', label: 'Entrée', module: 'Calendrier et organisation', tagline: 'Ce qui arrive, au premier coup d’œil.',
    route: '/espace/calendrier', phase: 2,
    features: ['Calendrier mensuel, hebdo, agenda', 'Événements communs / personnels', 'Récurrence et rappels', 'Conflits et disponibilités', 'Prochaines échéances'],
    hit: { center: [-7.5, 1.6, 2], size: [3, 3.2, 9] }, label3d: [-7.5, 4.4, 3.5],
  },
];

export const zoneById = (id: string) => ZONES.find((z) => z.id === id);
export const zoneByRoute = (slug: string) => ZONES.find((z) => z.route.endsWith('/' + slug));
