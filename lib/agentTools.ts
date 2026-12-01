// Outils proposés aux agents IA (Claude ou autre) via MCP ou en HTTP simple. Les noms sont ceux de agent_call (Supabase).
const PERIODE = { type: 'string', enum: ['aujourd_hui', 'hier', 'semaine', 'mois', 'mois_dernier'], description: 'Période (par défaut : mois en cours). Ou utiliser du / au.' };
const DU = { type: 'string', description: 'Date de début AAAA-MM-JJ (facultatif)' };
const AU = { type: 'string', description: 'Date de fin AAAA-MM-JJ (facultatif)' };
type Tool = { name: string; description: string; inputSchema: any; action?: boolean };
export const AGENT_TOOLS: Tool[] = [
  { name: 'boutique', description: 'Nom de la boutique, niveau d’accès de la clé (lecture ou actions), date du jour et liste des statuts de commande. À appeler en premier.', inputSchema: { type: 'object', properties: {} } },
  { name: 'commandes', description: 'Liste des commandes (les plus récentes d’abord) : client, téléphone, lieu, produits, total, statut, livreur, closeur.', inputSchema: { type: 'object', properties: { periode: PERIODE, du: DU, au: AU, statut: { type: 'string', enum: ['a_appeler', 'pas_reponse', 'a_rappeler', 'confirmee', 'en_route', 'livree', 'refusee', 'annulee'] }, recherche: { type: 'string', description: 'Nom ou numéro de téléphone du client' }, limite: { type: 'integer', minimum: 1, maximum: 200 } } } },
  { name: 'commande', description: 'Détail d’une commande par son numéro.', inputSchema: { type: 'object', properties: { numero: { type: 'integer' } }, required: ['numero'] } },
  { name: 'statistiques', description: 'Chiffres d’une période : commandes par statut, ventes livrées, coût des produits, livreurs, closeurs, pub, autres dépenses (FCFA).', inputSchema: { type: 'object', properties: { periode: PERIODE, du: DU, au: AU } } },
  { name: 'produits', description: 'Produits : prix, coût d’achat, stock, stock bas, visibles, ventes des 7 derniers jours, en pub ou non.', inputSchema: { type: 'object', properties: { stock_bas: { type: 'boolean', description: 'Seulement les produits en stock bas' } } } },
  { name: 'equipe', description: 'Livreurs et closeurs : connectés, colis en cours, livraisons et confirmations des 7 derniers jours, dernière position partagée.', inputSchema: { type: 'object', properties: {} } },
  { name: 'demandes_paiement', description: 'Demandes de paiement des closeurs en attente.', inputSchema: { type: 'object', properties: {} } },
  { name: 'depenses', description: 'Autres dépenses enregistrées sur une période (IA, emballage, transport…).', inputSchema: { type: 'object', properties: { periode: PERIODE, du: DU, au: AU } } },
  { name: 'changer_statut', action: true, description: 'ACTION : confirmer ou annuler une commande qui n’est pas encore partie. Demandez toujours l’accord du vendeur avant.', inputSchema: { type: 'object', properties: { numero: { type: 'integer' }, statut: { type: 'string', enum: ['confirmee', 'annulee'] }, motif: { type: 'string', description: 'Motif d’annulation' } }, required: ['numero', 'statut'] } },
  { name: 'confier_livreur', action: true, description: 'ACTION : confier une commande confirmée à un livreur (nom ou id). Le livreur la voit aussitôt.', inputSchema: { type: 'object', properties: { numero: { type: 'integer' }, livreur: { type: 'string' } }, required: ['numero', 'livreur'] } },
  { name: 'ajouter_depense', action: true, description: 'ACTION : enregistrer une dépense (comptée dans le bénéfice).', inputSchema: { type: 'object', properties: { categorie: { type: 'string', enum: ['ia', 'pub', 'produits', 'emballage', 'transport', 'salaire', 'abonnement', 'autre'] }, montant: { type: 'integer', minimum: 1 }, detail: { type: 'string' }, date: DU }, required: ['categorie', 'montant'] } },
  { name: 'modifier_stock', action: true, description: 'ACTION : mettre à jour le stock d’un produit (nom ou id).', inputSchema: { type: 'object', properties: { produit: { type: 'string' }, stock: { type: 'integer', minimum: 0 } }, required: ['produit', 'stock'] } },
  { name: 'modifier_prix', action: true, description: 'ACTION : changer le prix de vente d’un produit (doit rester au-dessus du coût d’achat).', inputSchema: { type: 'object', properties: { produit: { type: 'string' }, prix: { type: 'integer', minimum: 1 } }, required: ['produit', 'prix'] } },
];
export const ERR_FR: Record<string, string> = {
  BAD_KEY: 'Clé invalide ou révoquée.', RATE_LIMIT: 'Trop de demandes (60 par minute au maximum). Réessayez dans un instant.', READ_ONLY_KEY: 'Cette clé est en lecture seule : aucune action possible.',
  ORDER_NOT_FOUND: 'Commande introuvable.', STATUS_NOT_ALLOWED: 'Ce changement de statut n’est pas permis pour cette commande.', ORDER_NOT_CONFIRMED: 'La commande doit être confirmée avant d’être confiée à un livreur.',
  DRIVER_NOT_FOUND: 'Livreur introuvable ou pas connecté.', PRODUCT_NOT_FOUND: 'Produit introuvable.', BAD_VALUE: 'Valeur refusée.', UNKNOWN_TOOL: 'Outil inconnu.',
};
