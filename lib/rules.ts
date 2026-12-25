// Règles de vente par pays : rien n'est figé. Le Mali sert de point de départ, chaque pays a les siennes.
import { sb } from '@/lib/supabase';

export type Rule = { goal: number; safe: number; cpa: number; refus: number; test_max: number; supply: number | null; channels: string[]; organic: boolean; sourcing: 'local' | 'import'; note: string };
export const CHANNELS = ['TikTok', 'Facebook', 'Instagram', 'WhatsApp', 'Snapchat', 'YouTube', 'Google', 'Boutique physique'];
export const BASE_RULE: Rule = { goal: 7000, safe: 2500, cpa: 2500, refus: 20, test_max: 30000, supply: null, channels: ['TikTok', 'Facebook'], organic: true, sourcing: 'local', note: '' };
export type Rules = Record<string, Partial<Rule>>;
export const ruleOf = (rules: Rules, code: string): Rule => {
  const r = { ...BASE_RULE, ...(rules[code] || {}) } as Rule; return { ...r, safe: Math.min(r.safe, r.goal) };
};
// Absence de la table (script Supabase pas encore lancé) : on garde les valeurs de départ, rien ne casse.
export async function loadRules(shopId: string): Promise<Rules> {
  const { data } = await sb().from('market_rules').select('country,data').eq('shop_id', shopId);
  return Object.fromEntries((data || []).map((x: any) => [x.country, x.data || {}]));
}
export const saveRule = (shopId: string, code: string, patch: Partial<Rule>) => sb().rpc('save_market_rule', { p_shop: shopId, p_country: code, p_data: patch });
