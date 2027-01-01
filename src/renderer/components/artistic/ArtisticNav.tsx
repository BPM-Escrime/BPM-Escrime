/**
 * BPM - Escrime - Barre d'onglets d'une épreuve artistique (docs/adr/0127 § 1) : étape et
 * registre des phases sportives (palette de commandes, raccourcis), sans les étapes sportives.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useMemo } from 'react';
import { Lock, Link2, ListOrdered, Play, ScrollText, Settings, Trophy, Users } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { PhaseStep, type PhaseItem } from '../competition/PhaseStep';
import { registerPhases } from '../competition/phaseRegistry';
import { nextBlockedReason, phaseStepStates } from '../competition/phaseStepper';
import { usePhaseShortcuts } from '../competition/usePhaseShortcuts';

export type ArtisticTab =
  'competition' | 'participants' | 'order' | 'pairing' | 'conduct' | 'results' | 'journal';

const TABS = [
  { id: 'competition', icon: Settings },
  { id: 'participants', icon: Users },
  { id: 'order', icon: ListOrdered, needsPerformance: true },
  { id: 'pairing', icon: Link2 },
  { id: 'conduct', icon: Play, needsPerformance: true },
  { id: 'results', icon: Trophy },
  { id: 'journal', icon: ScrollText },
] as const;

const ArtisticNav: React.FC<{
  title: string;
  current: ArtisticTab;
  hasPerformances: boolean;
  onSelect: (tab: ArtisticTab) => void;
}> = ({ title, current, hasPerformances, onSelect }) => {
  const { t } = useTranslation();
  const tabs: PhaseItem[] = useMemo(
    () =>
      TABS.map(tab => {
        const disabled = 'needsPerformance' in tab && !hasPerformances;
        return {
          id: tab.id,
          label: t(`artistic.tab_${tab.id}`),
          icon: tab.icon,
          disabled,
          ...(disabled ? { title: t('artistic.tab_needs_performance') } : {}),
          // Onglets libres, pas un flux : jamais « fait »
          isSupplementary: true,
        };
      }),
    [hasPerformances, t]
  );
  const select = (id: string) => onSelect(id as ArtisticTab);
  usePhaseShortcuts(tabs, current, select);
  useEffect(
    () =>
      registerPhases({
        phases: tabs,
        currentId: current,
        select: id => onSelect(id as ArtisticTab),
      }),
    [tabs, current, onSelect]
  );
  const states = phaseStepStates(tabs, current);
  const blocked = nextBlockedReason(tabs, current);
  return (
    <>
      <div className="phase-nav" role="navigation" aria-label={title}>
        {tabs.map((tab, index) => (
          <React.Fragment key={tab.id}>
            <PhaseStep
              phase={tab}
              state={states[index]}
              active={current === tab.id}
              highlighted={false}
              shortcut={`Control+${index + 1}`}
              onSelect={() => select(tab.id)}
              t={t}
            />
            {index < tabs.length - 1 && <div className="phase-step-connector" />}
          </React.Fragment>
        ))}
      </div>
      {blocked && (
        <div className="phase-nav-reason" role="status">
          <Lock size={13} aria-hidden="true" /> <strong>{blocked.label}</strong> : {blocked.reason}
        </div>
      )}
    </>
  );
};

export default ArtisticNav;
