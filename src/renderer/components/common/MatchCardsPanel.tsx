/**
 * BPM - Escrime - Cartons d'un match individuel et leur annulation (docs/adr/0104 § 1)
 * Annulation par le Directoire technique (cancelMatchCard) ; le noir s'annule par la
 * réintégration du tireur. Rien d'affiché sans carton ni hors moteur.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useBpmClient } from '../../api/BpmClientContext';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { Button } from './Button';
import { CardIcon } from './CardIcon';
import { Icon } from './Icon';

interface Row {
  id: string;
  fencerId: string;
  cardType: string;
  cardGroup: number | null;
}

interface MatchCardsPanelProps {
  competitionId: string;
  /** Identifiant du match : un match de tableau saisi à distance est sous l'id composite */
  matchId: string;
  fencers: ReadonlyArray<{ id: string; name: string } | null>;
}

export const MatchCardsPanel: React.FC<MatchCardsPanelProps> = ({
  competitionId,
  matchId,
  fencers,
}) => {
  const client = useBpmClient();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [cards, setCards] = useState<Row[]>([]);

  const load = useCallback(async () => {
    try {
      const own = await client.query('getMatchCards', {
        matchId: `${competitionId}-${matchId}`,
      });
      setCards(own.length > 0 ? own : await client.query('getMatchCards', { matchId }));
    } catch {
      setCards([]);
    }
  }, [client, competitionId, matchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const cancel = async (cardId: string) => {
    try {
      await client.call('cancelMatchCard', { competitionId, matchId, cardId });
    } catch (e) {
      showToast(t('matchCards.failed', { message: (e as Error).message }), 'error');
    }
    await load();
  };

  if (!cards || cards.length === 0) return null;
  return (
    <ul className="match-cards" aria-label={t('matchCards.title')}>
      {cards.map(card => (
        <li key={card.id}>
          <CardIcon type={card.cardType.replace('p-', '')} />
          {card.cardType.startsWith('p-') ? ' P ' : ' '}
          {fencers.find(f => f?.id === card.fencerId)?.name} —{' '}
          {card.cardGroup
            ? t('matchCards.group', { group: card.cardGroup })
            : t('matchCards.to_complete')}
          {card.cardType !== 'black' && (
            <Button aria-label={t('matchCards.cancel')} onClick={() => void cancel(card.id)}>
              <Icon icon={X} />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
};

export default MatchCardsPanel;
