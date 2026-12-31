/**
 * BPM - Escrime - Barème d'une épreuve artistique, tel que le moteur le rend
 * Licensed under GPL-3.0
 */
import type { ArtisticProfileDTO, ArtisticStateDTO } from '../../hooks/useArtisticState';

/**
 * Barème de l'épreuve : celui d'un règlement générique est rendu avec l'état (docs/adr/0125 § 5),
 * celui d'un profil publié se lit dans la liste des profils.
 */
export const profileOf = (
  state: ArtisticStateDTO | null,
  profiles: readonly ArtisticProfileDTO[]
): ArtisticProfileDTO | undefined =>
  state?.profile?.definition ?? profiles.find(p => p.id === state?.profile?.profileId);
