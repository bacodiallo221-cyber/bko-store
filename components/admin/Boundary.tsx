'use client';
import { Component, type ReactNode } from 'react';

// Si une partie de l'espace vendeur plante, seule cette partie affiche l'erreur : le menu reste utilisable.
export default class Boundary extends Component<{ children: ReactNode; name: string }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error, info: any) {
    // Nouvelle version mise en ligne pendant que l'app était ouverte : on recharge une fois.
    if (/chunk|dynamically imported|Loading CSS/i.test(String(err?.name) + String(err?.message))) try { const t = Number(sessionStorage.getItem('zv-chunk') || 0); if (Date.now() - t > 30000) { sessionStorage.setItem('zv-chunk', String(Date.now())); location.reload(); return; } } catch { /* rien */ }
    try { console.error('[Zelvo] ' + this.props.name, err, info?.componentStack); } catch { /* rien */ } }
  render() {
    const e = this.state.err;
    if (!e) return this.props.children;
    return (
      <div className="zs-crash" role="alert">
        <b>Cette page a rencontré un problème.</b>
        <span>Envoyez une capture de ce cadre à votre assistant pour qu’il corrige.</span>
        <code>{this.props.name} · {String(e.message || e).slice(0, 300)}</code>
        <code>{String(e.stack || '').split('\n').slice(1, 4).join('\n').slice(0, 400)}</code>
        <button type="button" className="btn" onClick={() => this.setState({ err: null })}>Réessayer</button>
      </div>
    );
  }
}
