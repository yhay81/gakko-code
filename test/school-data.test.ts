import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

type School = {
  a: string;
  b: string;
  c: string;
  d: string;
  f: string;
  m: string[];
  n: string;
  o: string;
  p: string;
  t: string;
  z: string;
};
type Shard = {
  p: { id: string; name: string; region: string };
  schools: School[];
};
type Index = {
  branches: Record<string, string>;
  owners: Record<string, string>;
  prefectures: Array<{
    active: number;
    closed: number;
    invalidPostal: number;
    id: string;
    name: string;
    region: string;
    total: number;
  }>;
  schoolTypes: Record<string, string>;
  source: {
    active: number;
    asOf: string;
    closed: number;
    migrationRecords: number;
    migrationTargets: number;
    published: string;
    sources: Record<string, { bytes: number; rows: number; sha256: string; url: string }>;
    totalRows: number;
  };
};

const dataDirectory = resolve(process.cwd(), "public/data");
const index = JSON.parse(readFileSync(resolve(dataDirectory, "index.json"), "utf8")) as Index;
const shardFiles = readdirSync(dataDirectory)
  .filter((name) => /^\d{2}\.json$/u.test(name))
  .sort();
const shards = shardFiles.map(
  (name) => JSON.parse(readFileSync(resolve(dataDirectory, name), "utf8")) as Shard,
);
const schools = shards.flatMap((shard) => shard.schools);

describe("official MEXT school-code directory", () => {
  it("contains the verified provisional source files and hashes", () => {
    expect(index.source).toMatchObject({
      active: 55593,
      asOf: "2026-05-01",
      closed: 4692,
      invalidPostal: 3,
      migrationRecords: 2059,
      migrationTargets: 2067,
      published: "2026-05-29",
      totalRows: 60285,
    });
    expect(index.source.sources.east).toMatchObject({
      bytes: 4447357,
      rows: 34464,
      sha256: "afd8a123bcf53703a6239cf76420e090af28fa954d0f93ac90d2d2c17d9b091b",
    });
    expect(index.source.sources.west).toMatchObject({
      bytes: 3190537,
      rows: 24594,
      sha256: "867dfe2f14644033d5b8c85081f8cf653ee0edfdd4d0245aba17a8beec3dc36f",
    });
    expect(index.source.sources.university).toMatchObject({
      bytes: 146688,
      rows: 1227,
      sha256: "12fec888e7eb37f4caee64f7428e7dce1f8efb1f1f3cc73ebf31818a37b29ebd",
    });
  });

  it("splits all 60,285 unique codes across 47 matching prefecture shards", () => {
    expect(shardFiles).toEqual(
      Array.from(
        { length: 47 },
        (_unused, index_) => `${String(index_ + 1).padStart(2, "0")}.json`,
      ),
    );
    expect(index.prefectures).toHaveLength(47);
    expect(schools).toHaveLength(60285);
    expect(new Set(schools.map((school) => school.c)).size).toBe(60285);
    expect(index.prefectures.reduce((sum, prefecture) => sum + prefecture.active, 0)).toBe(55593);
    expect(index.prefectures.reduce((sum, prefecture) => sum + prefecture.closed, 0)).toBe(4692);
    shards.forEach((shard, index_) => {
      expect(shard.p.id).toBe(index.prefectures[index_].id);
      expect(shard.schools).toHaveLength(index.prefectures[index_].total);
    });
  });

  it("ships only approved public fields with valid code dimensions", () => {
    expect(Object.keys(index.schoolTypes)).toHaveLength(13);
    schools.forEach((school) => {
      expect(Object.keys(school).sort()).toEqual([
        "a",
        "b",
        "c",
        "d",
        "f",
        "m",
        "n",
        "o",
        "p",
        "t",
        "z",
      ]);
      expect(school.c).toMatch(/^[A-H][0-9]{12}$/u);
      expect(index.schoolTypes[school.t]).toBeTruthy();
      expect(index.owners[school.o]).toBeTruthy();
      expect(index.branches[school.b]).toBeTruthy();
      expect(school.n.length).toBeGreaterThan(0);
      expect(school.a.length).toBeGreaterThan(0);
      expect(school.z === "" || /^\d{7}$/u.test(school.z)).toBe(true);
      school.m.forEach((target) => expect(target).toMatch(/^[A-H][0-9]{12}$/u));
    });
    expect(schools.filter((school) => !school.z)).toHaveLength(3);
  });

  it("retains a known active university and multi-target closed school", () => {
    const tokyo = shards[12];
    expect(tokyo.schools.find((school) => school.c === "F113110102700")).toMatchObject({
      d: "",
      n: "東京大学",
      o: "1",
      t: "F1",
      z: "1130033",
    });
    expect(tokyo.schools.find((school) => school.c === "B113212300099")).toMatchObject({
      d: "2023-05-01",
      m: ["B113212300106", "B113212300071"],
      n: "江戸川区立第二松江小学校",
    });
  });

  it("keeps regional static delivery within budget", () => {
    const sizes = shardFiles.map((name) => statSync(resolve(dataDirectory, name)).size);
    expect(Math.max(...sizes)).toBeLessThan(900_000);
    expect(
      sizes.reduce((sum, size) => sum + size, statSync(resolve(dataDirectory, "index.json")).size),
    ).toBeLessThan(12_000_000);
  });
});
