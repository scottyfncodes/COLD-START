// How sharp a picture this machine can keep up with. Fed the length of every frame of play, it answers with
// a new scale when the pace calls for a smaller picture, and otherwise with null. It only ever goes down, so
// the picture never flickers between two sizes.
export const SHARP = [1, 0.8, 0.64];
const FRAMES = 50, SPAN_MS = 2500, FEWEST = 3;    // judged on fifty frames, or as many as fit in the span
// thirty frames a second is a steady pace, not a slow one: it is what a phone saving its battery allows
const SLOW_MS = 36, CRAWL_MS = 100;

export function createPace() {
  let sharp = 0, span = 0, frames = [];
  return function pace(ms) {
    if (sharp === SHARP.length - 1) return null;
    frames.push(ms); span += ms;
    if (frames.length < FRAMES && (span < SPAN_MS || frames.length < FEWEST)) return null;
    // the middle frame, so one long stall (a shader being built, a machine waking up) is not taken for the pace
    const typical = frames.sort((a, b) => a - b)[frames.length >> 1];
    frames = []; span = 0;
    if (typical <= SLOW_MS) return null;
    sharp = typical > CRAWL_MS ? SHARP.length - 1 : sharp + 1;      // at a crawl there is no time to go step by step
    return SHARP[sharp];
  };
}

// How much time the game plays for a frame. After a lone stall it is a tenth of a second at most, so nothing
// lands on a player who could not see it coming. Where the frame before was as long, that is simply the pace,
// and the time is played in full: the game does not run slow, and answers a control when it is pressed.
const STALL_S = 0.1, LONGEST_S = 0.25;

export function createStride() {
  let before = 0;
  return function stride(ms) {
    const s = ms / 1000, most = Math.max(STALL_S, Math.min(LONGEST_S, before));
    before = s;
    return Math.min(s, most);
  };
}
