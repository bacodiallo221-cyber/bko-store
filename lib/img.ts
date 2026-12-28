// Photo « -hd » : l'originale très nette (zoom, ordinateur) et sa copie « -hd-m » de 1 320 px, aussi nette qu'un écran de téléphone peut l'afficher.
export const mob = (u: string) => (/-hd\.(webp|jpg)$/i.test(u || '') ? u.replace(/-hd\.(webp|jpg)$/i, '-hd-m.$1') : u);
export const sharp = (u: string, sizes = '(max-width: 760px) 100vw, 680px') => (mob(u) === u ? { src: u } : { src: mob(u), srcSet: mob(u) + ' 1320w, ' + u + ' 2048w', sizes });
