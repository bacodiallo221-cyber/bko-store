// Connexion d'un agent IA avec l'en-tête « Authorization: Bearer <clé> » (voir lib/agentServer.ts).
import { agentHandlers as h } from '@/lib/agentServer';
export const dynamic = 'force-dynamic';
export const OPTIONS = h.OPTIONS;
export const DELETE = h.DELETE;
export const GET = (req: Request) => h.GET(req, { params: {} });
export const POST = (req: Request) => h.POST(req, { params: {} });
