// Connexion d'un agent IA (Claude, ou toute IA compatible MCP) à la boutique.
//  • MCP (Streamable HTTP, JSON-RPC) : https://<site>/api/agent/<clé>  ou  /api/agent + en-tête « Authorization: Bearer <clé> »
//  • HTTP simple (autres IA, n8n, Make…) : POST {"tool": "commandes", "args": {...}} ; GET pour la liste des outils
// La clé est vérifiée dans Supabase (agent_call) : lecture seule ou lecture + actions, révocable, chaque appel est journalisé.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { AGENT_TOOLS, ERR_FR } from '@/lib/agentTools';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://felosvhunbxazyqlgcex.supabase.co';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_B6ENo619L-sPaBFgXOqbag_LsGFNqLu';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, mcp-session-id, mcp-protocol-version', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, DELETE' };
const json = (b: any, status = 200) => NextResponse.json(b, { status, headers: CORS });

function keyOf(req: Request, params: { key?: string[] }) {
  const h = req.headers.get('authorization') || ''; if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return (params.key || [])[0] || '';
}
async function call(key: string, tool: string, args: any) {
  const db = createClient(URL_, KEY, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('agent_call', { p_key: key, p_tool: tool, p_args: args || {} });
  if (error) return { error: 'SERVER_ERROR', message: 'Erreur du serveur. Réessayez.' };
  if (data && typeof data === 'object' && !Array.isArray(data) && (data as any).error) { const c = String((data as any).error); return { error: c, message: ERR_FR[c] || c }; }
  return { data };
}

async function rpc(msg: any, key: string) {
  const id = msg.id ?? null; const m = msg.method;
  if (m === 'initialize') {
    const who = await call(key, 'boutique', {});
    if (who.error === 'BAD_KEY') return { jsonrpc: '2.0', id, error: { code: -32001, message: ERR_FR.BAD_KEY } };
    return { jsonrpc: '2.0', id, result: { protocolVersion: msg.params?.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'zelvo-boutique', title: 'Zelvo · ' + ((who as any).data?.boutique || 'boutique'), version: '1.0.0' },
      instructions: 'Outils de la boutique e-commerce (paiement à la livraison, Mali, montants en FCFA). Appelez « boutique » d’abord. Les outils marqués ACTION modifient des données réelles : demandez toujours l’accord du vendeur avant.' } };
  }
  if (m === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (m === 'tools/list') {
    const who = await call(key, 'boutique', {}); const write = (who as any).data?.acces === 'actions';
    return { jsonrpc: '2.0', id, result: { tools: AGENT_TOOLS.filter((t) => write || !t.action).map(({ name, description, inputSchema, action }) => ({ name, description, inputSchema, annotations: { readOnlyHint: !action, destructiveHint: !!action } })) } };
  }
  if (m === 'tools/call') {
    const name = String(msg.params?.name || ''); if (!AGENT_TOOLS.some((t) => t.name === name)) return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Outil inconnu : ' + name } };
    const r = await call(key, name, msg.params?.arguments || {});
    return { jsonrpc: '2.0', id, result: r.error ? { content: [{ type: 'text', text: r.message }], isError: true } : { content: [{ type: 'text', text: JSON.stringify(r.data, null, 2) }], structuredContent: Array.isArray(r.data) ? { items: r.data } : r.data } };
  }
  if (typeof m === 'string' && m.startsWith('notifications/')) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Méthode non prise en charge : ' + m } };
}

async function OPTIONS_() { return new NextResponse(null, { status: 204, headers: CORS }); }

async function GET_(req: Request, { params }: { params: { key?: string[] } }) {
  const key = keyOf(req, params);
  if ((req.headers.get('accept') || '').includes('text/event-stream')) return new NextResponse(null, { status: 405, headers: CORS });
  return json({ nom: 'Zelvo · connexion agent IA', mcp: 'POST JSON-RPC sur cette adresse', http: 'POST {"tool": "<nom>", "args": {...}}', cle: key ? 'fournie' : 'manquante', outils: AGENT_TOOLS.map((t) => ({ nom: t.name, action: !!t.action, description: t.description, parametres: t.inputSchema })) });
}

async function POST_(req: Request, { params }: { params: { key?: string[] } }) {
  const key = keyOf(req, params);
  if (!key) return json({ error: 'BAD_KEY', message: 'Clé manquante.' }, 401);
  const body = await req.json().catch(() => null);
  if (!body) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } }, 400);
  // HTTP simple
  if (!Array.isArray(body) && body.tool) {
    const r = await call(key, String(body.tool), body.args || {});
    return json(r.error ? r : { ok: true, data: r.data }, r.error === 'BAD_KEY' ? 401 : r.error ? 400 : 200);
  }
  // MCP (JSON-RPC, un message ou un lot)
  if (Array.isArray(body)) { const out = (await Promise.all(body.map((m) => rpc(m, key)))).filter(Boolean); return out.length ? json(out) : new NextResponse(null, { status: 202, headers: CORS }); }
  const out = await rpc(body, key);
  return out ? json(out) : new NextResponse(null, { status: 202, headers: CORS });
}

async function DELETE_() { return new NextResponse(null, { status: 204, headers: CORS }); }

export const agentHandlers = { OPTIONS: OPTIONS_, GET: GET_, POST: POST_, DELETE: DELETE_ };
