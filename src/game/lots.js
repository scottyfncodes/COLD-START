// The next lease. Every lot is a real hole in the ground, seeded like any other; the terms are what
// makes one worth taking over another. A lease keeps the terms it was signed on.

export const TERMS = {
  standard: { name: 'Standard lease', pitch: 'Ordinary ground on ordinary terms.', bonus: 'No surprises', catch: 'Except the usual ones' },
  rich: { name: 'Rich seams', pitch: 'Somebody described this one as promising and then would not go back.', bonus: 'Far more ore', catch: 'Far more boulders. Depth pays a quarter less', extraOre: 1, extraBoulders: 1, depth: 0.75 },
  honeycomb: { name: 'Honeycomb', pitch: 'More hole than rock. Some would say the work is half done.', bonus: 'Caves all the way down: long drops, big plunges', catch: 'Ore royalties a quarter less', extraCaves: 1, royalty: 0.75 },
  winter: { name: 'Hard winter', pitch: 'The planet is in more of a hurry here. So, therefore, is the Bureau.', bonus: 'Depth pays half again', catch: 'The surface freezes twice as fast', depth: 1.5, cooling: 2 },
  night: { name: 'Night shift', pitch: 'The lamp allowance was spent on this form.', bonus: 'Ore royalties half again', catch: 'You see two thirds as far', royalty: 1.5, lamp: 0.66 },
};

export const termsOf = (state) => TERMS[state.terms] || TERMS.standard;
export const validTerms = (id) => (typeof id === 'string' && Object.hasOwn(TERMS, id) ? id : 'standard');

// Three lots to choose from: one ordinary, two not, never the same terms as the lease just handed back.
export function offerLots(random = Math.random, last = null) {
  const seed = () => Math.floor(random() * 0x7fffffff);
  const odd = Object.keys(TERMS).filter((id) => id !== 'standard' && id !== last);
  const first = odd.splice(Math.floor(random() * odd.length), 1)[0];
  const second = odd[Math.floor(random() * odd.length)];
  return ['standard', first, second].map((terms) => { const s = seed(); return { seed: s, terms, no: 100 + (s % 900) }; });
}
