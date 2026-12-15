import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGithubData, computeStreaks } from './lib/data.mjs';
import { buildPortraitGrid } from './lib/portrait.mjs';
import { escapeXml } from './lib/font.mjs';
import {
  renderHeaderCard,
  renderAboutCard,
  renderStackCard,
  renderStatsCard,
  renderLanguagesCard,
  renderStreakCard,
  renderProjectsHeadingCard,
  renderProjectCard,
  renderLinkCard,
  renderFooterCard
} from './lib/cards.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT, 'README.md');

function pictureTag({ darkSrc, lightSrc, alt, width }) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="${darkSrc}" /><img src="${lightSrc}" alt="${escapeXml(alt)}" width="${width}" /></picture>`;
}

function buildReadme(config) {
  const projects = config.projects.slice(0, 4);
  const links = config.links.slice(0, 4);

  const projectTag = (idx, p) =>
    `<a href="${escapeXml(p.url)}">${pictureTag({
      darkSrc: `profile/cards/project-${idx + 1}-dark.svg`,
      lightSrc: `profile/cards/project-${idx + 1}-light.svg`,
      alt: `${p.name} — ${p.description}`,
      width: '49%'
    })}</a>`;

  const linkTag = (idx, l) =>
    `<a href="${escapeXml(l.url)}">${pictureTag({
      darkSrc: `profile/cards/link-${idx + 1}-dark.svg`,
      lightSrc: `profile/cards/link-${idx + 1}-light.svg`,
      alt: `${l.label}: ${l.handle}`,
      width: '23%'
    })}</a>`;

  const lines = [
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/header-dark.svg',
      lightSrc: 'profile/cards/header-light.svg',
      alt: `${config.shortName} (${config.username}) — ${config.role}`,
      width: '100%'
    })}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/about-dark.svg',
      lightSrc: 'profile/cards/about-light.svg',
      alt: `About ${config.shortName} as a git commit log`,
      width: '100%'
    })}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/stack-dark.svg',
      lightSrc: 'profile/cards/stack-light.svg',
      alt: `Tech stack: ${config.stack.map((s) => s.name).join(', ')}`,
      width: '100%'
    })}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/stats-dark.svg',
      lightSrc: 'profile/cards/stats-light.svg',
      alt: `GitHub stats for ${config.username}: commits, pull requests, issues, stars, and repositories`,
      width: '49%'
    })}&nbsp;${pictureTag({
      darkSrc: 'profile/cards/languages-dark.svg',
      lightSrc: 'profile/cards/languages-light.svg',
      alt: `Top programming languages for ${config.username}`,
      width: '49%'
    })}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/streak-dark.svg',
      lightSrc: 'profile/cards/streak-light.svg',
      alt: `Contribution calendar and streak statistics for ${config.username}`,
      width: '100%'
    })}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/projects-heading-dark.svg',
      lightSrc: 'profile/cards/projects-heading-light.svg',
      alt: 'Selected projects heading',
      width: '100%'
    })}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${projectTag(0, projects[0])}&nbsp;${projectTag(1, projects[1])}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${projectTag(2, projects[2])}&nbsp;${projectTag(3, projects[3])}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${links.map((l, idx) => linkTag(idx, l)).join('&nbsp;')}`,
    '</p>',
    '',
    '<p align="center">',
    `  ${pictureTag({
      darkSrc: 'profile/cards/footer-dark.svg',
      lightSrc: 'profile/cards/footer-light.svg',
      alt: 'git push origin main — Everything up-to-date',
      width: '100%'
    })}`,
    '</p>',
    ''
  ];

  return lines.join('\n');
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const githubRaw = await loadGithubData(ROOT);
  const streaks = computeStreaks(githubRaw.data.calendar);
  const githubPayload = {
    ...githubRaw,
    streaks
  };

  const portraitGrid = await buildPortraitGrid(config.avatar, ROOT);
  await fs.mkdir(CARDS_DIR, { recursive: true });

  const outputs = [];
  for (const mode of ['light', 'dark']) {
    outputs.push([`header-${mode}.svg`, await renderHeaderCard(config, portraitGrid, mode)]);
    outputs.push([`about-${mode}.svg`, await renderAboutCard(config, mode)]);
    outputs.push([`stack-${mode}.svg`, await renderStackCard(config, mode)]);
    outputs.push([`stats-${mode}.svg`, await renderStatsCard(config, githubPayload, mode)]);
    outputs.push([`languages-${mode}.svg`, await renderLanguagesCard(config, githubPayload, mode)]);
    outputs.push([`streak-${mode}.svg`, await renderStreakCard(config, githubPayload, mode)]);
    outputs.push([`projects-heading-${mode}.svg`, await renderProjectsHeadingCard(config, mode)]);

    for (let i = 0; i < Math.min(4, config.projects.length); i++) {
      outputs.push([
        `project-${i + 1}-${mode}.svg`,
        await renderProjectCard(config, config.projects[i], i, mode)
      ]);
    }

    for (let i = 0; i < Math.min(4, config.links.length); i++) {
      outputs.push([
        `link-${i + 1}-${mode}.svg`,
        await renderLinkCard(config, config.links[i], i, mode)
      ]);
    }

    outputs.push([`footer-${mode}.svg`, await renderFooterCard(config, mode)]);
  }

  await Promise.all(
    outputs.map(([name, svg]) => fs.writeFile(path.join(CARDS_DIR, name), svg, 'utf8'))
  );

  const readme = buildReadme(config);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${outputs.length} SVG cards (${githubPayload.isSample ? 'sample data' : 'live GitHub data'}) and updated README.md`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
