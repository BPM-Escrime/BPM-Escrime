/**
 * BPM - Escrime - Règlements artistiques : lignes rendues par le contrat (docs/adr/0125 § 6)
 * Licensed under GPL-3.0
 */
import type { RulesMode, RulesProfile } from '../domain/artistic/rules';

export interface RulesProfileSummary {
  id: string;
  name: string;
  season: string;
  mode: RulesMode;
  /** Officiel livré avec BPM : ni modifiable ni supprimable, sans révision ni date */
  builtin: boolean;
  /** L'application sait le noter de bout en bout : proposé à la création d'une épreuve */
  scorable: boolean;
  revision: number | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface RulesProfileRecord extends Omit<RulesProfileSummary, 'scorable'> {
  document: RulesProfile;
}
