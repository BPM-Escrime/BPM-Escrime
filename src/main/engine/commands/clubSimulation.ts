/**
 * BPM - Escrime - Mode Club : club de démonstration simulé (#2512, docs/adr/0022)
 * Tirage dans le domaine (`planClubSimulation`, hasard injecté), écriture ici dans UNE
 * transaction : club, membres, séances closes, présences, combats, matériel, prêts.
 * Données dans un club à part : les vrais clubs ne sont jamais touchés.
 * Licensed under GPL-3.0
 */
import {
  CLUB_SIMULATION_LIMITS,
  createSeededRandom,
  planClubSimulation,
  simulationPeriodError,
} from '../../../shared/domain/clubSimulation/clubSimulation';
import type { Weapon } from '../../../shared/types';
import type { ClubHandler } from './club';
import { refuse } from './club';

/** Graine tirée quand l'appelant n'en donne pas (rejouable : renvoyée dans le résultat) */
const freshSeed = () => Math.floor(Math.random() * 0xffffffff);

export const simulateClubSeason: ClubHandler<'simulateClubSeason'> = (ctx, input) =>
  refuse(() => {
    const { name, seed: given, ...options } = input;
    const period = simulationPeriodError(options);
    if (period === 'period_too_long')
      throw new Error(`Période trop longue : ${CLUB_SIMULATION_LIMITS.maxDays} jours au plus`);
    if (period) throw new Error('Période invalide');
    const seed = given ?? freshSeed();
    const plan = planClubSimulation(options, createSeededRandom(seed));
    if (plan.sessions.length === 0) throw new Error('Aucun jour d’ouverture dans la période');
    const nowIso = new Date().toISOString();
    const write = () => {
      const repo = ctx.db.club;
      const created = repo.createClub({ name, stripCount: options.stripCount });
      const club = repo.updateClub(created.id, { weapon: options.weapon as Weapon }) ?? created;
      const memberIds = plan.members.map(
        m =>
          repo.createMember(club.id, {
            firstName: m.firstName,
            lastName: m.lastName,
            gender: m.gender,
            birthDate: m.birthDate,
            laterality: m.laterality,
            weapons: [options.weapon as Weapon],
          }).id
      );
      const sim = ctx.db.clubSimulation;
      const written = sim.insertSessions(club, memberIds, plan.sessions, nowIso);
      const inv = ctx.db.clubInventory;
      const itemIds = plan.items.map(
        it =>
          inv.createItem(club.id, {
            name: it.name,
            category: it.category,
            brand: it.brand,
            weapon: it.weapon as Weapon | undefined,
            size: it.size,
            quantity: it.quantity,
            purchaseDate: it.purchaseDate,
            purchasePrice: it.purchasePrice,
            condition: it.condition,
            location: it.location,
          }).id
      );
      const loans = sim.insertLoans(club.id, itemIds, memberIds, plan.loans, nowIso);
      return {
        club: repo.getClub(club.id) ?? club,
        seed,
        members: memberIds.length,
        sessions: written.sessions,
        bouts: written.bouts,
        items: itemIds.length,
        loans,
      };
    };
    return typeof ctx.db.transaction === 'function' ? ctx.db.transaction(write) : write();
  });
