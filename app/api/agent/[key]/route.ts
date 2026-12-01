// Connexion d'un agent IA avec la clé dans l'adresse : /api/agent/<clé> (voir lib/agentServer.ts).
import { agentHandlers as h } from '@/lib/agentServer';
export const dynamic = 'force-dynamic';
export const OPTIONS = h.OPTIONS;
export const DELETE = h.DELETE;
export const GET = (req: Request, { params }: { params: { key: string } }) => h.GET(req, { params: { key: [params.key] } });
export const POST = (req: Request, { params }: { params: { key: string } }) => h.POST(req, { params: { key: [params.key] } });
