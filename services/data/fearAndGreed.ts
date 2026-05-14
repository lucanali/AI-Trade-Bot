export type FearAndGreedData = {
  score: number;
  label: string;
  trend: "Rising" | "Falling" | "Stable";
  previousScore: number;
  weeklyAverage: number;
};

const FEAR_AND_GREED_API_URL = "https://api.alternative.me/fng/?limit=7";
const CACHE_TTL_MS = 60 * 60 * 1000;

let cachedFearAndGreed: { data: FearAndGreedData; fetchedAt: number } | null = null;

const DEFAULT_FEAR_AND_GREED_DATA: FearAndGreedData = {
  score: 50,
  label: "Neutral",
  trend: "Stable",
  previousScore: 50,
  weeklyAverage: 50
};

function toSafeNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function deriveLabelFromScore(score: number): string {
  if (score <= 20) return "Extreme Fear";
  if (score <= 45) return "Fear";
  if (score <= 55) return "Neutral";
  if (score <= 80) return "Greed";
  return "Extreme Greed";
}

function deriveTrend(todayScore: number, yesterdayScore: number): "Rising" | "Falling" | "Stable" {
  if (todayScore - yesterdayScore > 5) {
    return "Rising";
  }
  if (yesterdayScore - todayScore > 5) {
    return "Falling";
  }
  return "Stable";
}

export async function fetchFearAndGreedIndex(): Promise<FearAndGreedData> {
  const now = Date.now();
  if (cachedFearAndGreed && now - cachedFearAndGreed.fetchedAt < CACHE_TTL_MS) {
    return cachedFearAndGreed.data;
  }

  try {
    const response = await fetch(FEAR_AND_GREED_API_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    if (!response.ok) {
      throw new Error(`Fear and Greed API failed with status ${response.status}`);
    }

    const payload = (await response.json()) as {
      data?: Array<{ value?: string; value_classification?: string }>;
    };
    const points = payload.data ?? [];
    if (points.length === 0) {
      throw new Error("Fear and Greed API returned no data points.");
    }

    const scores = points.slice(0, 7).map((point) => toSafeNumber(point.value, 50));
    const todayScore = scores[0] ?? 50;
    const yesterdayScore = scores[1] ?? todayScore;
    const weeklyAverage = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    const label = points[0]?.value_classification?.trim() || deriveLabelFromScore(todayScore);

    const data: FearAndGreedData = {
      score: todayScore,
      label,
      trend: deriveTrend(todayScore, yesterdayScore),
      previousScore: yesterdayScore,
      weeklyAverage
    };

    cachedFearAndGreed = { data, fetchedAt: now };
    return data;
  } catch {
    cachedFearAndGreed = { data: DEFAULT_FEAR_AND_GREED_DATA, fetchedAt: now };
    return DEFAULT_FEAR_AND_GREED_DATA;
  }
}
