import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { CACHE_TAGS, FOUNDED_YEAR } from "@powlshaw/contracts";
import {
  HomeEditorialExperience,
  type UnifiedChronicleYearRow,
} from "@/components/editorial/HomeEditorialExperience";
import { formatSiteCopy, P3_UI_COPY } from "@/config/site-copy";
import { getResolvedSiteCopyCached } from "@/lib/ui/site-copy-server";
import { getDatabase } from "@/server/db";
import { getHomePageData } from "@/server/queries/home";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const copy = await getResolvedSiteCopyCached();
  return {
    title: copy.pages.home.offseasonTitle,
    description: copy.chrome.siteDescription,
    robots: { index: true, follow: true },
  };
}

interface RawEventYearItem {
  readonly slug: string;
  readonly title: string;
  readonly category: string;
  readonly editionNumber: number | null;
  readonly year: number;
}

async function getUnifiedChronicleRowsCached(): Promise<UnifiedChronicleYearRow[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.home());

  const handle = await getDatabase();
  const res = await handle.client.execute({
    sql: `SELECT slug, title, category, edition_number,
                 COALESCE(writing_deadline_at, created_at) AS ref_date
            FROM events
           ORDER BY edition_number DESC, ref_date DESC, id ASC`,
    args: [],
  });

  const byYear = new Map<
    number,
    {
      mainEdition: UnifiedChronicleYearRow["mainEdition"];
      specialEvents: Array<{ slug: string; title: string; href: string }>;
    }
  >();

  const currentYear = 2026;
  for (let y = currentYear; y >= FOUNDED_YEAR; y -= 1) {
    byYear.set(y, { mainEdition: null, specialEvents: [] });
  }

  for (const row of res.rows) {
    const rec = row as Record<string, unknown>;
    const slug = typeof rec["slug"] === "string" ? rec["slug"] : "";
    const title = typeof rec["title"] === "string" ? rec["title"] : "";
    const category = typeof rec["category"] === "string" ? rec["category"] : "";
    const editionRaw = rec["edition_number"];
    const editionNumber =
      typeof editionRaw === "number" && Number.isFinite(editionRaw) ? editionRaw : null;
    const refDate = typeof rec["ref_date"] === "string" ? rec["ref_date"] : "";
    const parsedYear = Number.parseInt(refDate.slice(0, 4), 10);
    // Align 1st..10th editions cleanly onto 2017..2026 if historical migration timestamps share import date
    let year =
      Number.isInteger(parsedYear) && parsedYear >= FOUNDED_YEAR ? parsedYear : currentYear;
    if (
      category === "powlshaw_main" &&
      editionNumber !== null &&
      editionNumber >= 1 &&
      editionNumber <= 10
    ) {
      const expectedYear = FOUNDED_YEAR + editionNumber - 1;
      const existingSlot = byYear.get(year);
      if (existingSlot?.mainEdition !== null || year === currentYear) {
        year = expectedYear;
      }
    }

    const item: RawEventYearItem = { slug, title, category, editionNumber, year };
    let bucket = byYear.get(item.year);
    if (!bucket) {
      bucket = { mainEdition: null, specialEvents: [] };
      byYear.set(item.year, bucket);
    }

    if (item.category === "powlshaw_main" && item.editionNumber !== null) {
      if (!bucket.mainEdition) {
        bucket.mainEdition = {
          editionNumber: item.editionNumber,
          title:
            item.title ||
            formatSiteCopy(P3_UI_COPY.home.chronicleEditionTemplate, { n: item.editionNumber }),
          href: `/powlshaw?edition=${item.editionNumber}`,
        };
      }
    } else if (item.slug && item.title) {
      bucket.specialEvents.push({
        slug: item.slug,
        title: item.title,
        href: `/events/${encodeURIComponent(item.slug)}`,
      });
    }
  }

  return [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, bucket]) => ({
      year,
      mainEdition: bucket.mainEdition,
      specialEvents: bucket.specialEvents,
      specialCount: bucket.specialEvents.length,
    }));
}

export default async function HomePage() {
  const [data, chronicleRows, siteCopy] = await Promise.all([
    getHomePageData(),
    getUnifiedChronicleRowsCached(),
    getResolvedSiteCopyCached(),
  ]);

  return (
    <HomeEditorialExperience
      data={data}
      chronicleRows={chronicleRows}
      initialClockQuote={null}
      siteCopy={siteCopy}
    />
  );
}
