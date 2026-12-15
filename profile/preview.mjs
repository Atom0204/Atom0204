import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const CARDS_DIR = path.join(__dirname, 'cards');

const PORT = Number(process.env.PORT || 4321);

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStackHtml(config, mode) {
  const projects = config.projects.slice(0, 4);
  const links = config.links.slice(0, 4);
  const s = mode;

  return `
  <section class="gh-readme ${mode}">
    <div class="gh-header-bar">
      <span class="gh-badge">${mode.toUpperCase()} MODE</span>
      <span>${escapeHtml(config.username)} / README.md (896px GitHub width)</span>
    </div>
    <div class="readme-body">
      <p class="row"><img src="/cards/header-${s}.svg" alt="${escapeHtml(config.shortName)} header" width="100%" /></p>
      <p class="row"><img src="/cards/about-${s}.svg" alt="About git log" width="100%" /></p>
      <p class="row"><img src="/cards/stack-${s}.svg" alt="Tech stack" width="100%" /></p>
      <p class="row pair">
        <img src="/cards/stats-${s}.svg" alt="GitHub stats" width="49%" />
        <img src="/cards/languages-${s}.svg" alt="Languages" width="49%" />
      </p>
      <p class="row"><img src="/cards/streak-${s}.svg" alt="Contribution streak" width="100%" /></p>
      <p class="row"><img src="/cards/projects-heading-${s}.svg" alt="Selected projects" width="100%" /></p>
      <p class="row pair">
        <a href="${escapeHtml(projects[0].url)}" target="_blank" rel="noreferrer"><img src="/cards/project-1-${s}.svg" alt="${escapeHtml(projects[0].name)}" width="100%" /></a>
        <a href="${escapeHtml(projects[1].url)}" target="_blank" rel="noreferrer"><img src="/cards/project-2-${s}.svg" alt="${escapeHtml(projects[1].name)}" width="100%" /></a>
      </p>
      <p class="row pair">
        <a href="${escapeHtml(projects[2].url)}" target="_blank" rel="noreferrer"><img src="/cards/project-3-${s}.svg" alt="${escapeHtml(projects[2].name)}" width="100%" /></a>
        <a href="${escapeHtml(projects[3].url)}" target="_blank" rel="noreferrer"><img src="/cards/project-4-${s}.svg" alt="${escapeHtml(projects[3].name)}" width="100%" /></a>
      </p>
      <p class="row links">
        ${links
          .map(
            (l, i) =>
              `<a href="${escapeHtml(l.url)}" target="_blank" rel="noreferrer"><img src="/cards/link-${i + 1}-${s}.svg" alt="${escapeHtml(l.label)}" width="100%" /></a>`
          )
          .join('\n        ')}
      </p>
      <p class="row"><img src="/cards/footer-${s}.svg" alt="Footer" width="100%" /></p>
    </div>
  </section>`;
}

async function renderPreviewPage() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(config.username)} — GitHub Profile Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 16px 64px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #161b22;
      color: #e6edf3;
    }
    .toolbar {
      max-width: 896px;
      margin: 0 auto 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 10px;
    }
    .toolbar h1 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .tabs {
      display: flex;
      gap: 8px;
    }
    .tabs button {
      border: 1px solid #30363d;
      background: #21262d;
      color: #e6edf3;
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
    }
    .tabs button.active {
      background: #7C3AED;
      border-color: #7C3AED;
      color: #fff;
      font-weight: 600;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: 32px;
      align-items: center;
    }
    .gh-readme {
      width: 100%;
      max-width: 896px;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #d0d7de;
    }
    .gh-readme.light {
      background: #ffffff;
      color: #1f2328;
      border-color: #d0d7de;
    }
    .gh-readme.dark {
      background: #0d1117;
      color: #e6edf3;
      border-color: #30363d;
    }
    .gh-header-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 16px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      border-bottom: 1px solid rgba(128, 128, 128, 0.2);
    }
    .gh-badge {
      padding: 2px 8px;
      border-radius: 4px;
      font-weight: 700;
      background: #7C3AED;
      color: #ffffff;
      font-size: 11px;
    }
    .readme-body {
      padding: 24px 32px;
    }
    .row {
      margin: 0 0 12px;
      text-align: center;
    }
    .row:last-child {
      margin-bottom: 0;
    }
    .row img {
      display: inline-block;
      vertical-align: top;
      height: auto;
    }
    .row.pair {
      display: flex;
      justify-content: space-between;
      gap: 2%;
    }
    .row.pair > a {
      width: 49%;
      display: block;
    }
    .row.links {
      display: flex;
      justify-content: space-between;
      gap: 2.66%;
    }
    .row.links > a {
      width: 23%;
      display: block;
    }
    .hidden {
      display: none !important;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>GitHub Profile README Preview — ${escapeHtml(config.username)}</h1>
    <div class="tabs">
      <button class="active" data-view="both">Light + Dark</button>
      <button data-view="light">Light Only</button>
      <button data-view="dark">Dark Only</button>
    </div>
  </div>
  <div class="stack">
    ${renderStackHtml(config, 'light')}
    ${renderStackHtml(config, 'dark')}
  </div>
  <script>
    const buttons = document.querySelectorAll('.tabs button');
    const lightEl = document.querySelector('.gh-readme.light');
    const darkEl = document.querySelector('.gh-readme.dark');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        buttons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const v = btn.dataset.view;
        lightEl.classList.toggle('hidden', v === 'dark');
        darkEl.classList.toggle('hidden', v === 'light');
      });
    });
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const html = await renderPreviewPage();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (urlPath.startsWith('/cards/')) {
      const fileName = path.basename(urlPath);
      if (!fileName.endsWith('.svg')) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const svg = await fs.readFile(path.join(CARDS_DIR, fileName));
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      res.end(svg);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Profile README preview running at http://127.0.0.1:${PORT}/`);
});
