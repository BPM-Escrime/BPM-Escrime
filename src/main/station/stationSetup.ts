/**
 * Assistant de premier démarrage du serveur (docs/adr/0099) : <userData>/station-setup.json
 * (`allowedSubnet`, `completedAt`). Distinct de station-server.json (ADR-0029, ADR-0060). Lu au
 * démarrage et à chaque connexion ou requête (statSync : relu seulement s'il change) ; écrit
 * seulement par la commande de l'assistant. Fichier absent ou illisible : « assistant à faire »,
 * repli sur les interfaces privées (ADR-0080).
 */
import fs from 'fs';
import path from 'path';
import {
  isPrivateSubnet,
  parseSubnet,
  type Subnet,
} from '../../shared/domain/stations/networkGuard';
import { proposeSubnets } from '../../shared/domain/stations/firstSetup';
import type { LanInterface } from '../remote/network';

const FILE = 'station-setup.json';

export interface StationSetup {
  /** Plage CIDR retenue ; absente : repli sur les interfaces privées actives */
  allowedSubnet?: string;
  /** Date de fin de l'assistant (ISO) ; absente : assistant à faire */
  completedAt?: string;
}

const cache = new Map<string, { mtimeMs: number; size: number; value: StationSetup }>();
const listeners = new Set<() => void>();

function sanitize(raw: unknown): StationSetup {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: StationSetup = {};
  // Une plage invalide au rechargement est ignorée : repli, jamais « tout » (ADR-0099 § 5)
  const subnet = typeof r.allowedSubnet === 'string' ? parseSubnet(r.allowedSubnet) : null;
  if (typeof r.allowedSubnet === 'string' && subnet && isPrivateSubnet(subnet)) {
    out.allowedSubnet = r.allowedSubnet;
  }
  if (typeof r.completedAt === 'string' && !Number.isNaN(Date.parse(r.completedAt))) {
    out.completedAt = r.completedAt;
  }
  return out;
}

export function readStationSetup(userDataDir: string): StationSetup {
  const file = path.join(userDataDir, FILE);
  let fd: number | undefined;
  try {
    // Un seul descripteur pour la mesure et la lecture : pas de course entre les deux
    fd = fs.openSync(file, 'r');
    const st = fs.fstatSync(fd);
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.value;
    const value = sanitize(JSON.parse(fs.readFileSync(fd, 'utf8')));
    cache.set(file, { mtimeMs: st.mtimeMs, size: st.size, value });
    return value;
  } catch {
    cache.delete(file);
    return {};
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** Sous-réseau de l'assistant, sinon null (repli) */
export function setupSubnet(userDataDir: string): Subnet | null {
  return parseSubnet(readStationSetup(userDataDir).allowedSubnet);
}

/** Écriture atomique (.tmp puis renommage), puis avis aux serveurs en marche */
export function writeStationSetup(userDataDir: string, setup: StationSetup): void {
  const file = path.join(userDataDir, FILE);
  fs.mkdirSync(userDataDir, { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(sanitize(setup), null, 2));
  fs.renameSync(tmp, file);
  cache.delete(file);
  for (const l of [...listeners]) l();
}

/** Avis d'une écriture : le serveur ferme alors les connexions hors de la nouvelle plage */
export function onStationSetupChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Port `ctx.station.setup` : fichier du poste et plages proposées par les interfaces privées */
export function createSetupPort(userDataDir: () => string, lan: () => LanInterface[]) {
  return {
    read: () => readStationSetup(userDataDir()),
    write: (setup: StationSetup) => writeStationSetup(userDataDir(), setup),
    proposals: () => proposeSubnets(lan().map(i => i.subnet)),
  };
}
