import { generate, profile as publishedProfile } from "./research.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  evaluate,
  material,
  pairedSignals,
  parse,
  plan,
  scenarios,
} from "./daily.mjs";

const repeat = (n) => Array(10).fill(n);
test("six-day rotation uses distinct seed blocks and repeats deterministically", () => {
  const days = [1, 2, 3, 4, 5, 6, 7].map((i) => plan("2027-01-0" + i));
  assert.equal(new Set(days.map((d) => d.scenario)).size, 6);
  assert.equal(days[0].scenario, days[6].scenario);
  assert.equal(days[1].seed - days[0].seed, 10);
  assert.deepEqual(days[0], plan("2027-01-01"));
  assert.throws(() => plan("2027-02-30"));
});
test("gate requires magnitude and directional agreement, including regressions", () => {
  assert(material(repeat(-5), repeat(0), 5));
  assert(material(repeat(10), repeat(0), 10));
  assert(!material(repeat(14.99), repeat(10), 5));
  assert(!material([...Array(8).fill(40), 0, 0], repeat(0), 10));
  assert(material([...Array(9).fill(40), 0], repeat(0), 10));
});
const reference = (key) =>
  readFileSync("results/corridor/reference/" + key + ".csv", "utf8");
test("all reference trials validate and incomplete, duplicate or corrupted results fail closed", () => {
  for (const scenario of scenarios) parse(reference(scenario), scenario, 1000);
  const key = scenarios[0],
    csv = reference(key),
    lines = csv.trim().split(/\r?\n/);
  assert.throws(() => parse(lines.slice(0, -1).join("\n"), key));
  lines[2] = lines[1];
  assert.throws(() => parse(lines.join("\n"), key));
  assert.throws(() => parse(csv.replace("FIXED,0,", "FIXED,0,NaN"), key));
  assert.throws(() => parse(csv, key, 2000));
});
test("unchanged observations skip, a material shift writes one snapshot and replay skips", (t) => {
  const root = mkdtempSync(join(tmpdir(), "flow-daily-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const out = join(root, "report"),
    day = "2027-01-01";
  const { scenario, seed } = plan(day);
  mkdirSync(join(root, "reference"));
  const file = scenario + ".csv";
  const csv = reference(scenario);
  writeFileSync(join(root, "reference", file), csv);
  // Local fixtures only. Shift all ten adaptive wait observations to exercise publication.
  const batch = (delta) =>
    csv
      .trim()
      .split(/\r?\n/)
      .map((line, i) => {
        if (!i) return line;
        const fields = line.split(",");
        fields[2] = seed + Number(fields[2]) - 1000;
        if (fields[3] === "ADAPTIVE") fields[10] = Number(fields[10]) + delta;
        return fields.join(",");
      })
      .join("\n") + "\n";
  evaluate(root, out, day, batch(0), "test");
  assert(!existsSync(join(root, "latest")));
  assert(existsSync(join(out, "report.md")));
  evaluate(root, out, day, batch(100), "test");
  assert.equal(readFileSync(join(root, "latest", file), "utf8"), batch(100));
  const update = publishedProfile(join(root, "latest"), scenario, true);
  assert.equal(update.date, day);
  assert.equal(update.firstSeed, seed);
  const actual = parse(batch(100), scenario, seed)[0].get("ADAPTIVE-0");
  assert.equal(
    update.rows.find((r) => r.mode === "ADAPTIVE" && r.share === 0)
      .trials[0][1],
    actual.wait,
  );
  assert.match(
    evaluate(root, out, day, batch(100), "test"),
    /No material shift/,
  );
});

for (const profile of scenarios) {
  test(
    profile + " isolates controller effects at each available driver mix",
    () => {
      const blocks = parse(reference(profile), profile, 1000);
      const comparisons = pairedSignals(blocks);
      assert.equal(comparisons.length, profile.endsWith("-100") ? 10 : 2);
      for (const row of comparisons) {
        assert.equal(row.more + row.same + row.less, 10);
        assert(Number.isFinite(row.sd) && row.sd >= 0);
        const fixed = blocks.reduce(
          (s, b) => s + b.get("FIXED-" + row.share).finished,
          0,
        );
        const treatment = blocks.reduce(
          (s, b) => s + b.get(row.mode + "-" + row.share).finished,
          0,
        );
        assert.equal(row.average, (treatment - fixed) / 10);
      }
    },
  );
}

test("public research feed includes every matched observation and archived trial", () => {
  const { reference: profiles, archive } = JSON.parse(generate());
  let count = 0;
  for (const scenario of scenarios) {
    const blocks = parse(reference(scenario), scenario, 1000);
    for (const row of profiles[scenario].rows) {
      const key = row.mode + "-" + row.share;
      assert.deepEqual(
        row.trials,
        blocks.map((block) => {
          const r = block.get(key);
          return [r.finished, r.wait, r.queue, r.pending, r.travel, r.p95];
        }),
      );
      count += row.trials.length;
    }
  }
  assert.equal(count, 580);
  assert.equal(
    archive.flatMap((s) => s.rows).reduce((n, row) => n + row.count, 0),
    220,
  );
});
