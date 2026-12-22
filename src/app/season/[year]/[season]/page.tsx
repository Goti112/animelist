import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SeasonGrid, SeasonSwitch } from "@/components/season/SeasonGrid";
import { GridSkeleton } from "@/components/ui/Skeletons";
import { isSeason, seasonLabel } from "@/lib/season";
import type { SeasonOfYear } from "@/server/catalog/browse";

type Props = PageProps<"/season/[year]/[season]">;

async function parse(params: Props["params"]): Promise<SeasonOfYear | null> {
  const { year, season } = await params;
  const name = season.toUpperCase();
  return /^(19|20)\d\d$/.test(year) && isSeason(name) ? { year: Number(year), season: name } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const current = await parse(params);
  return current ? { title: `${seasonLabel(current.season, current.year)} anime` } : {};
}

async function PastSeason({ params, searchParams }: Props) {
  await connection();
  const current = await parse(params);
  if (!current) notFound();
  const { page } = await searchParams;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">{seasonLabel(current.season, current.year)}</h1>
        <SeasonSwitch current={current} />
      </div>
      <SeasonGrid current={current} page={Number(page ?? 1)} />
    </>
  );
}

export default function PastSeasonPage(props: Props) {
  return (
    <main className="page flex flex-col gap-6">
      <Link href="/season" className="text-link w-fit text-sm">
        This week
      </Link>
      <Suspense fallback={<GridSkeleton />}>
        <PastSeason {...props} />
      </Suspense>
    </main>
  );
}
