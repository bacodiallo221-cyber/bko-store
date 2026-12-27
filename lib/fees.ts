// Livraison payée par le client selon l'offre : { "1": 2000, "2": 1000 }. Quantité sans prix : celui de l'offre juste en dessous, sinon le prix unique.
export type Fees = Record<string, number> | null | undefined;
export const feeAt = (fees: Fees, q: number, base: number) => {
  const k = Object.keys(fees || {}).map(Number).filter((x) => x > 0 && x <= q).sort((a, b) => b - a)[0]; return k ? Number((fees as any)[k]) || 0 : base;
};
