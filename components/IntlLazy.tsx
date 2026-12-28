'use client';
import lazy from 'next/dynamic';
// Formulaire des autres pays : téléchargé seulement quand il s'affiche, jamais pour un client du Mali.
const Form: any = lazy(() => import('./IntlOrderForm'), { loading: () => <p className="muted">Chargement…</p> });
export default function IntlLazy(p: any) { return <Form {...p} />; }
