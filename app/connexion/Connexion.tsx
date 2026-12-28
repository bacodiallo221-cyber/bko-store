'use client';
import { useEffect, useState } from 'react';
import { sb } from '@/lib/supabase';
import { Login, TeamGate } from '@/components/admin/Admin';

// Porte d'entrée unique : vendeur, livreur ou closeur. Une personne déjà connectée retrouve son espace.
export default function Connexion() {
  const [team, setTeam] = useState(false);
  useEffect(() => { sb().auth.getSession().then(({ data }: any) => { if (!data.session) return; if (data.session.user?.is_anonymous) setTeam(true); else location.replace('/admin'); }); }, []);
  return team ? <TeamGate after="/admin" /> : <Login after="/admin" />;
}
