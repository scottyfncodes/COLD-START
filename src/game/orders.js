// Bureau purchase orders: a standing buyer for what the furnace makes. One order is open at a
// time; filling it pays funding and issues the next, a little larger. This is what the camp is
// for once the dig no longer needs every ingot, and before then it is a choice: the drill, or cash.

import { RESOURCE_NAMES } from './economy.js';

export const ORDER_RATES = { steel: 28, copperBar: 40 };      // funding per ingot, before the completion bonus
const MAX_QTY = 24;

// The open order, derived from the lease and how many have been filled: no state beyond the count.
export function currentOrder(state) {
  if (!state.built.furnace) return null;
  const n = state.orders;
  // Copper is only asked for once the dig can reach it; after that the Bureau alternates, by lease.
  const copperOpen = state.tool >= 2;
  const item = copperOpen && (n + state.seed) % 2 === 1 ? 'copperBar' : 'steel';
  const qty = Math.min(MAX_QTY, 3 + n);
  const pay = qty * ORDER_RATES[item] + 20 * Math.min(n, 10);
  return { n: n + 1, item, qty, pay, name: RESOURCE_NAMES[item] };
}

export const canFill = (state) => {
  const o = currentOrder(state);
  return !!o && state.stores[o.item] >= o.qty;
};

// Ships the open order from the stores. Returns the order that was filled, or null.
export function fillOrder(state) {
  const o = currentOrder(state);
  if (!o || state.stores[o.item] < o.qty) return null;
  state.stores[o.item] -= o.qty;
  state.funding += o.pay;
  state.orders++;
  return o;
}
