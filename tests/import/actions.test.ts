import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { start } from "workflow/api";
import { GET } from "@/app/api/imports/latest/route";
import { startImportAction } from "@/app/import/actions";
import { type Db, setDb } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { getImportPayload, getLatestImport } from "@/server/import/jobs";
import { importWorkflow } from "@/workflows/import";
import { addUser } from "../helpers/seed";

const session = vi.hoisted(() => ({ userId: null as string | null }));

vi.mock("@/server/auth/session", () => ({ getUserId: async () => session.userId }));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
// Only works inside a Next.js request.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  setDb(db);
  await addUser(db, "a");
  session.userId = "a";
  vi.stubEnv("MAL_MOCK", "1");
  vi.mocked(start)
    .mockReset()
    .mockResolvedValue({ runId: "run-1" } as never);
});

afterEach(() => {
  setDb(undefined);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function submit(fields: Record<string, string | File>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return startImportAction(null, form);
}

const xmlFile = (content: string | Uint8Array<ArrayBuffer>) => new File([content], "list.xml");
const exportXml = () => readFileSync("tests/import/fixtures/mal-export.xml", "utf8");

describe("startImportAction", () => {
  it("starts an import by username", async () => {
    expect(await submit({ source: "anilist", username: " fixture_user " })).toEqual({ ok: true });
    const job = await getLatestImport(db, "a");
    expect(job).toMatchObject({
      source: "anilist",
      externalUsername: "fixture_user",
      status: "running",
      runId: "run-1",
    });
    expect(start).toHaveBeenCalledExactlyOnceWith(importWorkflow, [job!.id]);
  });

  it("reads an export file before starting", async () => {
    expect(await submit({ source: "mal_xml", file: xmlFile(exportXml()) })).toEqual({ ok: true });
    const job = await getLatestImport(db, "a");
    expect(await getImportPayload(db, job!.id)).toHaveLength(4);
  });

  const mangaExport = () =>
    xmlFile(exportXml().replace("<user_export_type>1", "<user_export_type>2"));
  const username = "fixture_user";

  it.each([
    ["a username with spaces", { source: "anilist", username: "a b" }, "invalid_username"],
    ["no username", { source: "mal" }, "invalid_username"],
    ["a manga export", { source: "mal_xml", file: mangaExport() }, "invalid_file"],
    ["another kind of file", { source: "mal_xml", file: xmlFile("hello") }, "invalid_file"],
    ["an empty file", { source: "mal_xml", file: xmlFile("") }, "invalid_file"],
    ["no file", { source: "mal_xml" }, "invalid_file"],
    [
      "an export without anime",
      { source: "mal_xml", file: xmlFile(exportXml().replace(/<anime>[\s\S]*<\/anime>/, "")) },
      "empty_list",
    ],
    [
      "a file over 4 MB",
      { source: "mal_xml", file: xmlFile(new Uint8Array(4 * 1024 * 1024 + 1)) },
      "file_too_large",
    ],
    ["an unknown source", { source: "kitsu", username }, "unexpected"],
  ])("refuses %s without creating a job", async (_name, fields, error) => {
    expect(await submit(fields as Record<string, string | File>)).toEqual({ ok: false, error });
    expect(await getLatestImport(db, "a")).toBeNull();
    expect(start).not.toHaveBeenCalled();
  });

  it("refuses signed-out visitors", async () => {
    session.userId = null;
    expect(await submit({ source: "anilist", username })).toEqual({
      ok: false,
      error: "unauthorized",
    });
    expect(start).not.toHaveBeenCalled();
  });

  it("refuses a second import while one is active", async () => {
    await submit({ source: "anilist", username });
    expect(await submit({ source: "anilist", username })).toEqual({
      ok: false,
      error: "already_running",
    });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("refuses MyAnimeList usernames without a client id", async () => {
    vi.stubEnv("MAL_MOCK", "");
    vi.stubEnv("MAL_CLIENT_ID", "");
    expect(await submit({ source: "mal", username })).toEqual({
      ok: false,
      error: "mal_not_configured",
    });
  });

  it("fails the job when the workflow cannot start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(start).mockRejectedValue(new Error("queue down"));
    expect(await submit({ source: "anilist", username })).toEqual({
      ok: false,
      error: "unexpected",
    });
    expect(await getLatestImport(db, "a")).toMatchObject({
      status: "error",
      errorCode: "unexpected",
    });
  });
});

describe("GET /api/imports/latest", () => {
  it("needs a session", async () => {
    session.userId = null;
    expect((await GET()).status).toBe(401);
  });

  it("returns only the caller's newest import", async () => {
    expect(await (await GET()).json()).toEqual({ job: null });
    await submit({ source: "anilist", username: "fixture_user" });
    expect((await (await GET()).json()).job).toMatchObject({ status: "running", processed: 0 });
    await addUser(db, "b");
    session.userId = "b";
    expect(await (await GET()).json()).toEqual({ job: null });
  });
});
