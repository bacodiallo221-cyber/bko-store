'use client';
import { useEffect } from 'react';
import { sb } from '@/lib/supabase';
import { Login } from '@/components/admin/Admin';

// Porte d'entrée unique : vendeur, livreur ou closeur.
export default function Connexion() {
  useEffect(() => { sb().auth.getSession().then(({ data }: any) => { if (data.session && !data.session.user?.is_anonymous) location.replace('/admin'); }); }, []);
  return <Login after="/admin" />;
}
