// Page de vente « conversion » : une seule page qui raconte le produit, rassure et pousse à commander.
// Quatre modèles (vente, impact, luxe, doux) sur la même structure ; couleurs propres au produit.
import { sharp, mob } from '@/lib/img';
import { I as Ic } from '@/lib/icons';
import Pixels from '@/components/Pixels';
import Link from 'next/link';
import { fmt, num } from '@/lib/format';
import { Header, Footer } from '@/components/Shell';
import Consent from '@/components/Consent';
import OrderForm from '@/components/OrderForm';
import IntlOrderForm from '@/components/IntlLazy';
import { Countdown, Gallery } from '@/components/Urgency';
import { ProductCard } from '@/components/Showcase';
import LandingFx from '@/components/LandingFx';
import { SocialProof, DeliveryEta, ExitNudge, LiveToasts, Viewers, AnimatedPrice, BeforeAfter, WaFloat, StickyBar, OfferTiles, LivreQuand } from '@/components/Convert';
import { promesse } from '@/lib/livraison';
import { paletteFrom, paletteCss } from '@/lib/palette';
import { MarkSeen, Share } from './Seen';

const FONTS: Record<string, string> = {
  luxe: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;700&display=swap',
  impact: 'https://fonts.googleapis.com/css2?family=Archivo:wght@600;800;900&display=swap',
  magazine: 'https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap',
  doux: 'https://fonts.googleapis.com/css2?family=Nunito:wght@600;800&display=swap',
};

function yt(url: string) { const m = String(url).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/); return m ? m[1] : null; }
const paras = (t: string) => String(t || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);

// Range les blocs saisis (ou écrits par « Tester ce produit ») dans les sections de la page.
function sections(blocks: any[]) {
  const out = { intro: '' as string, benefits: [] as string[], how: '', gift: '', guarantee: '', faq: [] as { q: string; a: string }[], media: [] as any[], extra: [] as { title: string; text: string }[] };
  let pending: string | null = null;
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (b.type === 'title') { pending = String(b.text || ''); continue; }
    if (b.type === 'text') {
      const t = String(b.text || '').trim(); const k = (pending || '').toLowerCase();
      if (!pending && !out.intro) out.intro = t;
      else if (/🎁|offert/.test(k) || (/cadeau/.test(k) && !/id[ée]al|parfait/.test(k))) out.gift = t;
      else if (/✅|garantie/.test(k)) out.guarantee = t;
      else if (/^comment|mode d|utilisation/.test(k) && !out.how) out.how = t;
      else out.extra.push({ title: pending || '', text: t });
      pending = null; continue;
    }
    if (b.type === 'benefits') { out.benefits.push(...(b.items || []).map((x: any) => String(x)).filter(Boolean)); pending = null; continue; }
    if (b.type === 'faq') { out.faq.push(...(b.items || []).filter((x: any) => x?.q && x?.a)); pending = null; continue; }
    if (b.type === 'image' || b.type === 'video' || (b.type === 'compare' && b.before && b.after)) { out.media.push(b); pending = null; }
  }
  return out;
}

const PauseBox = ({ p }: { p: any }) => <div className="pz" role="status"><b>Commandes en pause</b><p>Reprise le {new Date(p.until).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.{p.note ? ' ' + p.note : ''}</p></div>;
const I = {
  cash: 'M3 7h18v10H3zM7 12h.01M17 12h.01M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z M9 12l2 2 4-4',
  chat: 'M4 5h16v11H9l-5 4z',
  check: 'M5 12l5 5L20 7',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3-5-1s3 1 5 1zm0 0c1.5-3 5-3 5-1s-3 1-5 1z',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
};
const Ico = ({ d, size = 22 }: { d: string; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

export default function ProductLanding({ store, p, B, cat, related, preview }: { store: any; p: any; B: string; cat: any; related: any[]; preview?: boolean }) {
  const { shop } = store;
  const style = ['vente', 'impact', 'luxe', 'doux', 'nuit', 'magazine'].includes(p.page_style) ? p.page_style : 'vente';
  const pal = paletteFrom(p.page_accent);
  const S = sections(p.blocks);
  // Une question déjà écrite par le vendeur n'est pas répétée par la question automatique.
  const asked = (re: RegExp) => S.faq.some((x: any) => re.test(x.q));
  const off = p.compare_price ? Math.round((1 - p.price / p.compare_price) * 100) : 0;
  const reviews = p.reviews || []; const avg = reviews.length ? reviews.reduce((a: number, r: any) => a + r.rating, 0) / reviews.length : 0;
  const showStock = p.stock > 0 && (p.stock_display === 'always' || (p.stock_display === 'low' && p.stock <= (p.low_stock_at || 10)));
  const tg = String(p.tagline || ''); const cut = tg.indexOf(' · ');
  const badge = cut > 0 && cut <= 26 ? tg.slice(0, cut) : null; const tagline = badge ? tg.slice(cut + 3) : tg;
  const intl = !!store.market;
  const offers = (p.offers || []).filter((o: any) => o.quantity >= 2 && o.bundle_price > 0 && o.quantity <= p.stock);
  const deliv = intl ? (p.delivery === 'km' && store.market.km_on ? 'Livraison selon la distance' : 'Livraison offerte') : p.free_delivery ? 'Livraison gratuite' : promesse(shop).titre;
  const jour = !intl && shop.cutoff_hour != null; const quand = jour && !p.free_delivery ? <LivreQuand cutoff={Number(shop.cutoff_hour)} /> : deliv;
  const where = intl ? 'à ' + store.market.city : promesse(shop).note.replace(/^./, (c) => c.toUpperCase()) + '. Régions en 48 h.';
  const intro = paras(S.intro || p.description || '');
  const benefits = S.benefits.length ? S.benefits : [];
  const imgs: string[] = p.images || [];
  return (
    <main className="wrap lp" data-ps={style} style={pal ? ({ ...Object.fromEntries(paletteCss(pal).split(';').map((kv) => kv.split(':'))) } as any) : undefined}>
      {FONTS[style] && <link rel="stylesheet" href={FONTS[style]} />}
      <LandingFx auto={!pal} image={imgs[0]} />
      <Header shop={shop} categories={store.categories} active={cat ? 'c:' + cat.slug : 'all'} />
      <Consent />{!preview && <Pixels meta={shop.pixel_meta} tiktok={shop.pixel_tiktok} product={{ id: p.id, name: p.name, price: p.price }} />}
      {preview && <div className="lp-preview" role="status"><b>Aperçu</b> Cette page est en brouillon : les clients ne la voient pas encore. Le formulaire s’activera quand vous la mettrez en ligne.</div>}
      <nav className="crumb2" aria-label="Fil d’Ariane"><Link href={B || '/'}>Accueil</Link> / {cat ? <Link href={B + '/collection/' + cat.slug}>{cat.name}</Link> : <Link href={B + '/produits'}>Produits</Link>}</nav>

      {/* 1. Le haut de page : tout pour décider et commander sans descendre */}
      <section className="lp-hero">
        <div className="lp-gal"><i className="lp-aura" aria-hidden="true" /><Gallery images={imgs} name={p.name} badge={off >= 5 ? '−' + off + ' %' : null} />
          {S.media.some((b) => b.type === 'video') && <a href="#lp-media" className="lp-vbtn">▶ Voir le produit en vidéo</a>}</div>
        <div className="lp-panel">
          {badge && <span className="lp-badge">{badge}</span>}
          <h1>{p.name}</h1>
          {tagline && <p className="lp-tag">{tagline}</p>}
          <SocialProof productId={p.id} />
          <Viewers productId={p.id} />
          {reviews.length > 0 && <a href="#avis" className="lp-stars"><span aria-hidden="true">{'★'.repeat(Math.round(avg))}{'☆'.repeat(5 - Math.round(avg))}</span> {avg.toFixed(1).replace('.', ',')} · {reviews.length} avis client{reviews.length > 1 ? 's' : ''}</a>}
          <div className="lp-price"><b>{p.compare_price ? <AnimatedPrice value={p.price} cur={p.cur} from={p.compare_price} /> : fmt(p.price, p.cur)}</b>{p.compare_price && <s>{num(p.compare_price)}</s>}{off >= 5 && <span className="lp-off">−{off} %</span>}</div>
          {p.compare_price && <p className="lp-save">Vous économisez {fmt(p.compare_price - p.price, p.cur)}</p>}
          {p.promo_ends_at && <Countdown until={p.promo_ends_at} daily={!!p.promo_daily} after={'le prix repasse à ' + fmt(p.compare_price, p.cur) + (p.promo_daily ? ' jusqu’à demain ' + p.promo_daily.f + ' h' : '')} />}
          {showStock && <div className="stockline"><span className="dotlive" />{p.stock <= (p.low_stock_at || 10) ? <>Plus que <b>{p.stock} pièce{p.stock > 1 ? 's' : ''}</b> en stock</> : <>En stock : <b>{p.stock} pièces</b></>}</div>}
          <ul className="lp-mini">
            <li><Ico d={I.cash} size={18} />Paiement à la livraison</li>
            <li><Ico d={I.truck} size={18} /><span>{quand}</span></li>
            <li><Ico d={I.shield} size={18} />Satisfait ou remboursé</li>
          </ul>
          {!intl && !shop.pause && p.stock > 0 && shop.cutoff_hour == null && <DeliveryEta promise={shop.delivery_promise} city={shop.city_label || 'Bamako'} cutoff={shop.cutoff_hour ?? null} />}
          <div id="commander" className="lp-form"><fieldset disabled={!!preview} className="lp-fs">{shop.pause ? <PauseBox p={shop.pause} /> : intl ? <IntlOrderForm product={p} store={store} /> : <OrderForm product={p} zones={store.zones} shop={shop} />}</fieldset></div>
          <Share name={p.name} price={fmt(p.price, p.cur)} />{!preview && <MarkSeen id={p.id} />}
          {shop.whatsapp && <a className="lp-ask" href={'https://wa.me/' + (String(shop.whatsapp).replace(/\D/g, '').length === 8 ? '223' : '') + String(shop.whatsapp).replace(/\D/g, '') + '?text=' + encodeURIComponent('Bonjour, j’ai une question sur « ' + p.name + ' » avant de commander.')} target="_blank" rel="noopener">{Ic.messageCircle} Une question avant de commander ? <b>Écrivez-nous sur WhatsApp</b></a>}
        </div>
      </section>

      {/* 2. Bande de confiance */}
      <section className="lp-trust" data-rv>
        <div><Ico d={I.cash} /><b>Vous payez à la réception</b><span>Vous ouvrez le colis, vous vérifiez, puis vous payez</span></div>
        <div><Ico d={I.truck} /><b>{deliv}</b><span>{where}</span></div>
        <div><Ico d={I.shield} /><b>Satisfait ou remboursé</b><span>{shop.refund_days || 2} jours après réception</span></div>
        <div><Ico d={I.chat} /><b>On vous répond</b><span>Sur WhatsApp, rapidement</span></div>
      </section>

      {/* 2b. Comment ça marche : lève la peur de l'arnaque */}
      <section className="lp-sec lp-how" data-rv>
        <h2 className="lp-h2">Comment ça marche ?</h2>
        <ol className="lp-steps">
          <li style={{ ['--i' as any]: 0 }}><span className="lp-sn">1</span><b>Vous commandez</b><p>En 30 secondes, sans payer maintenant.</p></li>
          <li style={{ ['--i' as any]: 1 }}><span className="lp-sn">2</span><b>On vous appelle</b><p>Pour confirmer l’adresse et l’heure qui vous arrange.</p></li>
          <li style={{ ['--i' as any]: 2 }}><span className="lp-sn">3</span><b>Vous payez à la réception</b><p>Vous vérifiez le produit, puis vous payez en espèces.</p></li>
        </ol>
      </section>

      {/* 3. L'histoire : le problème du client, puis la solution */}
      {intro.length > 0 && <section className="lp-story" data-rv>
        <div className="lp-story-t"><span className="lp-kicker">Pourquoi {p.name.split(' ').slice(0, 3).join(' ')} ?</span>{intro.map((x, i) => <p key={i} className={i === 0 ? 'lp-lead lp-lit' : ''}>{i === 0 ? x.split(/\s+/).map((w, k) => <span key={k}>{w} </span>) : x}</p>)}</div>
        {imgs[1] && <figure className="lp-story-i"><img {...sharp(imgs[1])} alt={p.name} loading="lazy" /></figure>}
      </section>}

      {/* 4. Les bénéfices */}
      {benefits.length > 0 && <section className="lp-sec" data-rv>
        <h2 className="lp-h2">Ce que vous allez aimer</h2>
        <ul className="lp-bens">{benefits.map((x, i) => <li key={i} style={{ ['--i' as any]: i }}><i><Ico d={I.check} size={18} /></i><span>{x}</span></li>)}</ul>
      </section>}

      {/* 5. Photos et vidéos */}
      {(S.media.length > 0 || imgs.length > 2) && <section className="lp-sec lp-media" id="lp-media" data-rv>
        {S.media.map((b, i) => {
          if (b.type === 'compare') return <BeforeAfter key={'m' + i} before={b.before} after={b.after} caption={b.caption} />;
          if (b.type === 'image') return <figure key={'m' + i}><img {...sharp(b.url)} alt={b.caption || p.name} loading="lazy" />{b.caption && <figcaption>{b.caption}</figcaption>}</figure>;
          const id = yt(b.url);
          return <figure key={'m' + i} className="lp-vid">{id ? <div className="b-yt"><iframe src={'https://www.youtube-nocookie.com/embed/' + id} title={b.caption || 'Vidéo'} loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen /></div>
            : <video src={b.url} autoPlay muted loop playsInline preload="metadata" />}{b.caption && <figcaption>{b.caption}</figcaption>}</figure>;
        })}
        {!S.media.length && imgs.slice(2, 5).map((u, i) => <figure key={'g' + i}><img {...sharp(u)} alt={p.name + ' ' + (i + 3)} loading="lazy" /></figure>)}
      </section>}

      {/* 6. Mode d'emploi et autres textes */}
      {(S.how || S.extra.length > 0) && <section className="lp-sec lp-cols" data-rv>
        {S.how && <div className="lp-card"><h3>Comment l’utiliser</h3>{paras(S.how).map((x, i) => <p key={i}>{x}</p>)}</div>}
        {S.extra.map((x, i) => <div key={i} className="lp-card">{x.title && <h3>{x.title}</h3>}{paras(x.text).map((t, k) => <p key={k}>{t}</p>)}</div>)}
      </section>}

      {/* 7. Les offres en pack : toucher une tuile choisit cette offre dans la commande */}
      {offers.length > 0 && !intl && <section className="lp-sec" data-rv>
        <h2 className="lp-h2">Nos offres</h2>
        <OfferTiles tiles={[{ q: 1, price: fmt(p.price, p.cur), note: p.free_delivery ? 'Livraison offerte' : 'Livraison en plus', hot: false }, ...offers.map((o: any) => ({ q: o.quantity, price: fmt(o.bundle_price, p.cur), note: (o.free_shipping || p.free_delivery ? 'Livraison offerte. ' : '') + 'Soit ' + num(Math.round(o.bundle_price / o.quantity)) + (p.cur && !['XOF', 'XAF'].includes(p.cur) ? ' ' + p.cur : ' F') + ' la pièce', hot: !!o.highlight }))]} />
      </section>}

      {/* 8. Cadeau et garantie */}
      {(S.gift || S.guarantee) && <section className="lp-sec lp-duo" data-rv>
        {S.gift && <div className="lp-gift"><Ico d={I.gift} size={28} /><div><h3>Offert avec votre commande</h3>{paras(S.gift).map((x, i) => <p key={i}>{x}</p>)}</div></div>}
        {S.guarantee && <div className="lp-guar"><Ico d={I.shield} size={28} /><div><h3>Notre garantie</h3>{paras(S.guarantee).map((x, i) => <p key={i}>{x}</p>)}</div></div>}
      </section>}

      {/* 9. Avis (seulement les vrais avis enregistrés par la boutique) */}
      {reviews.length > 0 && <section className="lp-sec" id="avis" data-rv>
        <h2 className="lp-h2">Ils l’ont reçu</h2>
        <div className="z-rsum"><div className="big">{avg.toFixed(1).replace('.', ',')}<small>{reviews.length} avis</small></div>
          <div className="bars">{[5, 4, 3, 2, 1].map((k) => { const n = reviews.filter((r: any) => r.rating === k).length; const pc = Math.round((n / reviews.length) * 100); return <div key={k} className="rb">{k}★<i><b style={{ width: pc + '%' }} /></i>{pc} %</div>; })}</div></div>
        <div className="lp-revs">{reviews.slice(0, 12).map((r: any, i: number) => (
          <figure key={i} className="lp-rev">{r.image_url && <img src={r.image_url} alt={'Photo de ' + r.author} loading="lazy" />}
            <figcaption><span className="lp-rs" aria-label={r.rating + ' sur 5'}>{'★'.repeat(r.rating)}</span>{r.body && <p>« {r.body} »</p>}<b>{r.author}</b>{r.city && <span> · {r.city}</span>}{r.verified && <span className="lp-ver">✓ Achat vérifié</span>}</figcaption></figure>))}</div>
      </section>}

      {/* 9b. Nos engagements (uniquement des promesses que la boutique tient) */}
      <section className="lp-sec lp-split" data-rv>
        <h2 className="lp-h2">Nos engagements</h2>
        <ul className="lp-eng">
          <li><i>✓</i><div><b>Vous payez seulement à la réception</b><span>Aucune avance, en espèces, au livreur.</span></div></li>
          <li><i>✓</i><div><b>Vous vérifiez avant de payer</b><span>Ouvrez le colis devant le livreur.</span></div></li>
          <li><i>✓</i><div><b>{deliv}</b><span>{where}</span></div></li>
          <li><i>✓</i><div><b>Satisfait ou remboursé {shop.refund_days || 2} jours</b><span>Échange ou remboursement si le produit ne convient pas.</span></div></li>
          <li><i>✓</i><div><b>Un vrai service client</b><span>On répond sur WhatsApp, avant et après l’achat.</span></div></li>
        </ul>
      </section>

      {/* 10. Questions fréquentes et livraison */}
      <section className="lp-sec lp-faqs lp-split" data-rv>
        <h2 className="lp-h2">Vos questions</h2>
        <div className="lp-faq">
          {S.faq.map((x, i) => <details key={i}><summary>{x.q}</summary><p>{x.a}</p></details>)}
          {!asked(/livraison|livr[ée]/i) && <details><summary>Comment se passe la livraison ?</summary><p>{intl ? 'Nous vous appelons pour confirmer, puis nous livrons à l’adresse convenue.' : `À ${shop.city_label || 'Bamako'}, le livreur vous appelle et vient chez vous. ${promesse(shop).phrase} En région, envoi par car avec la compagnie de votre choix (48 à 72 h).`}</p></details>}
          {!asked(/pa(ie|ye|iement)/i) && <details><summary>Quand est-ce que je paie ?</summary><p>À la réception, en espèces, après avoir vu votre colis.</p></details>}
          {!asked(/convient|rembours|retour|échang/i) && <details><summary>Et si le produit ne me convient pas ?</summary><p>Satisfait ou remboursé sous {shop.refund_days || 2} jours après réception.</p></details>}
        </div>
      </section>

      {/* 11. Dernier appel */}
      {p.stock > 0 && !shop.pause && <section className="lp-final" data-rv>
        {imgs[0] && <img src={mob(imgs[0])} alt="" loading="lazy" />}
        <div><p className="lp-fin-t">{jour ? <LivreQuand cutoff={Number(shop.cutoff_hour)} /> : p.name}</p>
          <span>{jour ? p.name + '. ' : ''}Vous ouvrez, vous vérifiez, puis vous payez à la livraison.</span>
          <a href="#commander" className="lp-cta">Je commande</a></div>
      </section>}

      {related.length > 0 && <section className="homeblock"><div className="section-h"><h2>Vous aimerez aussi</h2></div>
        <div className="grid2">{related.map((x: any, i: number) => <ProductCard key={x.id} p={x} i={i} loyalty={Number(shop.loyalty_percent) || 0} />)}</div></section>}
      <Footer shop={shop} />
      {p.stock > 0 && !shop.pause && <StickyBar image={imgs[0]} name={p.name} price={fmt(p.price, p.cur)} />}
      {p.stock > 0 && !preview && !shop.pause && <ExitNudge price={fmt(p.price, p.cur)} offer={!intl && Number(shop.exit_offer) > 0 ? Number(shop.exit_offer) : 0} />}
      {shop.slug && !preview && <LiveToasts slug={shop.slug} />}
      {shop.whatsapp && <WaFloat phone={shop.whatsapp} product={p.name} />}
    </main>
  );
}
