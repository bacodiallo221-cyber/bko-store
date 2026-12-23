'use client';
import { useEffect, useState } from 'react';
import { detectOS, inAppBrowser, isInstalled, useInstall, ShareIcon, DotsIcon, type OS } from '@/components/InstallBar';

// Page publique /installer : choisir son rôle et son téléphone, puis suivre 3 gestes.
// Le vendeur peut aussi envoyer le lien à un livreur ou un closeur par WhatsApp.
type Role = 'vendeur' | 'livreur' | 'closeur' | 'agence';
const ROLES: [Role, string, string][] = [['vendeur', '🏪', 'Vendeur'], ['livreur', '🛵', 'Livreur'], ['closeur', '📞', 'Closeur'], ['agence', '🏢', 'Agence']];
const PAGE: Record<Role, string> = { vendeur: '/admin', livreur: '/equipe', closeur: '/equipe', agence: '/equipe' };

export default function Installer() {
  const [role, setRole] = useState<Role>('vendeur'); const [os, setOs] = useState<OS>('android');
  const [iab, setIab] = useState(false); const [done, setDone] = useState(false); const [copied, setCopied] = useState(''); const [origin, setOrigin] = useState('');
  const { can, install } = useInstall();
  useEffect(() => {
    const r = new URLSearchParams(location.search).get('r') as Role; if (r && PAGE[r]) setRole(r);
    setOs(detectOS()); setIab(inAppBrowser()); setDone(isInstalled()); setOrigin(location.origin);
  }, []);
  const team = role !== 'vendeur';
  const target = origin + PAGE[role];
  const link = origin + '/installer?r=' + role;
  const waText = role === 'vendeur' ? 'Installe Zelvo sur ton téléphone : ' + link
    : 'Bonjour ! Voici l’app ' + (role === 'livreur' ? 'des livreurs' : role === 'agence' ? 'des agences partenaires' : 'des closeurs') + ' de BKO-STORE. Ouvre ce lien et suis les 3 étapes : ' + link + '\nJe t’envoie ensuite ton code d’accès.';
  async function copy(t: string, k: string) { try { await navigator.clipboard.writeText(t); setCopied(k); setTimeout(() => setCopied(''), 2000); } catch { setCopied(''); } }

  return <main className="wrap in-wrap">
    <section className="hero" style={{ paddingBottom: 6 }}><span className="kicker">1 minute · gratuit</span><h1>Installer l’app sur votre téléphone ou ordinateur</h1>
      <p>Une icône sur l’écran d’accueil, l’app s’ouvre en plein écran, sans passer par un store.</p></section>

    {done && <p className="info-line t-ok">✓ L’application est déjà installée sur cet appareil. Ouvrez-la depuis son icône.</p>}

    <div className="in-card">
      <b className="in-q">1 · Qui êtes-vous ?</b>
      <div className="in-seg" role="radiogroup" aria-label="Rôle">{ROLES.map(([k, e, l]) => <button key={k} type="button" role="radio" aria-checked={role === k} className={role === k ? 'on' : ''} onClick={() => setRole(k)}><span>{e}</span>{l}</button>)}</div>
      <b className="in-q">2 · Votre appareil</b>
      <div className="in-seg three" role="radiogroup" aria-label="Appareil">{([['ios', 'iPhone'], ['android', 'Android'], ['pc', 'Ordinateur']] as [OS, string][]).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={os === k} className={os === k ? 'on' : ''} onClick={() => setOs(k)}>{l}</button>)}</div>
    </div>

    <div className="in-card">
      <b className="in-q">3 · Suivez ces étapes</b>
      {iab && <p className="info-line t-warn">Vous êtes dans Facebook, Instagram ou TikTok. Touchez <DotsIcon /> en haut puis « Ouvrir dans {os === 'ios' ? 'Safari' : 'Chrome'} », ou copiez le lien ci-dessous et collez-le dans {os === 'ios' ? 'Safari' : 'Chrome'}.</p>}
      <ol className="in-steps">
        {os === 'pc' ? <>
          {can ? <li><b>Cliquez sur le bouton</b><span>Chrome ou Edge installe l’app tout seul.</span><button type="button" className="btn primary" onClick={async () => { if (await install()) setDone(true); }}>Installer maintenant</button></li> : <>
            <li><b>Ouvrez la page dans Chrome ou Edge</b><span>Sur Windows ou Mac. Safari sur Mac : menu Fichier → « Ajouter au Dock ».</span>
              <a className="btn primary" href={PAGE[role]}>Ouvrir {team ? 'l’espace équipe' : 'l’espace vendeur'}</a></li>
            <li><b>Cliquez sur l’icône d’installation</b><span>À droite de la barre d’adresse (un petit écran avec une flèche), ou menu ⋮ → « Caster, enregistrer et partager » → « Installer la page en tant qu’application ».</span></li>
            <li><b>« Installer »</b><span>Zelvo s’ouvre dans sa propre fenêtre et apparaît dans le menu Démarrer ou le Launchpad.</span></li>
          </>}
        </> : os === 'ios' ? <>
          <li><b>Ouvrez la page dans Safari</b><span>L’installation se fait seulement depuis Safari (l’app bleue avec une boussole).</span>
            <a className="btn primary" href={PAGE[role]}>Ouvrir {team ? 'l’espace équipe' : 'l’espace vendeur'}</a></li>
          <li><b>Touchez <ShareIcon /> Partager</b><span>Le carré avec une flèche, en bas de l’écran (en haut sur iPad).</span></li>
          <li><b>« Sur l’écran d’accueil » puis « Ajouter »</b><span>Descendez un peu dans la liste si vous ne le voyez pas. L’icône Zelvo apparaît.</span></li>
        </> : <>
          {!team && can ? <li><b>Touchez le bouton</b><span>Android installe l’app tout seul.</span><button type="button" className="btn primary" onClick={async () => { if (await install()) setDone(true); }}>Installer maintenant</button></li> : <>
            <li><b>Ouvrez la page dans Chrome</b><span>{team ? 'Un bouton « Installer » s’affiche en bas de la page.' : 'Si un bouton « Installer » apparaît, touchez-le : c’est fini.'}</span>
              <a className="btn primary" href={PAGE[role]}>Ouvrir {team ? 'l’espace équipe' : 'l’espace vendeur'}</a></li>
            <li><b>Sinon, touchez <DotsIcon /> en haut à droite</b><span>Le menu de Chrome.</span></li>
            <li><b>« Installer l’application »</b><span>Ou « Ajouter à l’écran d’accueil », puis « Installer ».</span></li>
          </>}
        </>}
        <li className="last"><b>Ouvrez l’icône et connectez-vous</b>{team
          ? <span>Choisissez « {role === 'livreur' ? '🛵 Livreur' : role === 'agence' ? '🏢 Agence' : '📞 Closeur'} », tapez votre numéro et le <b>code à 6 chiffres</b> donné par la boutique, puis touchez « Autoriser » pour la position. C’est tout : vous restez connecté.</span>
          : <span>Tapez votre e-mail, touchez « Recevoir mon code », puis recopiez le code reçu par e-mail. Vous restez connecté ensuite.</span>}</li>
      </ol>
    </div>

    <div className="in-card soft">
      <b className="in-q">{team ? 'Vous êtes le vendeur ? Envoyez ce lien à votre ' + role : 'Envoyer ce lien'}</b>
      {team && <p className="muted" style={{ margin: '2px 0 10px', fontSize: 14 }}>Créez d’abord son code dans <b>Équipe</b> sur votre espace vendeur, puis envoyez-lui ce lien.</p>}
      <code className="in-link">{link || '…'}</code>
      <div className="in-acts">
        <a className="btn wa-btn" href={'https://wa.me/?text=' + encodeURIComponent(waText)} target="_blank" rel="noopener">Envoyer par WhatsApp</a>
        <button type="button" className="btn" onClick={() => copy(link, 'l')}>{copied === 'l' ? 'Copié ✓' : 'Copier le lien'}</button>
      </div>
    </div>

    <details className="in-faq"><summary>Ça ne marche pas ?</summary>
      <ul>
        <li><b>Je ne vois pas « Sur l’écran d’accueil »</b> : vous n’êtes pas dans Safari. Copiez le lien et ouvrez-le dans Safari.</li>
        <li><b>Le code e-mail n’arrive pas</b> : regardez dans Spam ou Promotions, attendez 1 minute puis « Renvoyer un code ».</li>
        <li><b>La position est refusée</b> : Réglages du téléphone → Safari ou Chrome → Position → Autoriser. L’app équipe ne s’ouvre pas sans la position.</li>
        <li><b>Rien n’a changé après une mise à jour</b> : fermez l’app complètement et rouvrez-la.</li>
      </ul>
    </details>
  </main>;
}
'use client';
import { useEffect, useState } from 'react';
import { detectOS, inAppBrowser, isInstalled, useInstall, ShareIcon, DotsIcon, type OS } from '@/components/InstallBar';

// Page publique /installer : choisir son rôle et son téléphone, puis suivre 3 gestes.
// Le vendeur peut aussi envoyer le lien à un livreur ou un closeur par WhatsApp.
type Role = 'vendeur' | 'livreur' | 'closeur' | 'agence';
const ROLES: [Role, string, string][] = [['vendeur', '🏪', 'Vendeur'], ['livreur', '🛵', 'Livreur'], ['closeur', '📞', 'Closeur'], ['agence', '🏢', 'Agence']];
const PAGE: Record<Role, string> = { vendeur: '/admin', livreur: '/equipe', closeur: '/equipe', agence: '/equipe' };

export default function Installer() {
  const [role, setRole] = useState<Role>('vendeur'); const [os, setOs] = useState<OS>('android');
  const [iab, setIab] = useState(false); const [done, setDone] = useState(false); const [copied, setCopied] = useState(''); const [origin, setOrigin] = useState('');
  const { can, install } = useInstall();
  useEffect(() => {
    const r = new URLSearchParams(location.search).get('r') as Role; if (r && PAGE[r]) setRole(r);
    const o = detectOS(); setOs(o === 'pc' ? 'android' : o); setIab(inAppBrowser()); setDone(isInstalled()); setOrigin(location.origin);
  }, []);
  const team = role !== 'vendeur';
  const target = origin + PAGE[role];
  const link = origin + '/installer?r=' + role;
  const waText = role === 'vendeur' ? 'Installe Zelvo sur ton téléphone : ' + link
    : 'Bonjour ! Voici l’app ' + (role === 'livreur' ? 'des livreurs' : role === 'agence' ? 'des agences partenaires' : 'des closeurs') + ' de BKO-STORE. Ouvre ce lien et suis les 3 étapes : ' + link + '\nJe t’envoie ensuite ton code d’accès.';
  async function copy(t: string, k: string) { try { await navigator.clipboard.writeText(t); setCopied(k); setTimeout(() => setCopied(''), 2000); } catch { setCopied(''); } }

  return <main className="wrap in-wrap">
    <section className="hero" style={{ paddingBottom: 6 }}><span className="kicker">1 minute · gratuit</span><h1>Installer l’app sur votre téléphone</h1>
      <p>Une icône sur l’écran d’accueil, l’app s’ouvre en plein écran, sans passer par un store.</p></section>

    {done && <p className="info-line t-ok">✓ L’application est déjà installée sur ce téléphone. Ouvrez-la depuis son icône.</p>}

    <div className="in-card">
      <b className="in-q">1 · Qui êtes-vous ?</b>
      <div className="in-seg" role="radiogroup" aria-label="Rôle">{ROLES.map(([k, e, l]) => <button key={k} type="button" role="radio" aria-checked={role === k} className={role === k ? 'on' : ''} onClick={() => setRole(k)}><span>{e}</span>{l}</button>)}</div>
      <b className="in-q">2 · Votre téléphone</b>
      <div className="in-seg two" role="radiogroup" aria-label="Téléphone">{([['ios', 'iPhone'], ['android', 'Android']] as [OS, string][]).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={os === k} className={os === k ? 'on' : ''} onClick={() => setOs(k)}>{l}</button>)}</div>
    </div>

    <div className="in-card">
      <b className="in-q">3 · Suivez ces étapes</b>
      {iab && <p className="info-line t-warn">Vous êtes dans Facebook, Instagram ou TikTok. Touchez <DotsIcon /> en haut puis « Ouvrir dans {os === 'ios' ? 'Safari' : 'Chrome'} », ou copiez le lien ci-dessous et collez-le dans {os === 'ios' ? 'Safari' : 'Chrome'}.</p>}
      <ol className="in-steps">
        {os === 'ios' ? <>
          <li><b>Ouvrez la page dans Safari</b><span>L’installation se fait seulement depuis Safari (l’app bleue avec une boussole).</span>
            <a className="btn primary" href={PAGE[role]}>Ouvrir {team ? 'l’espace équipe' : 'l’espace vendeur'}</a></li>
          <li><b>Touchez <ShareIcon /> Partager</b><span>Le carré avec une flèche, en bas de l’écran (en haut sur iPad).</span></li>
          <li><b>« Sur l’écran d’accueil » puis « Ajouter »</b><span>Descendez un peu dans la liste si vous ne le voyez pas. L’icône Zelvo apparaît.</span></li>
        </> : <>
          {!team && can ? <li><b>Touchez le bouton</b><span>Android installe l’app tout seul.</span><button type="button" className="btn primary" onClick={async () => { if (await install()) setDone(true); }}>Installer maintenant</button></li> : <>
            <li><b>Ouvrez la page dans Chrome</b><span>{team ? 'Un bouton « Installer » s’affiche en bas de la page.' : 'Si un bouton « Installer » apparaît, touchez-le : c’est fini.'}</span>
              <a className="btn primary" href={PAGE[role]}>Ouvrir {team ? 'l’espace équipe' : 'l’espace vendeur'}</a></li>
            <li><b>Sinon, touchez <DotsIcon /> en haut à droite</b><span>Le menu de Chrome.</span></li>
            <li><b>« Installer l’application »</b><span>Ou « Ajouter à l’écran d’accueil », puis « Installer ».</span></li>
          </>}
        </>}
        <li className="last"><b>Ouvrez l’icône et connectez-vous</b>{team
          ? <span>Choisissez « {role === 'livreur' ? '🛵 Livreur' : role === 'agence' ? '🏢 Agence' : '📞 Closeur'} », tapez votre numéro et le <b>code à 6 chiffres</b> donné par la boutique, puis touchez « Autoriser » pour la position. C’est tout : vous restez connecté.</span>
          : <span>Tapez votre e-mail, touchez « Recevoir mon code », puis recopiez le code reçu par e-mail. Vous restez connecté ensuite.</span>}</li>
      </ol>
    </div>

    <div className="in-card soft">
      <b className="in-q">{team ? 'Vous êtes le vendeur ? Envoyez ce lien à votre ' + role : 'Envoyer ce lien'}</b>
      {team && <p className="muted" style={{ margin: '2px 0 10px', fontSize: 14 }}>Créez d’abord son code dans <b>Équipe</b> sur votre espace vendeur, puis envoyez-lui ce lien.</p>}
      <code className="in-link">{link || '…'}</code>
      <div className="in-acts">
        <a className="btn wa-btn" href={'https://wa.me/?text=' + encodeURIComponent(waText)} target="_blank" rel="noopener">Envoyer par WhatsApp</a>
        <button type="button" className="btn" onClick={() => copy(link, 'l')}>{copied === 'l' ? 'Copié ✓' : 'Copier le lien'}</button>
      </div>
    </div>

    <details className="in-faq"><summary>Ça ne marche pas ?</summary>
      <ul>
        <li><b>Je ne vois pas « Sur l’écran d’accueil »</b> : vous n’êtes pas dans Safari. Copiez le lien et ouvrez-le dans Safari.</li>
        <li><b>Le code e-mail n’arrive pas</b> : regardez dans Spam ou Promotions, attendez 1 minute puis « Renvoyer un code ».</li>
        <li><b>La position est refusée</b> : Réglages du téléphone → Safari ou Chrome → Position → Autoriser. L’app équipe ne s’ouvre pas sans la position.</li>
        <li><b>Rien n’a changé après une mise à jour</b> : fermez l’app complètement et rouvrez-la.</li>
      </ul>
    </details>
  </main>;
}
