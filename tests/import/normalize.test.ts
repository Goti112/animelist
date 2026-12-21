import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { AniListListEntry } from "@/server/anilist/client";
import {
  dedupeEntries,
  fromAniList,
  fromMalApi,
  type ImportedEntry,
  InvalidImportFileError,
  type MalApiListItem,
  parseMalExport,
} from "@/server/import/normalize";
import userList from "./fixtures/anilist-user-list.json";
import page1 from "./fixtures/mal-animelist-page1.json";
import page2 from "./fixtures/mal-animelist-page2.json";

const malItems = [...page1.data, ...page2.data] as MalApiListItem[];
const exportXml = readFileSync("tests/import/fixtures/mal-export.xml");
const [frierenList, onePieceList] = userList.entries as AniListListEntry[];

function malItem(listStatus: Partial<MalApiListItem["list_status"]>): MalApiListItem {
  return {
    node: { id: 1, title: "Show" },
    list_status: { status: "watching", score: 0, num_episodes_watched: 0, is_rewatching: false, ...listStatus },
  };
}

function aniListEntry(overrides: Partial<AniListListEntry>): AniListListEntry {
  return { ...frierenList, ...overrides };
}

function rejectionReason(file: Uint8Array) {
  try {
    parseMalExport(file);
  } catch (error) {
    if (error instanceof InvalidImportFileError) return error.reason;
    throw error;
  }
  return "accepted";
}

describe("fromMalApi", () => {
  it("maps a completed show and drops an incomplete finish date", () => {
    expect(fromMalApi(malItems[0])).toEqual({
      malId: 52991,
      anilistId: null,
      title: "Sousou no Frieren",
      status: "completed",
      progress: 28,
      scoreX10: 90,
      startedAt: "2023-10-01",
      finishedAt: null,
    });
  });

  it("treats score 0 as no score", () => {
    expect(fromMalApi(malItems[1]).scoreX10).toBeNull();
  });

  it.each([
    ["on_hold", "paused"],
    ["plan_to_watch", "planning"],
    ["dropped", "dropped"],
    ["watching", "watching"],
  ])("maps status %s to %s", (status, expected) => {
    expect(fromMalApi(malItem({ status })).status).toBe(expected);
  });

  it("counts a rewatch as completed", () => {
    expect(fromMalApi(malItem({ status: "watching", is_rewatching: true })).status).toBe(
      "completed",
    );
  });
});

describe("fromAniList", () => {
  it("maps an entry with its media ids and dates", () => {
    expect(fromAniList(frierenList)).toEqual({
      malId: 52991,
      anilistId: 154587,
      title: "Frieren: Beyond Journey’s End",
      status: "completed",
      progress: 28,
      scoreX10: 95,
      startedAt: "2023-10-01",
      finishedAt: "2024-03-23",
    });
    expect(fromAniList(onePieceList)).toMatchObject({
      status: "watching",
      scoreX10: null,
      startedAt: null,
    });
  });

  it.each([
    [9.3, 95],
    [7.2, 70],
    [0.3, 10],
    [10, 100],
    [0, null],
  ])("rounds score %d to %j", (score, expected) => {
    expect(fromAniList(aniListEntry({ score })).scoreX10).toBe(expected);
  });

  it.each([
    ["REPEATING", "completed"],
    ["PLANNING", "planning"],
    ["PAUSED", "paused"],
    ["DROPPED", "dropped"],
  ] as const)("maps status %s to %s", (status, expected) => {
    expect(fromAniList(aniListEntry({ status })).status).toBe(expected);
  });

  it("keeps only complete dates", () => {
    const entry = aniListEntry({
      startedAt: { year: 2024, month: 3, day: null },
      completedAt: { year: 2024, month: 2, day: 30 },
    });
    expect(fromAniList(entry)).toMatchObject({ startedAt: null, finishedAt: null });
  });
});

describe("parseMalExport", () => {
  it("reads every anime of a plain export", () => {
    const entries = parseMalExport(exportXml);
    expect(entries.map((e) => e.malId)).toEqual([52991, 21, 99999999, 205]);
    expect(entries[0]).toEqual({
      malId: 52991,
      anilistId: null,
      title: "Sousou no Frieren",
      status: "completed",
      progress: 28,
      scoreX10: 90,
      startedAt: "2023-10-01",
      finishedAt: "2024-03-23",
    });
    expect(entries[1]).toMatchObject({ status: "watching", startedAt: null, scoreX10: null });
    expect(entries[2].status).toBe("planning");
    expect(entries[3].status).toBe("completed");
  });

  it("reads a gzipped export the same way", () => {
    expect(parseMalExport(gzipSync(exportXml))).toEqual(parseMalExport(exportXml));
  });

  it("reads an export with a single anime", () => {
    const single = exportXml.toString().replace(/<anime>[\s\S]*<\/anime>/, (all) =>
      all.slice(0, all.indexOf("</anime>") + "</anime>".length),
    );
    expect(parseMalExport(Buffer.from(single))).toHaveLength(1);
  });

  it.each([
    ["a manga export", Buffer.from(exportXml.toString().replace("<user_export_type>1", "<user_export_type>2")), "manga_export"],
    ["unrelated XML", Buffer.from("<foo/>"), "not_mal_export"],
    ["text", Buffer.from("hello"), "not_mal_export"],
    ["an empty file", Buffer.alloc(0), "empty"],
    ["a file over 4 MB", Buffer.alloc(5 * 1024 * 1024, 32), "too_large"],
    ["a gzip that inflates past 40 MB", gzipSync(Buffer.alloc(41 * 1024 * 1024, 32)), "too_large"],
  ])("rejects %s", (_name, file, reason) => {
    expect(rejectionReason(file)).toBe(reason);
  });

  const exportOf = (body: string) =>
    Buffer.from(
      `<myanimelist><myinfo><user_export_type>1</user_export_type></myinfo>${body}</myanimelist>`,
    );
  const animeXml = (id: number | string, title = "Show") =>
    `<anime><series_animedb_id>${id}</series_animedb_id><series_title>${title}</series_title></anime>`;

  it("rejects a truncated export", () => {
    const cut = exportXml.subarray(0, exportXml.length - 200);
    expect(rejectionReason(cut)).toBe("not_mal_export");
  });

  it("ignores ids that cannot be real", () => {
    const file = exportOf([0, -1, "x", 99999999999, 7].map((id) => animeXml(id)).join(""));
    expect(parseMalExport(file).map((e) => e.malId)).toEqual([7]);
  });

  it("strips characters Postgres cannot store from titles", () => {
    expect(parseMalExport(exportOf(animeXml(7, "A\0B")))[0].title).toBe("AB");
  });

  it("answers fast to small files that unzip into millions of tags", () => {
    const started = performance.now();
    const tags = gzipSync(exportOf("<anime/>".repeat(4_000_000)));
    const ids = gzipSync(exportOf("<anime><series_animedb_id>1</series_animedb_id></anime>".repeat(400_000)));
    expect(rejectionReason(tags)).toBe("accepted");
    expect(rejectionReason(ids)).toBe("too_large");
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it("never expands entities from a DOCTYPE", () => {
    const hostile = exportXml
      .toString()
      .replace("<myanimelist>", '<!DOCTYPE x [<!ENTITY e "boom">]>\n<myanimelist>')
      .replace("<![CDATA[One Piece]]>", "&e;");
    let entries: ImportedEntry[] = [];
    try {
      entries = parseMalExport(Buffer.from(hostile));
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidImportFileError);
    }
    expect(entries.some((e) => e.title.includes("boom"))).toBe(false);
  });
});

describe("dedupeEntries", () => {
  const base = fromAniList(frierenList);

  it("keeps one entry per show, the furthest along", () => {
    const result = dedupeEntries([
      { ...base, status: "watching", progress: 3 },
      { ...base, status: "watching", progress: 10 },
    ]);
    expect(result).toEqual([{ ...base, status: "watching", progress: 10 }]);
  });

  it("prefers completed over more progress", () => {
    const result = dedupeEntries([
      { ...base, status: "watching", progress: 10 },
      { ...base, status: "completed", progress: 5 },
    ]);
    expect(result).toEqual([{ ...base, status: "completed", progress: 5 }]);
  });

  it("falls back to the MAL id when there is no AniList id", () => {
    const mal = fromMalApi(malItems[0]);
    expect(dedupeEntries([mal, { ...mal, progress: 1 }])).toHaveLength(1);
    expect(dedupeEntries([mal, fromMalApi(malItems[1])])).toHaveLength(2);
  });
});
