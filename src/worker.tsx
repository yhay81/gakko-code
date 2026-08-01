import { Hono } from "hono";
import type { Context } from "hono";
import { requestId } from "hono/request-id";

export type Bindings = { ASSETS: Fetcher; DB: D1Database };
type Variables = { requestId: string };
type AppContext = Context<{ Bindings: Bindings; Variables: Variables }>;

class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: 400 | 403 | 413 | 415,
  ) {
    super(code);
  }
}

const canonicalOrigin = "https://gakko-code.yhay81.com";
const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const telemetryNames = new Set([
  "visited",
  "prefecture_selected",
  "searched",
  "no_result",
  "status_changed",
  "saved",
  "copied",
  "migration_opened",
  "returned",
]);
const regions = [
  [
    "北海道・東北",
    [
      ["01", "北海道"],
      ["02", "青森"],
      ["03", "岩手"],
      ["04", "宮城"],
      ["05", "秋田"],
      ["06", "山形"],
      ["07", "福島"],
    ],
  ],
  [
    "関東",
    [
      ["08", "茨城"],
      ["09", "栃木"],
      ["10", "群馬"],
      ["11", "埼玉"],
      ["12", "千葉"],
      ["13", "東京"],
      ["14", "神奈川"],
    ],
  ],
  [
    "甲信越・北陸",
    [
      ["15", "新潟"],
      ["16", "富山"],
      ["17", "石川"],
      ["18", "福井"],
      ["19", "山梨"],
      ["20", "長野"],
    ],
  ],
  [
    "東海",
    [
      ["21", "岐阜"],
      ["22", "静岡"],
      ["23", "愛知"],
      ["24", "三重"],
    ],
  ],
  [
    "近畿",
    [
      ["25", "滋賀"],
      ["26", "京都"],
      ["27", "大阪"],
      ["28", "兵庫"],
      ["29", "奈良"],
      ["30", "和歌山"],
    ],
  ],
  [
    "中国",
    [
      ["31", "鳥取"],
      ["32", "島根"],
      ["33", "岡山"],
      ["34", "広島"],
      ["35", "山口"],
    ],
  ],
  [
    "四国",
    [
      ["36", "徳島"],
      ["37", "香川"],
      ["38", "愛媛"],
      ["39", "高知"],
    ],
  ],
  [
    "九州・沖縄",
    [
      ["40", "福岡"],
      ["41", "佐賀"],
      ["42", "長崎"],
      ["43", "熊本"],
      ["44", "大分"],
      ["45", "宮崎"],
      ["46", "鹿児島"],
      ["47", "沖縄"],
    ],
  ],
] as const;
const schoolTypes = [
  ["A1", "幼稚園"],
  ["A2", "認定こども園"],
  ["B1", "小学校"],
  ["C1", "中学校"],
  ["C2", "義務教育学校"],
  ["D1", "高等学校"],
  ["D2", "中等教育学校"],
  ["E1", "特別支援学校"],
  ["F1", "大学"],
  ["F2", "短期大学"],
  ["G1", "高等専門学校"],
  ["H1", "専修学校"],
  ["H2", "各種学校"],
] as const;
const nowSeconds = () => Math.floor(Date.now() / 1000);

const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

const enforceSameOrigin = (c: AppContext) => {
  const fetchSite = c.req.header("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") throw new ApiError("cross_site_request", 403);
  const origin = c.req.header("origin");
  if (origin && origin !== new URL(c.req.url).origin) throw new ApiError("cross_site_request", 403);
};

const parseJson = async (c: AppContext, maximumBytes = 256) => {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json"))
    throw new ApiError("unsupported_media_type", 415);
  const raw = await c.req.text();
  if (new TextEncoder().encode(raw).byteLength > maximumBytes)
    throw new ApiError("payload_too_large", 413);
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ApiError("invalid_json", 400);
  }
};

const recordEvent = async (c: AppContext, name: string) => {
  const session = (c.req.header("x-gakko-code-session") ?? "").toLowerCase();
  if (!sessionPattern.test(session)) return;
  await c.env.DB.prepare(
    "INSERT INTO product_events (session_hash,event_name,is_qa,created_at) VALUES (?,?,?,?)",
  )
    .bind(
      await sha256(session),
      name,
      c.req.header("x-gakko-code-qa") === "1" ? 1 : 0,
      nowSeconds(),
    )
    .run();
};

const Layout = ({
  canonical,
  children,
  description,
  noindex = false,
  title,
}: {
  canonical: string;
  children: unknown;
  description: string;
  noindex?: boolean;
  title: string;
}) => (
  <html lang="ja">
    <head>
      <meta charset="utf-8" />
      <meta content="width=device-width,initial-scale=1" name="viewport" />
      <title>{title}</title>
      <meta content={description} name="description" />
      {noindex ? <meta content="noindex,nofollow" name="robots" /> : null}
      <link href={canonical} rel="canonical" />
      <meta content="website" property="og:type" />
      <meta content="学校コード引き" property="og:site_name" />
      <meta content={title} property="og:title" />
      <meta content={description} property="og:description" />
      <meta content={canonical} property="og:url" />
      <meta content={`${canonicalOrigin}/og.svg`} property="og:image" />
      <meta content="summary_large_image" name="twitter:card" />
      <meta content="#173c34" name="theme-color" />
      <link href="/favicon.svg" rel="icon" type="image/svg+xml" />
      <link href="/manifest.webmanifest" rel="manifest" />
      <link href="/styles.css" rel="stylesheet" />
      <script defer src="/app.js" />
    </head>
    <body>
      <a class="skip-link" href="#main">
        本文へ
      </a>
      <header class="site-header">
        <a aria-label="学校コード引き ホーム" class="wordmark" href="/">
          <span aria-hidden="true" class="school-mark">
            <i />
            <i />
            <i />
          </span>
          <span>学校コード引き</span>
        </a>
        <nav aria-label="案内">
          <a href="/guide">使い方</a>
          <a href="/source">出典</a>
          <a href="/privacy">保存</a>
        </nav>
      </header>
      {children}
      <footer class="site-footer">
        <span>文部科学省「学校コード一覧」を加工して作成</span>
        <span>
          <a href="/source">出典と注意</a>
          <a href="https://www.mext.go.jp/b_menu/toukei/mext_01087.html" rel="noopener noreferrer">
            文部科学省
          </a>
        </span>
      </footer>
    </body>
  </html>
);

const CampusCabinet = () => (
  <div aria-hidden="true" class="campus-cabinet">
    <div class="school-row">
      <span class="school-block primary">
        <i class="roof" />
        <b>小</b>
        <em>B1</em>
      </span>
      <span class="school-block high">
        <i class="clock">●</i>
        <b>高</b>
        <em>D1</em>
      </span>
      <span class="school-block university">
        <i class="pillars" />
        <b>大</b>
        <em>F1</em>
      </span>
    </div>
    <div class="code-drawer">
      <span>学校コード</span>
      <strong>B113210000012</strong>
      <i>写</i>
    </div>
    <div class="index-tabs">
      <span>都道府県</span>
      <span>学校種</span>
      <span>現役 / 廃止</span>
    </div>
  </div>
);

const HomePage = () => (
  <Layout
    canonical={`${canonicalOrigin}/`}
    description="文部科学省の学校コード60,285件を、都道府県、学校種、設置区分、学校名、所在地から探し、複数校まとめてコピーできます。"
    title="学校名から公式コードを探す | 学校コード引き"
  >
    <main class="home" id="main">
      <section class="campus-intro" aria-labelledby="product-title">
        <div class="product-heading">
          <p class="eyebrow">MEXT SCHOOL DIRECTORY</p>
          <h1 id="product-title">学校を選ぶ。コード札がそろう。</h1>
          <p>学校名や所在地から、文部科学省の学校コードを確かめます。</p>
          <div class="directory-facts">
            <span>
              <strong>60,285</strong>
              <small>収録校</small>
            </span>
            <span>
              <strong>47</strong>
              <small>都道府県</small>
            </span>
            <span>
              <strong>13</strong>
              <small>学校種</small>
            </span>
          </div>
        </div>
        <CampusCabinet />
      </section>

      <div class="version-ribbon">
        <strong>令和8年5月1日時点・暫定版</strong>
        <span>名称・住所には変更や誤りがあり得ます。最終確認は文部科学省または学校へ。</span>
        <a href="/source">データの範囲</a>
      </div>

      <section class="prefecture-deck" aria-labelledby="prefecture-heading">
        <header class="section-heading">
          <div>
            <p>最初の見出し</p>
            <h2 id="prefecture-heading">都道府県を一つ選ぶ</h2>
          </div>
          <output id="directory-total">現役55,593校</output>
        </header>
        <p class="code-hint">
          13桁の学校コードが分かる場合は、下の検索欄へ直接入力すると都道府県を自動で開きます。
        </p>
        <div class="region-grid">
          {regions.map(([region, prefectures]) => (
            <section class="region-card">
              <h3>{region}</h3>
              <div>
                {prefectures.map(([code, name]) => (
                  <button data-prefecture={code} type="button">
                    <span>{name}</span>
                    <small data-prefecture-count={code}>—</small>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <label class="direct-code" for="direct-code">
          <span>コードから直接開く</span>
          <span>
            <input
              autocomplete="off"
              id="direct-code"
              maxlength="13"
              placeholder="例 B113210000012"
            />
            <button id="direct-code-button" type="button">
              開く
            </button>
          </span>
          <small id="direct-code-status" role="status" />
        </label>
      </section>

      <section class="directory-workspace" hidden id="directory-workspace">
        <section class="search-desk" aria-labelledby="search-heading">
          <header class="desk-heading">
            <div>
              <p>学校台帳</p>
              <h2 id="search-heading">学校を絞り込む</h2>
            </div>
            <button id="change-prefecture" type="button">
              地域を選び直す
            </button>
          </header>
          <div class="selected-prefecture">
            <span id="prefecture-badge">—</span>
            <strong id="prefecture-name">—</strong>
            <output id="prefecture-count">—校</output>
          </div>
          <label class="school-search" for="school-search">
            <span>学校名・所在地・郵便番号・学校コードから</span>
            <span class="search-box">
              <i aria-hidden="true">⌕</i>
              <input
                autocomplete="off"
                id="school-search"
                placeholder="学校名、市区町村、13桁コード…"
                type="search"
              />
            </span>
          </label>
          <div class="filter-grid">
            <label>
              <span>学校種</span>
              <select id="school-type">
                <option value="">すべての学校種</option>
                {schoolTypes.map(([code, label]) => (
                  <option value={code}>{label}</option>
                ))}
              </select>
            </label>
            <label>
              <span>設置区分</span>
              <select id="school-owner">
                <option value="">国立・公立・私立</option>
                <option value="1">国立</option>
                <option value="2">公立</option>
                <option value="3">私立</option>
              </select>
            </label>
            <fieldset class="status-filter">
              <legend>掲載状態</legend>
              <div>
                <button aria-pressed="true" data-status="active" type="button">
                  現役
                </button>
                <button aria-pressed="false" data-status="all" type="button">
                  すべて
                </button>
                <button aria-pressed="false" data-status="closed" type="button">
                  廃止
                </button>
              </div>
            </fieldset>
          </div>
          <div class="desk-actions">
            <button id="reset-filters" type="button">
              条件を戻す
            </button>
            <small>検索条件はこの端末内で照合し、送信・保存しません。</small>
          </div>
          <p id="search-status" role="status">
            都道府県の学校台帳を開いています…
          </p>
        </section>

        <section class="result-and-tray">
          <section class="school-results" aria-labelledby="result-heading">
            <header class="result-heading">
              <div>
                <p>コード札</p>
                <h2 id="result-heading">見つかった学校</h2>
              </div>
              <output id="result-count">—校</output>
            </header>
            <div class="school-grid" id="school-grid">
              <p class="loading-note">学校台帳を開いています…</p>
            </div>
            <button class="load-more" hidden id="load-more" type="button">
              次の50校を見る
            </button>
          </section>
          <aside class="code-tray" aria-labelledby="tray-heading">
            <header>
              <div>
                <p>持ち出す</p>
                <h2 id="tray-heading">コード札の束</h2>
              </div>
              <output id="saved-count">0 / 8</output>
            </header>
            <div id="saved-items">
              <p>学校カードの「束へ」を押すと、最大8校をこの端末に残せます。</p>
            </div>
            <div class="saved-actions">
              <button disabled id="copy-saved" type="button">
                まとめてコピー
              </button>
              <button class="clear-button" disabled id="clear-saved" type="button">
                束を空にする
              </button>
            </div>
          </aside>
        </section>
      </section>
    </main>
  </Layout>
);

const GuidePage = () => (
  <Layout
    canonical={`${canonicalOrigin}/guide`}
    description="学校コードの探し方、現役校と廃止校、移行先コード、複数校のまとめコピーについて。"
    title="使い方 | 学校コード引き"
  >
    <main class="content-page" id="main">
      <header class="content-heading">
        <span class="page-index">引</span>
        <div>
          <p>使い方</p>
          <h1>地域の台帳から、コード札を抜き出す</h1>
        </div>
      </header>
      <div class="instruction-grid">
        <section>
          <b>一</b>
          <h2>都道府県を選ぶ</h2>
          <p>
            学校コードが分かる場合は13桁を直接入力できます。コード内の都道府県番号から該当台帳を開きます。
          </p>
        </section>
        <section>
          <b>二</b>
          <h2>学校名と区分で絞る</h2>
          <p>学校名、所在地、郵便番号、コードに加え、13の学校種と国立・公立・私立で絞れます。</p>
        </section>
        <section>
          <b>三</b>
          <h2>コード札を持ち出す</h2>
          <p>
            最大8校を束へ入れると、学校コード、学校名、所在地をタブ区切りでまとめてコピーできます。
          </p>
        </section>
      </div>
      <div class="definition-grid">
        <section>
          <span class="definition-mark active">現</span>
          <h2>現役</h2>
          <p>
            属性情報の廃止年月日が記録されていない学校です。名称・住所は変更される場合があります。
          </p>
        </section>
        <section>
          <span class="definition-mark closed">廃</span>
          <h2>廃止</h2>
          <p>
            廃止年月日が記録された学校です。移行後の学校コードがある場合は、そのコードの学校カードを開けます。
          </p>
        </section>
      </div>
      <aside class="care-note">
        <strong>コードだけで同一校と決めない</strong>
        <p>
          学校コードは一度設定すると原則変更せず、他校へ流用しません。ただし、統廃合や属性変更では移行先が記録される場合があります。提出先の指定と最新情報を確認してください。
        </p>
      </aside>
      <a class="page-cta" href="/">
        学校コードを探す
      </a>
    </main>
  </Layout>
);

const SourcePage = () => (
  <Layout
    canonical={`${canonicalOrigin}/source`}
    description="学校コード引きが利用する文部科学省の学校コード一覧、加工内容、件数、利用条件、注意事項。"
    title="出典とデータ | 学校コード引き"
  >
    <main class="content-page" id="main">
      <header class="content-heading">
        <span class="page-index">典</span>
        <div>
          <p>出典とデータ</p>
          <h1>文部科学省の一覧を、地域別のコード台帳へ</h1>
        </div>
      </header>
      <div class="source-grid">
        <section>
          <h2>出典</h2>
          <p>
            文部科学省「
            <a
              href="https://www.mext.go.jp/b_menu/toukei/mext_01087.html"
              rel="noopener noreferrer"
            >
              学校コード一覧
            </a>
            」令和8年5月1日時点（暫定版）のCSV 3ファイルを使用します。2026年5月29日公表です。
          </p>
        </section>
        <section>
          <h2>収録範囲</h2>
          <p>
            幼稚園から大学、専修学校、各種学校まで60,285件。現役55,593件、廃止4,692件、移行先コード付き2,059件を収録します。
          </p>
        </section>
        <section>
          <h2>表示の加工</h2>
          <p>
            47都道府県へ分割し、学校コード、学校種、設置区分、本分校、学校名、所在地、郵便番号、設定日、廃止日、旧調査番号、移行先コードを抽出します。文字は検索しやすい形へ正規化します。
          </p>
        </section>
        <section>
          <h2>利用条件</h2>
          <p>
            <a href="https://www.mext.go.jp/b_menu/1351168.htm" rel="noopener noreferrer">
              文部科学省ウェブサイト利用規約
            </a>
            に従い、出典と加工を表示します。数値データ等は自由に利用でき、規約対象コンテンツは出典表示等の条件で商用利用も可能です。
          </p>
        </section>
      </div>
      <aside class="care-note">
        <strong>暫定版です</strong>
        <p>
          文部科学省は、名称・住所・郵便番号に変更や誤りがある可能性があり、随時更新するとしています。申請やデータ連携に使う前に、公開元と提出先の最新情報を確認してください。
        </p>
      </aside>
    </main>
  </Layout>
);

const PrivacyPage = () => (
  <Layout
    canonical={`${canonicalOrigin}/privacy`}
    description="学校コード引きの検索条件、コード札の束、匿名利用計測の保存範囲。"
    title="保存と計測 | 学校コード引き"
  >
    <main class="content-page" id="main">
      <header class="content-heading">
        <span class="page-index">守</span>
        <div>
          <p>保存と計測</p>
          <h1>検索は端末内。残すのは公開コードだけ。</h1>
        </div>
      </header>
      <div class="privacy-grid">
        <section>
          <h2>検索条件</h2>
          <p>
            学校名、所在地、郵便番号、コード、選んだ都道府県・学校種・設置区分はブラウザ内で照合します。サーバー、URL、利用イベントへ保存しません。
          </p>
        </section>
        <section>
          <h2>コード札の束</h2>
          <p>
            束へ入れた最大8校の公開情報だけを、このブラウザのlocalStorageへ保存します。いつでも個別に外すか束を空にできます。
          </p>
        </section>
        <section>
          <h2>匿名利用計測</h2>
          <p>
            ランダム端末IDのハッシュ、許可済み操作名、QA判定、時刻だけを35日保持します。検索語、地域、学校コード、学校名、所在地の列はありません。
          </p>
        </section>
      </div>
    </main>
  </Layout>
);

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
app.use("*", requestId());
app.use("*", async (c, next) => {
  await next();
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; base-uri 'none'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; script-src 'self'; style-src 'self'",
  );
  c.header("Cross-Origin-Opener-Policy", "same-origin");
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  c.header("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=(), usb=()");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("X-Request-Id", c.get("requestId"));
});

app.get("/", (c) => {
  c.header("Cache-Control", "public,max-age=60,s-maxage=300");
  return c.html(<HomePage />);
});
app.get("/guide", (c) => c.html(<GuidePage />));
app.get("/source", (c) => c.html(<SourcePage />));
app.get("/privacy", (c) => c.html(<PrivacyPage />));

app.post("/api/telemetry", async (c) => {
  enforceSameOrigin(c);
  const payload = await parseJson(c);
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    throw new ApiError("invalid_request", 400);
  const name =
    typeof (payload as Record<string, unknown>).name === "string"
      ? (payload as Record<string, string>).name
      : "";
  if (!telemetryNames.has(name)) throw new ApiError("invalid_event", 400);
  await recordEvent(c, name);
  return c.body(null, 202);
});

app.get("/health", async (c) => {
  const database = await c.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
  return c.json({
    activeSchools: 55593,
    closedSchools: 4692,
    ok: database?.ok === 1,
    prefectures: 47,
    service: "gakko-code",
    totalSchools: 60285,
  });
});

app.get("/sitemap.xml", (c) => {
  const paths = ["/", "/guide", "/source", "/privacy"];
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((pagePath) => `<url><loc>${canonicalOrigin}${pagePath}</loc></url>`).join("")}</urlset>`;
  c.header("Cache-Control", "public,max-age=3600,s-maxage=86400");
  c.header("Content-Type", "application/xml; charset=utf-8");
  return c.body(xml);
});

app.notFound((c) => {
  c.status(404);
  return c.html(
    <Layout
      canonical={`${canonicalOrigin}/404`}
      description="指定されたページは見つかりません。"
      noindex
      title="ページが見つかりません | 学校コード引き"
    >
      <main class="not-found" id="main">
        <span>404</span>
        <h1>このコード札は見つかりません</h1>
        <p>学校コードを探す画面へ戻ってください。</p>
        <a href="/">学校コードを探す</a>
      </main>
    </Layout>,
  );
});

app.onError((error, c) => {
  if (error instanceof ApiError)
    return c.json({ error: error.code, requestId: c.get("requestId") }, error.status);
  console.error(
    "request_failed",
    c.get("requestId"),
    error instanceof Error ? error.message : "unknown",
  );
  return c.json({ error: "internal_error", requestId: c.get("requestId") }, 500);
});

export const scheduled = async (_event: ScheduledEvent, env: Bindings, _ctx: ExecutionContext) => {
  await env.DB.prepare("DELETE FROM product_events WHERE created_at < ?")
    .bind(nowSeconds() - 35 * 86400)
    .run();
};

export { app };
export default { fetch: app.fetch, scheduled };
