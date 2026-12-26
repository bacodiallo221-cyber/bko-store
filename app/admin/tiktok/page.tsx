'use client';
// Retour de TikTok après « Autoriser » : échange du code contre le jeton, choix du compte publicitaire.
import { I } from '@/lib/icons';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';

export default function TikTokBack() {
  const [st, setSt] = useState<{ k: 'wait' | 'ok' | 'err'; msg?: string; ids?: string[]; shop?: string }>({ k: 'wait' });
  const [pick, setPick] = useState('');
  useEffect(() => { (async () => {
    const q = new URLSearchParams(location.search); const code = q.get('auth_code') || q.get('code') || '';
    let cfg: any = null; try { cfg = JSON.parse(sessionStorage.getItem('tt-app') || 'null'); } catch { /* rien */ }
    if (!code) return setSt({ k: 'err', msg: 'TikTok n’a pas renvoyé de code. Recommencez depuis Pub Meta et TikTok → Connecter TikTok.' });
    if (!cfg) return setSt({ k: 'err', msg: 'Ouvrez cette étape depuis le même navigateur que celui où vous avez touché « Autoriser avec TikTok ».' });
    const { data: { session } } = await sb().auth.getSession();
    if (!session) return setSt({ k: 'err', msg: 'Connectez-vous d’abord à votre espace (/admin), puis recommencez.' });
    const r = await fetch('/api/tiktok-token', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ app: cfg.app, sec: cfg.sec, code, shop: cfg.shop }) }).catch(() => null);
    try { sessionStorage.removeItem('tt-app'); } catch { /* rien */ }
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) return setSt({ k: 'err', msg: j.error === 'TIKTOK_REFUSED' ? 'TikTok a refusé : ' + (j.detail || 'vérifiez l’App ID et le Secret') + '. Recommencez.' : 'Échec de l’enregistrement. Recommencez.' });
    setPick((j.advertisers || [])[0] || ''); setSt({ k: 'ok', ids: j.advertisers || [], shop: cfg.shop });
  })(); }, []);
  async function choose() {
    if (!st.shop || !pick) return;
    await sb().from('shop_integrations').update({ tiktok_advertiser: pick }).eq('shop_id', st.shop);
    location.href = '/admin#stats';
  }
  return (
    <main className="docpage"><div className="sti-err" style={{ maxWidth: 460 }}>
      <b>TikTok Ads</b>
      {st.k === 'wait' && <p>Connexion en cours…</p>}
      {st.k === 'err' && <><p>{st.msg}</p><a className="btn" href="/admin#stats">Retour à mon espace</a></>}
      {st.k === 'ok' && <>
        <p>{I.circleCheck} TikTok Ads est connecté.{(st.ids || []).length > 1 ? ' Choisissez le compte publicitaire de la boutique :' : ''}</p>
        {(st.ids || []).length > 1 && <div style={{ display: 'grid', gap: 6 }}>{st.ids!.map((id) => <label key={id} className="check"><input type="radio" name="adv" checked={pick === id} onChange={() => setPick(id)} /><span>{id}</span></label>)}</div>}
        {!(st.ids || []).length && <p className="muted">Aucun compte publicitaire n’a été autorisé : recommencez en cochant votre compte sur la page TikTok.</p>}
        <button type="button" className="btn primary" onClick={choose}>Continuer : synchroniser mes pubs</button>
      </>}
    </div></main>
  );
}
