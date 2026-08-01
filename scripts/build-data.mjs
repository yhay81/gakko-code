import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const [eastPath, westPath, universityPath, outputDirectory = "public/data"] = process.argv.slice(2);
if (!eastPath || !westPath || !universityPath) {
  throw new Error(
    "Usage: node scripts/build-data.mjs <east.csv> <west.csv> <university.csv> [output]",
  );
}

const prefectures = [
  ["01", "北海道", "北海道・東北"],
  ["02", "青森県", "北海道・東北"],
  ["03", "岩手県", "北海道・東北"],
  ["04", "宮城県", "北海道・東北"],
  ["05", "秋田県", "北海道・東北"],
  ["06", "山形県", "北海道・東北"],
  ["07", "福島県", "北海道・東北"],
  ["08", "茨城県", "関東"],
  ["09", "栃木県", "関東"],
  ["10", "群馬県", "関東"],
  ["11", "埼玉県", "関東"],
  ["12", "千葉県", "関東"],
  ["13", "東京都", "関東"],
  ["14", "神奈川県", "関東"],
  ["15", "新潟県", "甲信越・北陸"],
  ["16", "富山県", "甲信越・北陸"],
  ["17", "石川県", "甲信越・北陸"],
  ["18", "福井県", "甲信越・北陸"],
  ["19", "山梨県", "甲信越・北陸"],
  ["20", "長野県", "甲信越・北陸"],
  ["21", "岐阜県", "東海"],
  ["22", "静岡県", "東海"],
  ["23", "愛知県", "東海"],
  ["24", "三重県", "東海"],
  ["25", "滋賀県", "近畿"],
  ["26", "京都府", "近畿"],
  ["27", "大阪府", "近畿"],
  ["28", "兵庫県", "近畿"],
  ["29", "奈良県", "近畿"],
  ["30", "和歌山県", "近畿"],
  ["31", "鳥取県", "中国"],
  ["32", "島根県", "中国"],
  ["33", "岡山県", "中国"],
  ["34", "広島県", "中国"],
  ["35", "山口県", "中国"],
  ["36", "徳島県", "四国"],
  ["37", "香川県", "四国"],
  ["38", "愛媛県", "四国"],
  ["39", "高知県", "四国"],
  ["40", "福岡県", "九州・沖縄"],
  ["41", "佐賀県", "九州・沖縄"],
  ["42", "長崎県", "九州・沖縄"],
  ["43", "熊本県", "九州・沖縄"],
  ["44", "大分県", "九州・沖縄"],
  ["45", "宮崎県", "九州・沖縄"],
  ["46", "鹿児島県", "九州・沖縄"],
  ["47", "沖縄県", "九州・沖縄"],
];

const schoolTypes = {
  A1: "幼稚園",
  A2: "幼保連携型認定こども園",
  B1: "小学校",
  C1: "中学校",
  C2: "義務教育学校",
  D1: "高等学校",
  D2: "中等教育学校",
  E1: "特別支援学校",
  F1: "大学",
  F2: "短期大学",
  G1: "高等専門学校",
  H1: "専修学校",
  H2: "各種学校",
};
const owners = { 1: "国立", 2: "公立", 3: "私立" };
const branches = { 1: "本校", 2: "分校", 9: "廃止" };
const rowsByPrefecture = new Map(prefectures.map(([id]) => [id, []]));
const compact = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .replaceAll(/\s+/gu, " ")
    .trim();
const cleanHeader = (value) =>
  String(value ?? "")
    .replaceAll(/\s+/gu, "")
    .trim();

const parseCsv = (value) => {
  const rows = [];
  let field = "";
  let quoted = false;
  let row = [];
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quoted) {
      if (character === '"' && value[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else field += character;
    } else if (character === '"') quoted = true;
    else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/u, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += character;
  }
  if (field || row.length) {
    row.push(field.replace(/\r$/u, ""));
    rows.push(row);
  }
  return rows;
};

const readSource = async (file, key, url) => {
  const bytes = await fs.readFile(file);
  const text = new TextDecoder("shift_jis").decode(bytes);
  const rows = parseCsv(text.replace(/^\uFEFF/u, ""));
  const metadata = rows.shift();
  const headers = rows.shift().map(cleanHeader);
  const columns = new Map(headers.map((header, index) => [header, index]));
  const records = rows
    .filter((row) => row.some((cell) => cell.trim()))
    .map((row) => ({
      get: (name) => compact(row[columns.get(name)]),
    }));
  return {
    bytes: bytes.byteLength,
    file: key,
    records,
    rows: records.length,
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    updated: metadata.at(-1),
    url,
  };
};

const sources = [
  await readSource(
    eastPath,
    "east",
    "https://www.mext.go.jp/content/20260529-mxt_chousa01-000011635_2.csv",
  ),
  await readSource(
    westPath,
    "west",
    "https://www.mext.go.jp/content/20260529-mxt_chousa01-000011635_4.csv",
  ),
  await readSource(
    universityPath,
    "university",
    "https://www.mext.go.jp/content/20260529-mxt_chousa01-000011635_6.csv",
  ),
];

const allCodes = new Set();
const counts = {
  active: 0,
  closed: 0,
  invalidPostal: 0,
  migrationRecords: 0,
  migrationTargets: 0,
  owners: {},
  types: {},
};
for (const source of sources) {
  for (const row of source.records) {
    const code = row.get("学校コード").toUpperCase();
    const prefectureId = row.get("都道府県番号").slice(0, 2);
    const type = row.get("学校種").slice(0, 2).toUpperCase();
    const owner = row.get("設置区分").slice(0, 1);
    const branch = row.get("本分校").slice(0, 1);
    const closed = row.get("属性情報廃止年月日");
    const migration = row.get("移行後の学校コード").toUpperCase();
    const migrationTargets = migration.split(/[、,\s]+/u).filter(Boolean);
    const rawPostal = row.get("郵便番号");
    const postal = /^\d{7}$/u.test(rawPostal) ? rawPostal : "";
    if (!/^[A-H][0-9A-Z]{12}$/u.test(code) || allCodes.has(code))
      throw new Error(`Missing, invalid, or duplicate school code: ${code}`);
    if (!rowsByPrefecture.has(prefectureId))
      throw new Error(`Unknown prefecture for ${code}: ${prefectureId}`);
    if (!schoolTypes[type]) throw new Error(`Unknown school type for ${code}: ${type}`);
    if (!owners[owner]) throw new Error(`Unknown owner for ${code}: ${owner}`);
    if (!branches[branch]) throw new Error(`Unknown main/branch status for ${code}: ${branch}`);
    if (migrationTargets.some((target) => !/^[A-H][0-9]{12}$/u.test(target)))
      throw new Error(`Invalid migration target for ${code}: ${migration}`);
    allCodes.add(code);
    if (closed) counts.closed += 1;
    else counts.active += 1;
    if (migrationTargets.length) counts.migrationRecords += 1;
    counts.migrationTargets += migrationTargets.length;
    if (!postal) counts.invalidPostal += 1;
    counts.types[type] = (counts.types[type] ?? 0) + 1;
    counts.owners[owner] = (counts.owners[owner] ?? 0) + 1;
    rowsByPrefecture.get(prefectureId).push({
      a: row.get("学校所在地"),
      b: branch,
      c: code,
      d: closed,
      f: row.get("属性情報設定年月日"),
      m: migrationTargets,
      n: row.get("学校名"),
      o: owner,
      p: row.get("旧学校調査番号"),
      t: type,
      z: postal,
    });
  }
}

if (allCodes.size !== 60285) throw new Error(`Expected 60,285 rows, received ${allCodes.size}`);
if (
  counts.active !== 55593 ||
  counts.closed !== 4692 ||
  counts.invalidPostal !== 3 ||
  counts.migrationRecords !== 2059 ||
  counts.migrationTargets !== 2067
)
  throw new Error(`Unexpected lifecycle totals: ${JSON.stringify(counts)}`);

await fs.mkdir(outputDirectory, { recursive: true });
const prefectureIndex = [];
for (const [id, name, region] of prefectures) {
  const schools = rowsByPrefecture.get(id);
  schools.sort(
    (left, right) =>
      Number(Boolean(left.d)) - Number(Boolean(right.d)) ||
      left.t.localeCompare(right.t) ||
      left.n.localeCompare(right.n, "ja"),
  );
  prefectureIndex.push({
    active: schools.filter((school) => !school.d).length,
    closed: schools.filter((school) => school.d).length,
    id,
    name,
    region,
    total: schools.length,
  });
  await fs.writeFile(
    path.join(outputDirectory, `${id}.json`),
    JSON.stringify({ p: { id, name, region }, schools }),
    "utf8",
  );
}

const sourceSummary = Object.fromEntries(
  sources.map(({ records: _records, ...source }) => [source.file, source]),
);
const index = {
  branches,
  owners,
  prefectures: prefectureIndex,
  schoolTypes,
  source: {
    active: counts.active,
    asOf: "2026-05-01",
    closed: counts.closed,
    downloadPage: "https://www.mext.go.jp/b_menu/toukei/mext_01087.html",
    invalidPostal: counts.invalidPostal,
    migrationRecords: counts.migrationRecords,
    migrationTargets: counts.migrationTargets,
    published: "2026-05-29",
    sources: sourceSummary,
    title: "文部科学省 学校コード一覧 令和8年5月1日時点（暫定版）",
    totalRows: allCodes.size,
  },
  totals: counts,
};
await fs.writeFile(path.join(outputDirectory, "index.json"), JSON.stringify(index), "utf8");
process.stdout.write(`${JSON.stringify(index.source)}\n`);
