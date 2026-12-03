// World units are FEET. x runs along the 20' length, z runs across the 12' width,
// y is up. The block wall's interior face sits at z = 0; the room spans z = 0..W.
export const IN = 1 / 12;

const FRACTIONS = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };

/** 7.5 -> `7' 6"`, 0.71 -> `0' 8½"` (rounded to the nearest ¼"). */
export function fmtFtIn(ft) {
  const sign = ft < 0 ? '-' : '';
  const quarters = Math.round(Math.abs(ft) * 48);
  const feet = Math.floor(quarters / 48);
  const inches = (quarters - feet * 48) / 4;
  const whole = Math.floor(inches);
  const frac = FRACTIONS[inches - whole] ?? '';
  return `${sign}${feet}' ${whole}${frac}"`;
}

export function fmtIn(ft) {
  return `${Math.round(ft * 12 * 4) / 4}"`;
}

/** Small deterministic RNG so procedural details (climbing holds, speckles) are stable. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
