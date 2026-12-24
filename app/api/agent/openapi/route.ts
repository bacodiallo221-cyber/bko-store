// Description OpenAPI de la connexion agent : pour les IA qui n'acceptent pas MCP (GPT personnalisés de ChatGPT,
// Gemini, n8n, Make, Zapier…). Une seule opération : appeler un outil avec la clé en « Bearer ».
import { NextResponse } from 'next/server';
import { AGENT_TOOLS } from '@/lib/agentTools';
export const dynamic = 'force-dynamic';
export function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const list = AGENT_TOOLS.map((t) => `- ${t.name}${t.action ? ' (action)' : ''} : ${t.description}`).join('\n');
  return NextResponse.json({
    openapi: '3.1.0',
    info: { title: 'Zelvo · boutique', version: '1.0.0', description: 'Gérer une boutique Zelvo (commandes, produits, offres, zones, équipe, réglages). Appelez d’abord l’outil « boutique ». Montrez au vendeur ce que vous allez faire avant toute action. N’inventez jamais d’avis clients.' },
    servers: [{ url: origin }],
    components: { securitySchemes: { cle: { type: 'http', scheme: 'bearer' } } },
    security: [{ cle: [] }],
    paths: {
      '/api/agent': {
        post: {
          operationId: 'outil', summary: 'Appeler un outil de la boutique',
          description: 'Outils disponibles :\n' + list,
          requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['tool'], properties: {
            tool: { type: 'string', enum: AGENT_TOOLS.map((t) => t.name) },
            args: { type: 'object', description: 'Paramètres de l’outil (voir la liste).', additionalProperties: true },
          } } } } },
          responses: { '200': { description: 'Résultat en JSON (ou { "error": … })', content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } } } },
        },
      },
    },
  }, { headers: { 'access-control-allow-origin': '*' } });
}
