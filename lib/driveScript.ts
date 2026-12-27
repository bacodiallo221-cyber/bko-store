import { SB_KEY, SB_URL } from '@/lib/supabase';
// Petit programme à coller dans le Google Apps Script du vendeur : il range la sauvegarde dans son Drive, 2 fois par jour.
export const DOSSIER = 'Sauvegardes Zelvo';
export const driveScript = (key: string) => `// Sauvegarde automatique Zelvo. Ne partagez ce code avec personne : il ouvre vos données.
const CLE = '${key}';
const ADRESSE = '${SB_URL}/rest/v1/rpc/shop_backup_auto';
const PUBLIQUE = '${SB_KEY}';
const DOSSIER = '${DOSSIER}';
const GARDER = 60; // 60 fichiers, soit 30 jours

// À lancer une seule fois : première sauvegarde, puis une toutes les 12 heures.
function installer() {
  sauvegarder();
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sauvegarder').timeBased().everyHours(12).create();
  console.log('C’est installé. Regardez le dossier « ' + DOSSIER + ' » dans votre Drive.');
}

function sauvegarder() {
  const r = UrlFetchApp.fetch(ADRESSE, { method: 'post', contentType: 'application/json', headers: { apikey: PUBLIQUE }, payload: JSON.stringify({ p_key: CLE }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Zelvo a refusé la sauvegarde (' + r.getResponseCode() + '). Refaites le code dans Zelvo, Réglages, Sauvegarde.');
  const texte = JSON.parse(r.getContentText('UTF-8'));
  if (texte.indexOf('votre_compte_relie') < 0) throw new Error('Sauvegarde incomplète : rien n’a été enregistré.');
  const dossier = trouverDossier();
  const nom = 'sauvegarde-zelvo-' + Utilities.formatDate(new Date(), 'Africa/Bamako', 'yyyy-MM-dd-HH\\'h\\'mm') + '.txt';
  dossier.createFile(nom, texte, 'text/plain');
  const liste = []; const it = dossier.getFiles();
  while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf('sauvegarde-zelvo-') === 0) liste.push(f); }
  liste.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  liste.slice(GARDER).forEach(function (f) { f.setTrashed(true); });
  console.log('Enregistré : ' + nom);
}

// Toujours le même dossier, même si vous le renommez ou le déplacez.
function trouverDossier() {
  const p = PropertiesService.getScriptProperties(); const id = p.getProperty('dossier');
  if (id) { try { const d = DriveApp.getFolderById(id); if (!d.isTrashed()) return d; } catch (e) { /* dossier supprimé : on le recrée */ } }
  const d = DriveApp.createFolder(DOSSIER); p.setProperty('dossier', d.getId()); return d;
}
`;
