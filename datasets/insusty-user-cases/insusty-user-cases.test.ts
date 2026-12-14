import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { detDatasetDir, loadDetDataset } from "../insusty-builtin/dataset.ts";
import { hasRawSecretPrefix } from "../insusty-builtin/defang.ts";
import type { DetCaseSource } from "../insusty-builtin/schema.ts";

const dir = detDatasetDir("insusty-user-cases")!;
const sources = (["en", "fr"] as const).flatMap((lang) =>
  readFileSync(join(dir, `${lang}.jsonl`), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as DetCaseSource),
);

test("the user-cases suite loads with detbench's own validation", () => {
  const { dataset, issues } = loadDetDataset(dir);
  assert.deepEqual(issues, []);
  assert.equal(dataset?.cases.length, sources.length);
});

test("every case says where its wording comes from, with a src_ tag", () => {
  for (const c of sources) {
    assert.ok(c.source?.trim(), `${c.id}: no source`);
    const tags = (c.tags ?? []).filter((t) => t.startsWith("src_"));
    assert.equal(tags.length, 1, `${c.id}: exactly one src_ tag`);
    if (tags[0] === "src_nemotron")
      assert.match(c.source!, /Nemotron-PII.*CC BY 4\.0.*b70ffaf/);
    if (tags[0] === "src_gretel")
      assert.match(c.source!, /Gretel.*Apache-2\.0.*7b844d1/);
    if (tags[0] === "src_handwritten") assert.match(c.source!, /^hand-written/);
  }
});

test("it only scores passwords and phone numbers, and keeps hard negatives", () => {
  const categories = new Set(
    sources.flatMap((c) => Object.values(c.items ?? {}).map((i) => i.category)),
  );
  assert.deepEqual([...categories].sort(), ["PHONE", "SECRET"]);
  assert.ok(sources.filter((c) => !Object.keys(c.items ?? {}).length).length);
});

test("no raw secret-looking prefix (it would trip secret scanners)", () => {
  for (const lang of ["en", "fr"])
    assert.equal(
      hasRawSecretPrefix(readFileSync(join(dir, `${lang}.jsonl`), "utf8")),
      false,
    );
});

test("detDatasetDir knows the two detbench datasets only", () => {
  assert.ok(
    detDatasetDir("insusty-builtin")?.endsWith("insusty-builtin/cases"),
  );
  assert.equal(detDatasetDir("tab"), undefined);
});
