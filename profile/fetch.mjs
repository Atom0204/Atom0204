import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const OUT_DIR = path.join(__dirname, 'data');
const OUT_PATH = path.join(OUT_DIR, 'github.json');

const GRAPHQL_URL = 'https://api.github.com/graphql';

const USER_QUERY = `
query ProfileSummary($login: String!, $after: String) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    pullRequests(states: [OPEN, CLOSED, MERGED]) {
      totalCount
    }
    issues(states: [OPEN, CLOSED]) {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
            weekday
          }
        }
      }
    }
    repositories(
      first: 100
      after: $after
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        stargazerCount
        forkCount
        primaryLanguage {
          name
          color
        }
        languages(first: 15, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

async function graphqlRequest(token, query, variables) {
  const res = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'Atom0204-profile-cards'
    },
    body: JSON.stringify({ query, variables })
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log('GITHUB_TOKEN is not set. Skipping GitHub GraphQL fetch (render will use existing data or sample data).');
    process.exit(0);
  }

  const configRaw = await fs.readFile(CONFIG_PATH, 'utf8');
  const config = JSON.parse(configRaw);
  const login = config.username;
  if (!login) {
    throw new Error('Missing "username" in profile/config.json');
  }

  let after = null;
  let userSnapshot = null;
  const repoNodes = [];

  do {
    const data = await graphqlRequest(token, USER_QUERY, { login, after });
    const user = data?.user;
    if (!user) {
      throw new Error(`GitHub user "${login}" not found`);
    }
    if (!userSnapshot) {
      userSnapshot = user;
    }
    const repos = user.repositories;
    if (Array.isArray(repos?.nodes)) {
      repoNodes.push(...repos.nodes);
    }
    after = repos?.pageInfo?.hasNextPage ? repos.pageInfo.endCursor : null;
  } while (after);

  const contrib = userSnapshot.contributionsCollection;
  const calendar = contrib.contributionCalendar;

  const stars = repoNodes.reduce((sum, repo) => sum + (repo.stargazerCount || 0), 0);
  const reposCount = userSnapshot.repositories.totalCount ?? repoNodes.length;
  const commits =
    (contrib.totalCommitContributions || 0) +
    (contrib.restrictedContributionsCount || 0);
  const prs = Math.max(
    userSnapshot.pullRequests?.totalCount || 0,
    contrib.totalPullRequestContributions || 0
  );
  const issues = Math.max(
    userSnapshot.issues?.totalCount || 0,
    contrib.totalIssueContributions || 0
  );
  const followers = userSnapshot.followers?.totalCount || 0;

  const langMap = new Map();
  for (const repo of repoNodes) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name || !edge.size) continue;
      const existing = langMap.get(name) || { name, size: 0, color: edge.node.color || '#888888' };
      existing.size += edge.size;
      langMap.set(name, existing);
    }
  }

  const totalLangBytes = Array.from(langMap.values()).reduce((sum, l) => sum + l.size, 0);
  const languages = Array.from(langMap.values())
    .sort((a, b) => b.size - a.size)
    .map((l) => ({
      name: l.name,
      size: l.size,
      color: l.color,
      percentage: totalLangBytes > 0 ? Number(((l.size / totalLangBytes) * 100).toFixed(2)) : 0
    }));

  const payload = {
    fetchedAt: new Date().toISOString(),
    username: userSnapshot.login,
    stats: {
      commits,
      prs,
      issues,
      stars,
      repos: reposCount,
      followers
    },
    languages,
    calendar: {
      totalContributions: calendar.totalContributions,
      weeks: calendar.weeks
    }
  };

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data for ${login} to ${path.relative(ROOT, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
