import { beforeEach, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/test-db";
import { follow } from "@/server/social/follows";
import { getFollowedEntries } from "@/server/social/friends";
import { addPeople, addShow, list, makePrivate } from "../helpers/people";

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

it("tells what the people one follows think of a show, never private people or adult shows", async () => {
  await addPeople(db, "me", "ana", "ben", "cat", "stranger");
  for (const name of ["ana", "ben", "cat"]) await follow(db, "id-me", name);
  await makePrivate(db, "cat");
  const show = await addShow(db, "Show");
  const adult = await addShow(db, "Adult", { isAdult: true });
  await list(db, "me", show);
  await list(db, "ana", show, { status: "watching", progress: 3 });
  await list(db, "ben", show, { scoreX10: 90 });
  await list(db, "cat", show, { scoreX10: 10 });
  await list(db, "stranger", show);
  await list(db, "ana", adult);

  expect(await getFollowedEntries(db, "id-me", show)).toEqual([
    { username: "ben", status: "completed", progress: 0, scoreX10: 90 },
    { username: "ana", status: "watching", progress: 3, scoreX10: null },
  ]);
  expect(await getFollowedEntries(db, "id-me", adult)).toEqual([]);
});
