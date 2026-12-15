import fs from 'node:fs/promises';
import path from 'node:path';

function buildSampleCalendar() {
  const weeks = [];
  const totalWeeks = 53;
  const endDate = new Date('2026-12-15T00:00:00Z');
  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - (totalWeeks * 7 - 1));
  // Align to Sunday
  startDate.setUTCDate(startDate.getUTCDate() - startDate.getUTCDay());

  let totalContributions = 0;
  const cursor = new Date(startDate);

  for (let w = 0; w < totalWeeks; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = cursor.toISOString().slice(0, 10);
      // Deterministic pseudo-random activity with a clear 19-day longest streak and a 6-day current streak
      const dayIdx = w * 7 + d;
      const hash = ((dayIdx * 2654435761) >>> 0) % 100;
      let count = 0;
      if (w >= 28 && w <= 30 && !(w === 30 && d > 4)) {
        // 19-day longest streak sample
        count = 2 + (hash % 7);
      } else if (w === 52 && d >= 1 && d <= 6) {
        count = 1 + (hash % 5);
      } else if (hash > 44) {
        count = hash > 88 ? 8 : hash > 72 ? 4 : 2;
      }
      if (cursor > endDate) {
        count = 0;
      }
      totalContributions += count;
      const level =
        count === 0
          ? 'NONE'
          : count <= 2
            ? 'FIRST_QUARTILE'
            : count <= 4
              ? 'SECOND_QUARTILE'
              : count <= 7
                ? 'THIRD_QUARTILE'
                : 'FOURTH_QUARTILE';
      contributionDays.push({
        date: dateStr,
        contributionCount: count,
        contributionLevel: level,
        weekday: d
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push({ contributionDays });
  }

  return { totalContributions, weeks };
}

export async function loadGithubData(rootDir) {
  const dataPath = path.join(rootDir, 'profile/data/github.json');
  try {
    const raw = await fs.readFile(dataPath, 'utf8');
    const parsed = JSON.parse(raw);
    return { isSample: false, data: parsed };
  } catch {
    return {
      isSample: true,
      data: {
        fetchedAt: null,
        username: 'Sample',
        stats: {
          commits: 412,
          prs: 28,
          issues: 14,
          stars: 19,
          repos: 32,
          followers: 12
        },
        languages: [
          { name: 'TypeScript', size: 420000, percentage: 42 },
          { name: 'Python', size: 310000, percentage: 31 },
          { name: 'JavaScript', size: 140000, percentage: 14 },
          { name: 'PHP', size: 80000, percentage: 8 },
          { name: 'CSS', size: 50000, percentage: 5 }
        ],
        calendar: buildSampleCalendar()
      }
    };
  }
}

export function computeStreaks(calendar) {
  const days = [];
  for (const week of calendar?.weeks || []) {
    for (const day of week.contributionDays || []) {
      days.push(day);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let longest = { count: 0, start: null, end: null, dates: new Set() };
  let runCount = 0;
  let runStart = null;
  let runDates = [];

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      runDates.push(day.date);
      if (runCount >= longest.count) {
        longest = {
          count: runCount,
          start: runStart,
          end: day.date,
          dates: new Set(runDates)
        };
      }
    } else {
      runCount = 0;
      runStart = null;
      runDates = [];
    }
  }

  // Current streak: trailing active days ending today or yesterday (last non-future day)
  let current = { count: 0, start: null, end: null };
  if (days.length > 0) {
    let idx = days.length - 1;
    // Allow today (last day) to have 0 contributions if yesterday was active
    if (days[idx].contributionCount === 0 && idx > 0 && days[idx - 1].contributionCount > 0) {
      idx -= 1;
    }
    if (days[idx].contributionCount > 0) {
      current.end = days[idx].date;
      while (idx >= 0 && days[idx].contributionCount > 0) {
        current.start = days[idx].date;
        current.count += 1;
        idx -= 1;
      }
    }
  }

  return {
    totalContributions: calendar?.totalContributions ?? days.reduce((s, d) => s + d.contributionCount, 0),
    longest,
    current,
    rangeStart: days[0]?.date ?? null,
    rangeEnd: days[days.length - 1]?.date ?? null
  };
}
