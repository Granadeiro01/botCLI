// Deterministic bot-name → color mapping. Same name always gets the same color.

const PALETTE = [
  "#e57373", // red
  "#f06292", // pink
  "#ba68c8", // purple
  "#7986cb", // indigo
  "#4fc3f7", // light blue
  "#4db6ac", // teal
  "#aed581", // light green
  "#ffb74d", // orange
];

export function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PALETTE[h % PALETTE.length];
}
