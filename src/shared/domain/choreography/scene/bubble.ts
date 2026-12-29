/**
 * BPM - Escrime - Texte d'une bulle de dialogue (docs/adr/0123) : découpé en lignes, pur.
 * Licensed under GPL-3.0
 */
export const BUBBLE_LINE_CHARS = 24;
export const BUBBLE_MAX_LINES = 4;

/** Lignes d'au plus `BUBBLE_LINE_CHARS` caractères ; le surplus est coupé et marqué « … » */
export function bubbleLines(text: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ').flatMap(w => w.split('\n'))) {
    if (!word) continue;
    let rest = word;
    if (line && line.length + 1 + rest.length <= BUBBLE_LINE_CHARS) {
      line += ` ${rest}`;
      continue;
    }
    if (line) lines.push(line);
    while (rest.length > BUBBLE_LINE_CHARS) {
      lines.push(rest.slice(0, BUBBLE_LINE_CHARS));
      rest = rest.slice(BUBBLE_LINE_CHARS);
    }
    line = rest;
  }
  if (line) lines.push(line);
  if (lines.length <= BUBBLE_MAX_LINES) return lines;
  const kept = lines.slice(0, BUBBLE_MAX_LINES);
  kept[BUBBLE_MAX_LINES - 1] = `${kept[BUBBLE_MAX_LINES - 1].slice(0, BUBBLE_LINE_CHARS - 1)}…`;
  return kept;
}
