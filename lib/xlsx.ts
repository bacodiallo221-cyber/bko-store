'use client';
// Lit un fichier Excel (ou CSV) dans le téléphone, sans l'envoyer nulle part. Rend les lignes de chaque feuille.
async function unzip(buf: ArrayBuffer) {
  const v = new DataView(buf), u = new Uint8Array(buf), out: Record<string, () => Promise<string>> = {}; let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('BAD_FILE');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true); const td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const m = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true); const name = td.decode(u.subarray(p + 46, p + 46 + nl));
    const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true); const d = u.slice(s, s + size);
    out[name] = async () => (m === 0 ? td.decode(d) : new Response(new Blob([d]).stream().pipeThrough(new (window as any).DecompressionStream('deflate-raw'))).text()); p += 46 + nl + xl + cl;
  }
  return out;
}
const xml = (t: string) => new DOMParser().parseFromString(t, 'application/xml'); const all = (n: Document | Element, t: string) => Array.from(n.getElementsByTagNameNS('*', t));
const text = (n: Element) => all(n, 't').filter((t) => (t.parentElement as Element)?.localName !== 'rPh').map((t) => t.textContent || '').join('');
export async function readFile(f: File): Promise<string[][][]> {
  if (f.size > 5e6) throw new Error('BAD_FILE'); const buf = await f.arrayBuffer();
  const sig = new Uint8Array(buf); if (!(sig[0] === 0x50 && sig[1] === 0x4b && sig[2] < 9)) { const t = new TextDecoder().decode(buf).replace(/^\ufeff/, ''); if (/[\u0000-\u0008]/.test(t.slice(0, 400))) throw new Error('BAD_FILE'); const sep = (t.match(/;/g) || []).length > (t.match(/\t/g) || []).length ? ';' : t.includes('\t') ? '\t' : ','; return [t.split(/\r?\n/).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '')))]; }
  const z = await unzip(buf); const ss = z['xl/sharedStrings.xml'] ? all(xml(await z['xl/sharedStrings.xml']()), 'si').map(text) : []; const out: string[][][] = [];
  for (const k of Object.keys(z).filter((x) => /^xl\/worksheets\/[^/]+\.xml$/.test(x)).sort()) {
    const rows: string[][] = [];
    for (const r of all(xml(await z[k]()), 'row')) { const o: string[] = []; let i = 0; for (const c of all(r, 'c')) { const ref = (c.getAttribute('r') || '').match(/^[A-Z]+/)?.[0]; if (ref) i = ref.split('').reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1; const t = c.getAttribute('t'), val = all(c, 'v')[0]?.textContent || ''; o[i] = t === 's' ? ss[Number(val)] || '' : t === 'inlineStr' ? text(c) : val; i++; } rows.push(Array.from(o, (x) => x || '')); }
    out.push(rows);
  }
  if (!out.length) throw new Error('BAD_FILE'); return out;
}
