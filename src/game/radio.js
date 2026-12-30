// When the radio speaks. A direction is only a direction while it can still be followed, so what matters now
// cuts in; everything else is said promptly or is kept for the camp, where there is time to listen.
// The Log has every line whatever happens here. What to say is story.js; this is only when.

export const RADIO = {
  patience_s: 12,          // how old small talk can be and still be said underground
  held: 3,                 // how many lines wait for the camp; older ones are left to the Log
  gap_s: 0.6,
  seconds: (text) => Math.min(9, 3.2 + text.length * 0.045),
};

export function createRadio() {
  let queue = [], now = null, left = 0, gap = 0, was = null;
  const urgent = (l) => !!l.entry.urgent;
  const speak = (line) => { queue = queue.filter((l) => l !== line); now = line; left = RADIO.seconds(line.entry.text); };
  const unheard = () => left > RADIO.seconds(now.entry.text) / 2;      // cut off before most of it was said
  const finish = () => { now = null; gap = RADIO.gap_s; };

  return {
    missed: 0,                                        // lines only the Log has, since it was last opened
    say(entry) { queue.push({ entry, age: 0 }); },
    skip() { if (now) finish(); },
    clear() { queue = []; now = null; left = gap = 0; was = null; this.missed = 0; },
    // place: 'dig', 'camp', or null where nobody can hear it. Returns the entry on the air, or null.
    step(dt, place) {
      if (!place) { if (now) { if (unheard()) queue.unshift(now); now = null; } was = null; return null; }
      // back down the hole: what the camp did not get round to is in the Log
      if (was === 'camp' && place === 'dig') { const n = queue.length; queue = queue.filter((l) => urgent(l) || l.age <= RADIO.patience_s); this.missed += n - queue.length; }
      was = place;
      for (const l of queue) l.age += dt;
      const waiting = queue.filter((l) => !urgent(l) && l.age > RADIO.patience_s);
      for (const l of waiting.slice(0, Math.max(0, waiting.length - RADIO.held))) { queue.splice(queue.indexOf(l), 1); this.missed++; }

      if (now) {
        const cutIn = place === 'dig' && !urgent(now) && queue.find(urgent);
        if (cutIn) { const cut = now; if (unheard()) { cut.age = Infinity; queue.unshift(cut); } speak(cutIn); return now.entry; }
        left -= dt;
        if (left <= 0) finish();
        return now ? now.entry : null;
      }
      if (gap > 0) { gap -= dt; return null; }
      if (dt <= 0) return null;
      const next = queue.find(urgent) || (place === 'camp' ? queue[0] : queue.find((l) => l.age <= RADIO.patience_s));
      if (next) speak(next);
      return now ? now.entry : null;
    },
  };
}
