#!/usr/bin/env node
/**
 * Génère ROADMAP.md (page « Projet › Feuille de route » du site) depuis website/roadmap.json.
 *
 *   npm run docs:roadmap            → lit l'état des tickets sur GitHub et réécrit ROADMAP.md
 *   node scripts/generate-roadmap.mjs --check
 *                                   → sans réseau : échoue (exit 1) si ROADMAP.md n'a pas été
 *                                     régénéré depuis la dernière modification de roadmap.json
 *   npm run docs:roadmap -- --sync-projects
 *                                   → recopie d'abord dans roadmap.json les tickets de chaque
 *                                     projet GitHub (jeton avec le droit read:project, celui de gh)
 *
 * Le texte (cap, chantiers, horizons, cartes) est écrit à la main dans roadmap.json. L'avancement
 * (tickets fermés, sous-tickets des épiques) et la dernière version publiée sont lus sur GitHub
 * (l'avancement d'un chantier porte sur les tickets de son projet, recopiés par --sync-projects)
 * (GraphQL, une requête) : jeton GH_TOKEN ou GITHUB_TOKEN, sinon celui de `gh auth token`.
 * Le site (docs-site.yml) régénère la page avant chaque publication : l'avancement y reste à jour
 * sans commit.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'website', 'roadmap.json');
const OUT = path.join(ROOT, 'ROADMAP.md');
const OWNER = 'BPM-Escrime';
const REPO = 'BPM-Escrime';
const ISSUES = `https://github.com/${OWNER}/${REPO}/issues`;
const PROJECTS = `https://github.com/orgs/${OWNER}/projects`;

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** « 2026-12-13 » → « 13 décembre 2026 ». */
export function frenchDate(iso) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Échappe le texte inséré dans le HTML des cartes. */
export function escHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Texte de carte : échappé, puis **gras** en <strong>. */
function inline(text) {
  return escHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/** Empreinte de roadmap.json, indépendante de sa mise en forme. */
export function dataHash(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
}

/** Tous les numéros de tickets cités (épiques des chantiers et tickets des cartes). */
export function ticketNumbers(data) {
  const numbers = new Set(data.workstreams.flatMap(w => [w.epic, ...(w.tickets ?? [])]));
  for (const h of data.horizons) for (const c of h.cards) c.tickets.forEach(n => numbers.add(n));
  return [...numbers].sort((a, b) => a - b);
}

/**
 * Avancement d'une liste de tickets. `expandEpics` : une épique compte pour ses sous-tickets
 * (carte qui cite une épique) ; sinon chaque ticket compte pour un (liste déjà complète).
 */
export function progressOf(tickets, issues, { expandEpics = true } = {}) {
  let done = 0;
  let total = 0;
  for (const n of tickets) {
    const issue = issues[n];
    if (!issue) continue;
    const sub = issue.subIssuesSummary;
    if (expandEpics && sub && sub.total > 0) {
      done += sub.completed;
      total += sub.total;
    } else {
      total += 1;
      if (issue.state === 'CLOSED' && issue.stateReason !== 'NOT_PLANNED') done += 1;
    }
  }
  return { done, total };
}

function status({ done, total }, active) {
  if (total > 0 && done === total) return { key: 'done', label: 'Livré' };
  if (active || done > 0) return { key: 'progress', label: 'En cours' };
  return { key: 'planned', label: 'Prévu' };
}

function tag(label, cls) {
  return `<span class="bpm-rm-tag ${cls}">${escHtml(label)}</span>`;
}

function progressBar({ done, total }) {
  if (!total) return '';
  const pct = Math.round((done / total) * 100);
  return (
    `<div class="bpm-rm-progress"><progress value="${done}" max="${total}"></progress>` +
    `<span>${done} / ${total} · ${pct} %</span></div>`
  );
}

function ticketLink(n, issues) {
  const issue = issues[n];
  const closed = issue?.state === 'CLOSED';
  const cls = closed ? 'bpm-rm-ticket is-closed' : 'bpm-rm-ticket';
  const title = issue?.title ? ` title="${escHtml(issue.title)}"` : '';
  return `<a class="${cls}" href="${ISSUES}/${n}"${title}>#${n}${closed ? ' ✓' : ''}</a>`;
}

function card({ theme, tags, title, text, extra = '' }) {
  return (
    `<div class="bpm-rm-card bpm-rm--${theme}">` +
    `<div class="bpm-rm-tags">${tags.join('')}</div>` +
    `<p class="bpm-rm-title">${title}</p>` +
    (text ? `<p class="bpm-rm-text">${text}</p>` : '') +
    extra +
    `</div>`
  );
}

function grid(cards, cls = '') {
  return `<div class="bpm-rm-grid${cls ? ` ${cls}` : ''}">\n${cards.join('\n')}\n</div>`;
}

/**
 * Page Markdown complète. `github` : { issues: { [n]: { state, stateReason, title,
 * subIssuesSummary } }, latestRelease }. Fonction pure (aucun accès réseau ni disque).
 */
export function render(data, github, { version, today }) {
  const { issues, latestRelease } = github;
  const themeTag = key => tag(data.themes[key] ?? key, `bpm-rm-tag--theme bpm-rm--${key}`);
  const statusTag = st => tag(st.label, `bpm-rm-tag--status is-${st.key}`);
  const out = [];

  out.push(
    // Sans table des matières : les cartes prennent toute la largeur (3 colonnes).
    '---',
    'hide:',
    '  - toc',
    '---',
    '',
    `<!-- Page générée par npm run docs:roadmap depuis website/roadmap.json : ne pas éditer à la main. -->`,
    `<!-- roadmap.json ${dataHash(data)} -->`,
    '',
    '# Feuille de route',
    '',
    `> Version stable **${latestRelease.replace(/^v/, '')}** · en développement **${version}** · ` +
      `contenu revu le ${frenchDate(data.updated)} · avancement relevé le ${frenchDate(today)}.`,
    `> Le détail vit dans les [projets GitHub](${PROJECTS}).`,
    '',
    '## Cap',
    '',
    data.intro,
    '',
    '## Chantiers',
    '',
    grid(
      data.workstreams.map(w => {
        const progress = w.tickets?.length
          ? progressOf(w.tickets, issues, { expandEpics: false })
          : progressOf([w.epic], issues);
        const st =
          progress.done > 0 ? status(progress, true) : { key: 'planned', label: 'Cadrage' };
        return card({
          theme: w.theme,
          tags: [themeTag(w.theme), statusTag(st)],
          title: `${w.emoji} ${escHtml(w.title)}`,
          text: inline(w.goal),
          extra:
            progressBar(progress) +
            `<p class="bpm-rm-links"><a href="${PROJECTS}/${w.project}">Projet ${w.project}</a>` +
            ` · ${ticketLink(w.epic, issues).replace('>#', '>Épique #')}</p>`,
        });
      }),
      'bpm-rm-grid--wide'
    ),
    ''
  );

  for (const h of data.horizons) {
    out.push(`## ${h.title}`, '');
    out.push(
      grid(
        h.cards.map(c => {
          const progress = progressOf(c.tickets, issues);
          return card({
            theme: c.theme,
            tags: [
              themeTag(c.theme),
              tag(data.kinds[c.kind] ?? c.kind, 'bpm-rm-tag--kind'),
              statusTag(status(progress, h.active)),
            ],
            title: escHtml(c.title),
            text: inline(c.text),
            extra:
              progressBar(progress) +
              `<p class="bpm-rm-links">${c.tickets.map(n => ticketLink(n, issues)).join(' ')}</p>`,
          });
        })
      ),
      ''
    );
  }

  out.push('## Déjà livré', '');
  out.push(
    grid(
      data.delivered.map(d =>
        card({
          theme: 'livre',
          tags: [
            tag(`Version ${d.version}`, 'bpm-rm-tag--theme bpm-rm--livre'),
            tag(d.date, 'bpm-rm-tag--kind'),
          ],
          title: `<a href="https://github.com/${OWNER}/${REPO}/releases/tag/v${d.version}">BPM - Escrime ${escHtml(d.version)}</a>`,
          text: '',
          extra: `<ul>${d.items.map(i => `<li>${inline(i)}</li>`).join('')}</ul>`,
        })
      )
    ),
    ''
  );

  out.push('## Hors périmètre', '');
  out.push(
    grid(
      data.outOfScope.map(o =>
        card({
          theme: 'hors',
          tags: [tag('Hors périmètre', 'bpm-rm-tag--theme bpm-rm--hors')],
          title: escHtml(o.title),
          text: inline(o.text),
        })
      )
    ),
    ''
  );

  out.push(
    '## Suivre et contribuer',
    '',
    '- Chaque chantier est une épique GitHub : son avancement se lit dans son projet.',
    '- Une décision d’architecture passe d’abord par une [ADR](docs/adr/README.md).',
    `- Une idée, un besoin : [ouvrir un ticket](${ISSUES}/new/choose), puis lire [Contribuer](CONTRIBUTING.md).`,
    ''
  );
  return out.join('\n');
}

function token() {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
  } catch {
    throw new Error('Jeton GitHub introuvable : GH_TOKEN, GITHUB_TOKEN ou `gh auth login`.');
  }
}

/** Numéro de ticket : entier strictement positif, jamais du texte recopié tel quel (réseau ↔ fichier). */
function ticketNumber(n) {
  if (!Number.isSafeInteger(n) || n <= 0)
    throw new Error(`Numéro de ticket invalide : ${String(n)}`);
  return n;
}

async function graphql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GitHub GraphQL : ${JSON.stringify(body.errors ?? body)}`);
  }
  return body.data;
}

/** Tickets (hors PR et brouillons) d'un projet de l'organisation. */
async function projectIssues(number) {
  const numbers = [];
  let after = null;
  for (;;) {
    const data = await graphql(
      `
        query ($owner: String!, $number: Int!, $after: String) {
          organization(login: $owner) {
            projectV2(number: $number) {
              items(first: 100, after: $after) {
                pageInfo {
                  hasNextPage
                  endCursor
                }
                nodes {
                  content {
                    ... on Issue {
                      number
                    }
                  }
                }
              }
            }
          }
        }
      `,
      { owner: OWNER, number: ticketNumber(number), after }
    );
    const items = data.organization.projectV2.items;
    for (const node of items.nodes)
      if (node.content?.number) numbers.push(ticketNumber(node.content.number));
    if (!items.pageInfo.hasNextPage) break;
    after = items.pageInfo.endCursor;
  }
  return numbers.sort((a, b) => a - b);
}

/** roadmap.json lisible : listes de numéros sur une ligne. */
function formatData(data) {
  return (
    JSON.stringify(data, null, 2).replace(
      /\[\s*(\d+(?:,\s*\d+)*)\s*\]/g,
      (all, list) => `[${list.split(/,\s*/).join(', ')}]`
    ) + '\n'
  );
}

async function fetchGitHub(rawNumbers) {
  const numbers = rawNumbers.map(ticketNumber);
  const fields = numbers
    .map(
      n =>
        `i${n}: issue(number: ${n}) { state stateReason title subIssuesSummary { total completed } }`
    )
    .join('\n');
  const query = `{ repository(owner: "${OWNER}", name: "${REPO}") { latestRelease { tagName }\n${fields} } }`;
  const repo = (await graphql(query)).repository;
  const issues = {};
  for (const n of numbers) {
    if (!repo[`i${n}`]) throw new Error(`Ticket #${n} introuvable`);
    issues[n] = repo[`i${n}`];
  }
  return { issues, latestRelease: repo.latestRelease?.tagName ?? '—' };
}

async function main() {
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (!current.includes(`<!-- roadmap.json ${dataHash(data)} -->`)) {
      console.error('ROADMAP.md n’est pas à jour avec website/roadmap.json : npm run docs:roadmap');
      process.exit(1);
    }
    console.log('ROADMAP.md à jour avec website/roadmap.json');
    return;
  }
  if (process.argv.includes('--sync-projects')) {
    for (const w of data.workstreams) w.tickets = await projectIssues(w.project);
    fs.writeFileSync(DATA, formatData(data));
    console.log('website/roadmap.json : tickets des projets recopiés');
  }
  const github = await fetchGitHub(ticketNumbers(data));
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(OUT, render(data, github, { version, today }));
  console.log(`ROADMAP.md régénéré (${ticketNumbers(data).length} tickets lus sur GitHub)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(err => {
    console.error(err.message);
    process.exit(1);
  });
}
