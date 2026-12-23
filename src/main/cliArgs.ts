/**
 * BPM - Escrime - Arguments de ligne de commande du process main (#1880, lot 0)
 * Licensed under GPL-3.0
 */

export interface CliOptions {
  /** Process main sans fenêtre : base, autosave et serveurs, sans écran */
  headless: boolean;
  /** Import d'une journée par manifeste JSON, puis arrêt (implique --headless) */
  batchImport: string | null;
  /** Avec --batch-import : rapport seul, rien n'est écrit */
  dryRun: boolean;
  /**
   * Serveur MCP activé pour cette exécution, sans passer par l'écran ni modifier le réglage
   * enregistré (#1880). `--mcp-port=N` : port de cette exécution (implique --mcp).
   */
  mcp: boolean;
  mcpPort: number | null;
  /** Avec --mcp : outils d'écriture autorisés pour cette exécution */
  mcpWrite: boolean;
  /** Affiche la configuration du client MCP (URL et jeton) puis s'arrête (implique --headless) */
  mcpPrintConfig: boolean;
  /** Régénère le jeton MCP avant de l'afficher (implique --mcp-print-config) */
  mcpNewToken: boolean;
  /**
   * Serveur distant (tablettes, arènes) démarré au lancement pour l'épreuve
   * `remoteCompetition` (implique --headless). Sans `--remote-competition` : l'unique épreuve
   * de la base, sinon refus au démarrage.
   */
  remote: boolean;
  remoteCompetition: string | null;
  /** Port du serveur distant (défaut : port libre à partir de 8066, comme l'écran) */
  remotePort: number | null;
  /**
   * Serveur du poste (ADR-0060) allumé pour cette exécution, sans écrire station-server.json.
   * Implique --headless. `--server-port=N` (1024 à 65535), `--server-http` (HTTP au lieu de HTTPS, servi sur la boucle locale seulement, ADR-0080).
   * Variable équivalente : BPM_ESCRIME_SERVER=1.
   */
  server: boolean;
  /** Image Raspberry Pi : mot de passe admin généré au premier démarrage (docs/adr/0075 § 2) */
  initAdminPassword: boolean;
  /** Réinitialisation du mot de passe admin par un shell root (docs/adr/0075 § 4) */
  resetAdminPassword: boolean;
  serverPort: number | null;
  serverHttp: boolean;
}

/** Valeur d'une option : `--opt=valeur` ou `--opt valeur` */
function optionValue(argv: readonly string[], name: string): string | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1) || null;
    if (arg === name) {
      const next = argv[i + 1];
      return next && !next.startsWith('--') ? next : null;
    }
  }
  return null;
}

/** Lit argv (et BPM_ESCRIME_HEADLESS=1) ; arguments inconnus ignorés (Chromium en ajoute) */
export function parseCliArgs(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {}
): CliOptions {
  const batchImport = optionValue(argv, '--batch-import');
  const mcpNewToken = argv.includes('--mcp-new-token');
  const mcpPrintConfig = argv.includes('--mcp-print-config') || mcpNewToken;
  const port = Number(optionValue(argv, '--mcp-port'));
  const mcpPort = Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : null;
  const remote = argv.includes('--remote');
  const remotePortValue = Number(optionValue(argv, '--remote-port'));
  const remotePort =
    Number.isInteger(remotePortValue) && remotePortValue >= 1024 && remotePortValue <= 65535
      ? remotePortValue
      : null;
  const initAdminPassword = argv.includes('--init-admin-password');
  const resetAdminPassword = argv.includes('--reset-admin-password');
  const server = argv.includes('--server') || env.BPM_ESCRIME_SERVER === '1';
  const serverPortValue = Number(optionValue(argv, '--server-port'));
  const serverPort =
    Number.isInteger(serverPortValue) && serverPortValue >= 1024 && serverPortValue <= 65535
      ? serverPortValue
      : null;
  return {
    headless:
      argv.includes('--headless') ||
      env.BPM_ESCRIME_HEADLESS === '1' ||
      !!batchImport ||
      mcpPrintConfig ||
      remote ||
      server ||
      initAdminPassword ||
      resetAdminPassword,
    server,
    initAdminPassword,
    resetAdminPassword,
    serverPort,
    serverHttp: argv.includes('--server-http'),
    remote,
    remoteCompetition: optionValue(argv, '--remote-competition'),
    remotePort,
    batchImport,
    dryRun: argv.includes('--dry-run'),
    mcp: argv.includes('--mcp') || mcpPort !== null,
    mcpPort,
    mcpWrite: argv.includes('--mcp-write'),
    mcpPrintConfig,
    mcpNewToken,
  };
}
