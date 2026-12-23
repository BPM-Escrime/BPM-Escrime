/** Côté d'un tireur dans le match saisi ; absent si le match ou le tireur est introuvable */
export function sideOfFencer(
  matches: ReadonlyArray<{
    id: string;
    fencerA?: { id: string } | null;
    fencerB?: { id: string } | null;
  }>,
  matchId: string,
  fencerId: string
): 'A' | 'B' | undefined {
  const match = matches.find(m => m.id === matchId);
  if (match?.fencerA?.id === fencerId) return 'A';
  return match?.fencerB?.id === fencerId ? 'B' : undefined;
}
