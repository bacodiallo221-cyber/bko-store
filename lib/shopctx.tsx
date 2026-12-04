'use client';
import { createContext, useContext } from 'react';
import { SHOP_SLUG, shopBase } from './supabase';

// Boutique affichée (BKO-STORE ou /b/<slug>) pour les composants côté navigateur.
const Ctx = createContext<{ slug: string; base: string }>({ slug: SHOP_SLUG, base: '' });
export function ShopProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  return <Ctx.Provider value={{ slug, base: shopBase(slug) }}>{children}</Ctx.Provider>;
}
export function useShop() { return useContext(Ctx); }
