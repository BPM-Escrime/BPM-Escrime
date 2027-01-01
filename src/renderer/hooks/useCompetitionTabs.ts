/**
 * BPM - Escrime - Compétitions et onglets ouverts : création, ouverture, import .bpm,
 * export, fermeture d'onglet, suppression. Extrait d'App.tsx (#1897).
 * Licensed under GPL-3.0
 */

import React, { useCallback, useRef } from 'react';
import { juryOfCount } from '../../shared/domain/artistic/participants';
import { Category, Gender, Weapon, type Competition } from '../../shared/types';
import { logger, LogCategory } from '@shared/services/logger';
import type { AppState, AppStateActions } from './useAppState';
import type { ToastType } from '../components/Toast';
import type { ConfirmOptions } from '../components/ConfirmDialog';
import type { FederalCreationPayload } from './useFederalImport';
import { applyFederalImport } from '../services/federalCreation';
import { translateStatic } from '../contexts/TranslationContext';
import { useBpmClient } from '../api/BpmClientContext';
import { loadCompetition } from '../api/competitionMapping';
import { useRemoteApi } from '../api/remoteApi';
import { saveCompetitionFile, useFilesApi } from '../api/filesApi';
import { usePlatform } from '../platform/PlatformContext';
import { DIRTY_CLOSE_MESSAGE } from './dirtyCloseMessage';
import { isClientStation } from '../components/app/ClientConnectionControl';

interface CompetitionTabsParams
  extends
    Pick<AppState, 'openCompetitions' | 'activeTabId' | 'currentCompetition'>,
    Pick<
      AppStateActions,
      | 'setCompetitions'
      | 'setOpenCompetitions'
      | 'setActiveTabId'
      | 'setCurrentCompetition'
      | 'setView'
      | 'setShowNewCompetitionModal'
    > {
  showToast: (message: string, type?: ToastType) => void;
  showActionableError: (baseKey: string, error: unknown) => void;
  runOperation: <T>(kind: 'export', task: () => Promise<T>) => Promise<T>;
  confirm: (messageOrOptions: string | ConfirmOptions) => Promise<boolean>;
}

/**
 * Rappel de la fenêtre de création (#2369) : données et import fédéral transmis tels quels
 * (formule proposée comprise), journée d'origine ajoutée ; `done` une fois la création finie
 */
export interface ArtisticCreationOptions {
  artisticProfileId?: string;
  artisticJury?: { count: number; presidentScores: boolean };
}

export const creationHandler =
  (
    create: (
      data: Partial<Competition>,
      imported?: FederalCreationPayload,
      options?: { dayId?: string } & ArtisticCreationOptions
    ) => Promise<void>,
    dayId: string | null,
    done: () => void
  ) =>
  (
    data: Partial<Competition>,
    imported?: FederalCreationPayload,
    extra?: ArtisticCreationOptions
  ): void => {
    const options = { ...(dayId ? { dayId } : {}), ...extra };
    void create(data, imported, Object.keys(options).length > 0 ? options : undefined).finally(
      done
    );
  };

export function useCompetitionTabs({
  openCompetitions,
  activeTabId,
  currentCompetition,
  setCompetitions,
  setOpenCompetitions,
  setActiveTabId,
  setCurrentCompetition,
  setView,
  setShowNewCompetitionModal,
  showToast,
  showActionableError,
  runOperation,
  confirm,
}: CompetitionTabsParams) {
  // Création et suppression par les commandes du contrat (docs/adr/0018)
  const client = useBpmClient();
  const remote = useRemoteApi();
  const files = useFilesApi();
  const platform = usePlatform();
  const handleCreateCompetition = useCallback(
    async (
      data: Partial<Competition>,
      imported?: FederalCreationPayload,
      /**
       * Création depuis une Journée (#2369) : épreuve rattachée à la journée, onglet non ouvert
       * (le DT reste dans la Journée pour créer les suivantes)
       */
      options?: { dayId?: string } & ArtisticCreationOptions
    ) => {
      try {
        const created = await client.call('createCompetition', {
          title: data.title || 'Nouvelle compétition',
          date: new Date(data.date ?? Date.now()).toISOString(),
          weapon: data.weapon ?? Weapon.FOIL,
          gender: data.gender ?? Gender.MALE,
          category: data.category ?? Category.SENIOR,
          ...(data.location ? { location: data.location } : {}),
          ...(data.color ? { color: data.color } : {}),
          ...(data.isTeamEvent ? { isTeamEvent: true } : {}),
          ...(data.settings
            ? { settings: data.settings as unknown as Record<string, unknown> }
            : {}),
        });
        // Épreuve artistique (docs/adr/0088) : profil posé juste après la création
        if (options?.artisticProfileId) {
          await client.call('setArtisticProfile', {
            competitionId: created.competitionId!,
            profileId: options.artisticProfileId,
          });
          // Jury composé après le règlement (docs/adr/0127 § 2)
          if (options.artisticJury) {
            await client.call('composeArtisticJury', {
              competitionId: created.competitionId!,
              ...juryOfCount(options.artisticJury.count, options.artisticJury.presidentScores),
            });
          }
        }
        // Journée : rattachement avant la mise à jour de la liste (la Journée la relit)
        if (options?.dayId) {
          await client.call('assignCompetitionToDay', {
            competitionId: created.competitionId!,
            dayId: options.dayId,
          });
        }
        const newComp = await loadCompetition(client, created.competitionId!);
        if (!newComp) throw new Error('Épreuve créée introuvable');
        // L'avis competitions:changed recharge déjà la liste : pas de doublon
        setCompetitions(prev =>
          prev.some(c => c.id === newComp.id)
            ? prev.map(c => (c.id === newComp.id ? newComp : c))
            : [newComp, ...prev]
        );

        // Tireurs, équipes et arbitres des fichiers de l'extranet (#1938)
        if (imported) {
          const counts = await applyFederalImport(
            client,
            newComp.id,
            imported,
            newComp.settings?.minTeamSize ?? 3
          );
          showToast(translateStatic('federalImport.imported', { ...counts }), 'success');
        }

        // Journée : on reste dans la Journée, l'épreuve s'ouvre plus tard depuis la liste
        if (options?.dayId) {
          setShowNewCompetitionModal(false);
          return;
        }

        // Ouvrir la compétition dans un nouvel onglet (tireurs importés compris)
        const withFencers = await loadCompetition(client, newComp.id, { withFencers: true });
        newComp.fencers = withFencers?.fencers ?? [];

        setOpenCompetitions(prev => [...prev, { competition: newComp, isDirty: false }]);
        setActiveTabId(newComp.id);
        setCurrentCompetition(newComp);
        setView('competition');
      } catch (error) {
        logger.error(LogCategory.UI, 'Failed to create competition', error as Error);
      }
      setShowNewCompetitionModal(false);
    },
    [
      client,
      setActiveTabId,
      setCompetitions,
      setCurrentCompetition,
      setOpenCompetitions,
      setShowNewCompetitionModal,
      setView,
      showToast,
    ]
  );

  const handleSelectCompetition = useCallback(
    async (competition: Competition) => {
      logger.debug(LogCategory.UI, 'handleSelectCompetition', {
        id: competition.id,
        title: competition.title,
      });

      try {
        const existingOpenComp = openCompetitions.find(
          open => open.competition.id === competition.id
        );

        if (existingOpenComp) {
          setActiveTabId(competition.id);
          setCurrentCompetition(existingOpenComp.competition);
          setView('competition');
        } else {
          const comp = await loadCompetition(client, competition.id, { withFencers: true });

          if (comp) {
            setOpenCompetitions(prev => [...prev, { competition: comp, isDirty: false }]);
            setActiveTabId(comp.id);
            setCurrentCompetition(comp);
            setView('competition');
          } else {
            logger.error(LogCategory.UI, 'Compétition non trouvée dans la DB', undefined, {
              id: competition.id,
            });
            showToast('Erreur: Compétition non trouvée', 'error');
          }
        }
      } catch (error) {
        logger.error(LogCategory.UI, 'Failed to load competition', error as Error);
        showToast('Erreur lors du chargement de la compétition', 'error');
      }
    },
    [
      client,
      openCompetitions,
      showToast,
      setActiveTabId,
      setCurrentCompetition,
      setOpenCompetitions,
      setView,
      remote,
    ]
  );

  // Ouvrir une compétition par id (ex : compétition séparée créée après poules)
  const handleOpenCompetitionById = useCallback(
    async (competitionId: string) => {
      const comp = await loadCompetition(client, competitionId).catch(() => null);
      if (!comp) {
        showToast('Erreur: Compétition non trouvée', 'error');
        return;
      }
      setCompetitions(prev => (prev.some(c => c.id === comp.id) ? prev : [comp, ...prev]));
      await handleSelectCompetition(comp);
    },
    [client, handleSelectCompetition, showToast, setCompetitions]
  );

  // Ouvre (ou recharge) une compétition fusionnée depuis un .bpm (#1117)
  const openImportedCompetition = useCallback(
    async (id: string) => {
      const comp = await loadCompetition(client, id, { withFencers: true });
      if (!comp) return;
      // Onglet déjà ouvert : le démonter pour relire l'état importé
      setOpenCompetitions(prev => prev.filter(open => open.competition.id !== id));
      setCurrentCompetition(null);
      setActiveTabId(null);
      await new Promise(resolve => setTimeout(resolve, 0));
      setOpenCompetitions(prev => [
        ...prev.filter(open => open.competition.id !== id),
        { competition: comp, isDirty: false },
      ]);
      setActiveTabId(comp.id);
      setCurrentCompetition(comp);
      setView('competition');
    },
    [client, setOpenCompetitions, setCurrentCompetition, setActiveTabId, setView]
  );
  const openImportedCompetitionRef = useRef(openImportedCompetition);
  openImportedCompetitionRef.current = openImportedCompetition;

  const handleExportCompetition = useCallback(
    async (id: string) => {
      // Poste client (#2725) : le .bpm d'une épreuve du serveur s'enregistre sur le poste serveur
      if (await isClientStation(client)) {
        showToast(translateStatic('client.server_only'), 'warning');
        return;
      }
      try {
        // Contenu par le contrat, enregistré par la plateforme (ADR-0021)
        const saved = await runOperation('export', () => saveCompetitionFile(files, platform, id));
        if (saved) showToast('Compétition exportée', 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Failed to export competition', error as Error);
        showActionableError('messages.export_competition_failed', error);
      }
    },
    [client, showToast, showActionableError, runOperation, files, platform]
  );

  /** Épreuve fermée (onglet ou fenêtre détachée) : saisie distante arrêtée (#1009) */
  const releaseCompetition = useCallback(
    (competitionId: string) => {
      localStorage.removeItem(`bellepoule-remote-launched-${competitionId}`);
      localStorage.removeItem(`bellepoule-remote-port-${competitionId}`);
      // Erreur ignorée si la saisie distante n'est pas démarrée
      void remote.stopServer(competitionId);
    },
    [remote]
  );

  /** Retire l'onglet ; l'onglet actif passe au dernier ouvert, sinon à l'accueil */
  const removeTab = useCallback(
    (competitionId: string) => {
      const newOpenCompetitions = openCompetitions.filter(
        open => open.competition.id !== competitionId
      );
      setOpenCompetitions(newOpenCompetitions);

      if (activeTabId === competitionId) {
        if (newOpenCompetitions.length > 0) {
          const nextComp = newOpenCompetitions[newOpenCompetitions.length - 1];
          setActiveTabId(nextComp.competition.id);
          setCurrentCompetition(nextComp.competition);
        } else {
          setActiveTabId(null);
          setCurrentCompetition(null);
          setView('home');
        }
      }
    },
    [
      openCompetitions,
      activeTabId,
      setActiveTabId,
      setCurrentCompetition,
      setOpenCompetitions,
      setView,
    ]
  );

  const handleTabClose = useCallback(
    async (competitionId: string, e?: React.MouseEvent) => {
      if (e) {
        e.stopPropagation();
      }

      const openComp = openCompetitions.find(open => open.competition.id === competitionId);
      if (openComp && openComp.isDirty) {
        const ok = await confirm(DIRTY_CLOSE_MESSAGE);
        if (!ok) {
          return;
        }
      }

      releaseCompetition(competitionId);
      removeTab(competitionId);
    },
    [openCompetitions, confirm, releaseCompetition, removeTab]
  );

  const handleDeleteCompetition = useCallback(
    async (id: string) => {
      try {
        await client.call('deleteCompetition', { competitionId: id });
        localStorage.removeItem(`bellepoule-remote-launched-${id}`);
        localStorage.removeItem(`bellepoule-remote-port-${id}`);
        setCompetitions(prev => prev.filter(c => c.id !== id));

        // Supprimer l'onglet ouvert pour cette compétition (évite le tab fantôme)
        setOpenCompetitions(prev => {
          const next = prev.filter(open => open.competition.id !== id);
          if (activeTabId === id) {
            if (next.length > 0) {
              const lastComp = next[next.length - 1].competition;
              setActiveTabId(lastComp.id);
              setCurrentCompetition(lastComp);
              setView('competition');
            } else {
              setActiveTabId(null);
              setCurrentCompetition(null);
              setView('home');
            }
          } else if (currentCompetition?.id === id) {
            setCurrentCompetition(null);
            setView('home');
          }
          return next;
        });
      } catch (error) {
        logger.error(LogCategory.UI, 'Failed to delete competition', error as Error);
      }
    },
    [
      client,
      activeTabId,
      currentCompetition,
      setActiveTabId,
      setCompetitions,
      setCurrentCompetition,
      setOpenCompetitions,
      setView,
      remote,
    ]
  );

  return {
    handleCreateCompetition,
    handleSelectCompetition,
    handleOpenCompetitionById,
    openImportedCompetition,
    openImportedCompetitionRef,
    handleExportCompetition,
    handleTabClose,
    removeTab,
    releaseCompetition,
    handleDeleteCompetition,
  };
}
