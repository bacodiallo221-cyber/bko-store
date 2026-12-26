// Thèmes de la vitrine. « classique » garde l'habillage d'origine (avec le bouton clair/sombre).
// Les autres fixent un rendu complet : fond, cartes, texte, couleur, polices et forme des coins.
export type Theme = {
  id: string; name: string; hint: string; dark?: boolean; round?: boolean;
  bg: string; surface: string; surface2: string; fg: string; muted: string; line: string; accent: string;
  display: string; body: string; font?: string; // font = familles Google Fonts à charger
};

export const THEMES: Theme[] = [
  { id: 'classique', name: 'Classique', hint: 'Vert nuit et or, clair ou sombre au choix du client', bg: '#F5F7F4', surface: '#FFFFFF', surface2: '#E9EEE8', fg: '#0B1A14', muted: '#55635B', line: '#DBE2DA', accent: '#169B45', display: 'Red Hat Display', body: 'Red Hat Text' },
  { id: 'bogolan', name: 'Bogolan', hint: 'Terre, ocre et brun, inspiré du tissu malien', round: true, bg: '#F3EADF', surface: '#FBF6EE', surface2: '#EADCC8', fg: '#2B1D12', muted: '#6E5A48', line: '#DDCBB4', accent: '#8A4A1F', display: 'Fraunces', body: 'Red Hat Text', font: 'Fraunces:wght@600;700' },
  { id: 'sable', name: 'Sable', hint: 'Beige chaud et terracotta, élégant', round: true, bg: '#F8F2E9', surface: '#FFFFFF', surface2: '#EFE5D6', fg: '#24190F', muted: '#6F6152', line: '#E5D8C5', accent: '#C2562B', display: 'Playfair Display', body: 'Red Hat Text', font: 'Playfair+Display:wght@600;700' },
  { id: 'ocean', name: 'Océan', hint: 'Bleu frais, net et rassurant', round: true, bg: '#F2F7FB', surface: '#FFFFFF', surface2: '#E1ECF6', fg: '#0D1B2A', muted: '#51627A', line: '#D3E1EE', accent: '#1D63C9', display: 'Sora', body: 'Red Hat Text', font: 'Sora:wght@600;700' },
  { id: 'menthe', name: 'Menthe', hint: 'Vert doux, très lisible', round: true, bg: '#F1F8F3', surface: '#FFFFFF', surface2: '#DFF0E4', fg: '#10261A', muted: '#4D6656', line: '#D0E5D6', accent: '#169B45', display: 'Outfit', body: 'Red Hat Text', font: 'Outfit:wght@600;700' },
  { id: 'rose', name: 'Rose', hint: 'Beauté, mode, cosmétiques', round: true, bg: '#FFF5F7', surface: '#FFFFFF', surface2: '#FCE4EA', fg: '#2A1017', muted: '#7A5560', line: '#F4D3DC', accent: '#D63B6E', display: 'Poppins', body: 'Poppins', font: 'Poppins:wght@400;500;600;700' },
  { id: 'lavande', name: 'Lavande', hint: 'Violet doux, moderne', round: true, bg: '#F6F4FD', surface: '#FFFFFF', surface2: '#E9E4FA', fg: '#1C1433', muted: '#5F5778', line: '#DDD6F3', accent: '#6B3FC4', display: 'Outfit', body: 'Red Hat Text', font: 'Outfit:wght@600;700' },
  { id: 'soleil', name: 'Soleil', hint: 'Jaune et orange, énergique', round: true, bg: '#FFF8E6', surface: '#FFFFFF', surface2: '#FDEBC0', fg: '#221A0A', muted: '#6F5F3A', line: '#F2DFAE', accent: '#D97A00', display: 'Poppins', body: 'Red Hat Text', font: 'Poppins:wght@600;700' },
  { id: 'corail', name: 'Corail', hint: 'Vif et chaleureux, idéal pour les promos', round: true, bg: '#FFF6F1', surface: '#FFFFFF', surface2: '#FDE3D7', fg: '#2B130B', muted: '#78584B', line: '#F5D5C7', accent: '#E6492B', display: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', font: 'Plus+Jakarta+Sans:wght@400;500;600;700' },
  { id: 'foret', name: 'Forêt', hint: 'Vert profond, naturel', round: true, bg: '#EEF3EE', surface: '#FAFCFA', surface2: '#DCE7DC', fg: '#122016', muted: '#506352', line: '#CCDBCD', accent: '#1F6F43', display: 'Fraunces', body: 'DM Sans', font: 'Fraunces:wght@600;700&family=DM+Sans:wght@400;500;600;700' },
  { id: 'neige', name: 'Neige', hint: 'Blanc pur et noir, minimaliste', round: true, bg: '#FFFFFF', surface: '#FFFFFF', surface2: '#F2F2F2', fg: '#111111', muted: '#666666', line: '#E6E6E6', accent: '#111111', display: 'Manrope', body: 'Manrope', font: 'Manrope:wght@400;500;600;700;800' },
  { id: 'minuit', name: 'Minuit', hint: 'Sombre bleu nuit, high-tech', dark: true, round: true, bg: '#0E1320', surface: '#161D2E', surface2: '#1F2840', fg: '#EEF2FA', muted: '#9AA6BF', line: '#2A3450', accent: '#4F8BFF', display: 'Sora', body: 'Red Hat Text', font: 'Sora:wght@600;700' },
  { id: 'luxe', name: 'Luxe', hint: 'Noir et or, montres, parfums, bijoux', dark: true, round: true, bg: '#0B0B0B', surface: '#151515', surface2: '#202020', fg: '#F4EFE6', muted: '#A9A193', line: '#2E2B26', accent: '#C9A227', display: 'Playfair Display', body: 'Red Hat Text', font: 'Playfair+Display:wght@600;700' },
  { id: 'neon', name: 'Néon', hint: 'Sombre avec vert lumineux, gadgets et électronique', dark: true, bg: '#0A0F0D', surface: '#121A16', surface2: '#1A251F', fg: '#EAF5EE', muted: '#93A89B', line: '#23332A', accent: '#2FD67E', display: 'Red Hat Display', body: 'Red Hat Text' },
  { id: 'indigo', name: 'Indigo', hint: 'Bleu des teinturières dogon, profond et noble', round: true, bg: '#F4F5FB', surface: '#FFFFFF', surface2: '#E5E8F5', fg: '#11152E', muted: '#575D7D', line: '#D9DDEE', accent: '#2C3E9E', display: 'Syne', body: 'Red Hat Text', font: 'Syne:wght@600;700;800' },
  { id: 'kola', name: 'Kola', hint: 'Rouge de la noix de cola, chaleureux', round: true, bg: '#FBF5F4', surface: '#FFFFFF', surface2: '#F3E3E1', fg: '#2A0F12', muted: '#75565A', line: '#EAD5D3', accent: '#9B2335', display: 'DM Serif Display', body: 'Red Hat Text', font: 'DM+Serif+Display' },
  { id: 'harmattan', name: 'Harmattan', hint: 'Sable gris et cuivre, calme et chic', round: true, bg: '#F3F2EF', surface: '#FFFFFF', surface2: '#E6E3DD', fg: '#22201C', muted: '#68645B', line: '#DAD6CD', accent: '#A85F32', display: 'Marcellus', body: 'Red Hat Text', font: 'Marcellus' },
  { id: 'fleuve', name: 'Fleuve', hint: 'Le Niger la nuit, bleu-vert et lumière', dark: true, round: true, bg: '#061A1E', surface: '#0D272C', surface2: '#15363C', fg: '#E9F5F4', muted: '#93B0B0', line: '#1F444A', accent: '#2FC4B2', display: 'Urbanist', body: 'Red Hat Text', font: 'Urbanist:wght@600;700;800' },
  { id: 'ardoise', name: 'Ardoise', hint: 'Gris anthracite et jaune, sobre', dark: true, round: true, bg: '#1A1D21', surface: '#23272D', surface2: '#2D323A', fg: '#F1F3F5', muted: '#A3AAB3', line: '#363C45', accent: '#F2C94C', display: 'Manrope', body: 'Manrope', font: 'Manrope:wght@400;500;600;700;800' },
];

const STATUS_LIGHT = '--ok:#127A45;--ok-bg:#DCF2E5;--warn:#8A5A00;--warn-bg:#FAEBC9;--bad:#C2400F;--bad-bg:#FBE0D5;--info:#0B6F86;--info-bg:#D7F0F6;--ship:#8A5A00;--ship-bg:#FAEBC9;--wa:#1C9B55;--shadow:#0C0C0E;';
const STATUS_DARK = '--ok:#2FD67E;--ok-bg:#10301F;--warn:#FFB21E;--warn-bg:#33270A;--bad:#FF6A36;--bad-bg:#3A1A10;--info:#58D8F5;--info-bg:#0F2C33;--ship:#FFB21E;--ship-bg:#33270A;--wa:#1FA65C;--shadow:#000;';

export const themeOf = (id?: string | null) => THEMES.find((t) => t.id === id) || THEMES[0];

// Texte lisible sur la couleur d'accent (blanc ou presque noir).
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return L > 0.6 ? '#0C0C0E' : '#FFFFFF';
}

// CSS du thème. Le sélecteur répété passe devant les règles clair/sombre de globals.css.
export function themeCss(t: Theme, accent: string) {
  const R = ':root:root:root:root';
  const ink = inkOn(accent);
  if (t.id === 'classique') return `${R}{--brand:${accent};--brand-t:${accent};--brand-ink:${ink};--cta:${accent};--cta-ink:${ink}}`;
  const st = t.dark ? 'dark' : 'light';
  let css = `${R}{--bg:${t.bg};--surface:${t.surface};--surface-2:${t.surface2};--fg:${t.fg};--muted:${t.muted};--line:${t.line};`
    + `--brand:${accent};--brand-t:${accent};--brand-ink:${ink};--cta:${accent};--cta-ink:${ink};`
    + (t.dark ? STATUS_DARK : STATUS_LIGHT)
    + `--font-display:'Zv Icones','${t.display}',system-ui,sans-serif;--font-body:'Zv Icones','${t.body}',system-ui,-apple-system,'Segoe UI',sans-serif;color-scheme:${st}}`
    + `body{background:${t.bg};color:${t.fg}}`
    + `.z-tx h1 em{color:#fff;text-shadow:0 2px 18px rgba(0,0,0,.35)}`;
  if (t.id === 'luxe') css += `${R}{--night:#15110A;--night-2:#2C2312}`;
  if (t.round) css += `.card,.pic,.pp .pic,.thumbs img,.trust,.btn,.empty,.help,.info-line,.offer,.consent,.z-hero,.z-cat,.cardx{border-radius:14px}`
    + `.btn,.z-add,.pc-quick,.bar2-wa,.mk-pick summary,.theme-btn{border-radius:12px}.pc-img{border-radius:14px}.z-chips button{border-radius:999px}.tag,.pc-tags .tag{border-radius:999px}.mark{border-radius:8px}.shoplogo{border-radius:10px}`
    + `.ck{border:1px solid var(--line);border-radius:20px;box-shadow:0 14px 40px -24px rgba(0,0,0,.35)}`;
  return css;
}

export const themeFontHref = (t: Theme) => t.font ? `https://fonts.googleapis.com/css2?family=${t.font}&display=swap` : null;

// Toutes les polices des thèmes, pour les aperçus dans les réglages.
export const ALL_THEME_FONTS = 'https://fonts.googleapis.com/css2?' + Array.from(new Set(THEMES.flatMap((t) => (t.font || '').split('&family=')).filter(Boolean))).map((f) => 'family=' + f).join('&') + '&display=swap';
