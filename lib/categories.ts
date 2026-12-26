import { I } from '@/lib/icons';
// Catalogue complet proposé lors de l'ajout d'un produit (une catégorie n'est créée
// dans la boutique qu'au moment où on y range un produit).
export const CATEGORY_GROUPS: [string, string[]][] = [
  ['Électronique', ['Téléphones et tablettes', 'Accessoires téléphone', 'Montres connectées', 'Écouteurs et casques', 'Enceintes et audio', 'Informatique', 'TV et vidéo', 'Photo et caméras', 'Jeux vidéo et consoles', 'Gadgets et innovations']],
  ['Maison', ['Électroménager', 'Cuisine et ustensiles', 'Maison et décoration', 'Linge de maison', 'Rangement et organisation', 'Nettoyage et entretien', 'Éclairage', 'Énergie solaire', 'Batteries et powerbanks', 'Ventilation et climatisation', 'Eau et filtration']],
  ['Beauté et santé', ['Soins du visage', 'Soins du corps', 'Cheveux et perruques', 'Maquillage', 'Parfums', 'Rasage et épilation', 'Santé et bien-être', 'Minceur et forme', 'Massage et relaxation', 'Hygiène intime']],
  ['Mode', ['Mode femme', 'Mode homme', 'Mode enfant', 'Tenues traditionnelles', 'Chaussures', 'Sacs et maroquinerie', 'Bijoux', 'Montres classiques', 'Lunettes', 'Accessoires de mode']],
  ['Famille', ['Bébé et puériculture', 'Jouets et jeux', 'Fournitures scolaires', 'Animaux']],
  ['Sport et loisirs', ['Sport et fitness', 'Vélos et trottinettes', 'Camping et plein air', 'Instruments de musique', 'Livres']],
  ['Auto et outils', ['Auto et moto', 'Outils et bricolage', 'Sécurité et surveillance', 'Jardin et agriculture', 'Matériel professionnel']],
  ['Alimentation et religion', ['Épicerie', 'Boissons', 'Articles religieux']],
];

const ICONS: Record<string, string> = {
  'Électronique': I.smartphone, 'Maison': I.house, 'Beauté et santé': I.sprayCan, 'Mode': I.shirt, 'Famille': I.blocks, 'Sport et loisirs': I.volleyball, 'Auto et outils': I.wrench, 'Alimentation et religion': I.shoppingCart,
};
export const groupIcon = (g: string) => ICONS[g] || I.tag;
export const ALL_CATEGORIES = CATEGORY_GROUPS.flatMap(([, l]) => l);

const CAT_ICON: Record<string, string> = {
  'Téléphones et tablettes': I.smartphone, 'Accessoires téléphone': I.plug, 'Montres connectées': I.watch, 'Écouteurs et casques': I.headphones, 'Enceintes et audio': I.volume2, 'Informatique': I.laptop, 'TV et vidéo': I.tv, 'Photo et caméras': I.camera, 'Jeux vidéo et consoles': I.gamepad2, 'Gadgets et innovations': I.sparkles,
  'Électroménager': I.washingMachine, 'Cuisine et ustensiles': I.cookingPot, 'Maison et décoration': I.sofa, 'Linge de maison': I.bedDouble, 'Rangement et organisation': I.archive, 'Nettoyage et entretien': I.brushCleaning, 'Éclairage': I.lightbulb, 'Énergie solaire': I.sun, 'Batteries et powerbanks': I.batteryCharging, 'Ventilation et climatisation': I.fan, 'Eau et filtration': I.showerHead,
  'Soins du visage': I.droplets, 'Soins du corps': I.droplet, 'Cheveux et perruques': I.scissors, 'Maquillage': I.sprayCan, 'Parfums': I.flower2, 'Rasage et épilation': I.scissors, 'Santé et bien-être': I.stethoscope, 'Minceur et forme': I.activity, 'Massage et relaxation': I.handHeart, 'Hygiène intime': I.leaf,
  'Mode femme': I.shirt, 'Mode homme': I.shirt, 'Mode enfant': I.baby, 'Tenues traditionnelles': I.shirt, 'Chaussures': I.footprints, 'Sacs et maroquinerie': I.handbag, 'Bijoux': I.gem, 'Montres classiques': I.watch, 'Lunettes': I.glasses, 'Accessoires de mode': I.ribbon,
  'Bébé et puériculture': I.baby, 'Jouets et jeux': I.blocks, 'Fournitures scolaires': I.backpack, 'Animaux': I.pawPrint,
  'Sport et fitness': I.dumbbell, 'Vélos et trottinettes': I.bike, 'Camping et plein air': I.tent, 'Instruments de musique': I.guitar, 'Livres': I.bookOpen,
  'Auto et moto': I.motorbike, 'Outils et bricolage': I.wrench, 'Sécurité et surveillance': I.cctv, 'Jardin et agriculture': I.sprout, 'Matériel professionnel': I.toolbox,
  'Épicerie': I.shoppingCart, 'Boissons': I.cupSoda, 'Articles religieux': I.moonStar,
};
const key = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const BY_KEY = new Map(Object.entries(CAT_ICON).map(([k, v]) => [key(k), v]));
export const catIcon = (name: string) => BY_KEY.get(key(name)) || I.tag;
// Range des catégories de la boutique par rayon (les noms libres vont dans « Autres »).
export function byGroup<T extends { name: string }>(cats: T[]): [string, string, T[]][] {
  const out: [string, string, T[]][] = CATEGORY_GROUPS.map(([g, l]) => [g, groupIcon(g), cats.filter((c) => l.some((n) => key(n) === key(c.name)))]);
  const rest = cats.filter((c) => !ALL_CATEGORIES.some((n) => key(n) === key(c.name)));
  if (rest.length) out.push(['Autres', I.tag, rest]);
  return out.filter((g) => g[2].length > 0);
}
