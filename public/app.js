(() => {
  "use strict";

  const sessionKey = "gakko-code:session:v1";
  const visitKey = "gakko-code:last-visit:v1";
  const savedKey = "gakko-code:saved:v1";
  const qa = new URLSearchParams(window.location.search).get("qa") === "1" || navigator.webdriver;
  const codePattern = /^[A-H][0-9]{12}$/u;

  const makeSession = () =>
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replaceAll(/[xy]/gu, (character) => {
          const random = Math.floor(Math.random() * 16);
          return (character === "x" ? random : (random & 3) | 8).toString(16);
        });
  let session = makeSession();
  let lastVisit = 0;
  try {
    session = localStorage.getItem(sessionKey) || session;
    localStorage.setItem(sessionKey, session);
    lastVisit = Number(localStorage.getItem(visitKey) || 0);
    localStorage.setItem(visitKey, String(Date.now()));
  } catch {
    // Private browsing can disable local storage; the service remains usable.
  }

  const headers = () => ({
    "content-type": "application/json",
    "x-gakko-code-qa": qa ? "1" : "0",
    "x-gakko-code-session": session,
  });
  const emit = (name) => {
    void fetch("/api/telemetry", {
      body: JSON.stringify({ name }),
      headers: headers(),
      keepalive: true,
      method: "POST",
    }).catch(() => undefined);
  };
  emit("visited");
  if (lastVisit && Date.now() - lastVisit >= 8 * 60 * 60 * 1000) emit("returned");

  const prefectureDeck = document.querySelector(".prefecture-deck");
  if (!prefectureDeck) return;

  const workspace = document.querySelector("#directory-workspace");
  const prefectureName = document.querySelector("#prefecture-name");
  const prefectureBadge = document.querySelector("#prefecture-badge");
  const prefectureCount = document.querySelector("#prefecture-count");
  const schoolSearch = document.querySelector("#school-search");
  const schoolType = document.querySelector("#school-type");
  const schoolOwner = document.querySelector("#school-owner");
  const statusButtons = [...document.querySelectorAll("[data-status]")];
  const searchStatus = document.querySelector("#search-status");
  const schoolGrid = document.querySelector("#school-grid");
  const resultCount = document.querySelector("#result-count");
  const loadMore = document.querySelector("#load-more");
  const directCode = document.querySelector("#direct-code");
  const directCodeButton = document.querySelector("#direct-code-button");
  const directCodeStatus = document.querySelector("#direct-code-status");
  const savedItems = document.querySelector("#saved-items");
  const savedCount = document.querySelector("#saved-count");
  const copySaved = document.querySelector("#copy-saved");
  const clearSaved = document.querySelector("#clear-saved");

  const element = (tag, className = "", text = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const normalize = (value) =>
    String(value ?? "")
      .normalize("NFKC")
      .toLocaleLowerCase("ja")
      .replaceAll(/[\s‐‑‒–—―ー−-]+/gu, "")
      .trim();
  const compactCode = (value) =>
    String(value ?? "")
      .normalize("NFKC")
      .toUpperCase()
      .replaceAll(/[^A-Z0-9]/gu, "");
  const formatPostal = (value) =>
    /^\d{7}$/u.test(value) ? `${value.slice(0, 3)}-${value.slice(3)}` : value;
  const writeClipboard = async (value) => {
    await navigator.clipboard.writeText(value);
  };
  const setStatus = (message) => {
    if (searchStatus) searchStatus.textContent = message;
  };

  const safeSaved = () => {
    try {
      const parsed = JSON.parse(localStorage.getItem(savedKey) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item) =>
            item &&
            typeof item === "object" &&
            codePattern.test(item.c) &&
            typeof item.n === "string" &&
            typeof item.a === "string" &&
            typeof item.z === "string" &&
            typeof item.prefectureId === "string" &&
            typeof item.prefectureName === "string",
        )
        .slice(0, 8);
    } catch {
      return [];
    }
  };
  let saved = safeSaved();
  const persistSaved = () => {
    try {
      localStorage.setItem(savedKey, JSON.stringify(saved.slice(0, 8)));
    } catch {
      setStatus("このブラウザではコード札の束を保存できませんでした。");
    }
  };

  let indexData = null;
  let currentPrefecture = null;
  let currentSchools = [];
  let filteredSchools = [];
  let visibleCount = 50;
  let statusFilter = "active";
  let pendingCode = "";
  const shardCache = new Map();
  const trackedSearches = new Set();

  const labelFor = (group, code) => indexData?.[group]?.[code] || code;
  const savedSchool = (school) => saved.some((item) => item.c === school.c);

  const openSaved = async (item) => {
    await selectPrefecture(item.prefectureId, false);
    statusFilter = "all";
    if (schoolSearch) schoolSearch.value = item.c;
    statusButtons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.status === "all")),
    );
    renderResults(false);
    workspace?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const renderSaved = () => {
    if (!savedItems || !savedCount || !copySaved || !clearSaved) return;
    savedItems.replaceChildren();
    savedCount.textContent = `${saved.length} / 8`;
    copySaved.disabled = saved.length === 0;
    clearSaved.disabled = saved.length === 0;
    if (!saved.length) {
      savedItems.append(
        element("p", "tray-empty", "学校カードの「束へ」を押すと、最大8校をこの端末に残せます。"),
      );
      return;
    }
    saved.forEach((item, index) => {
      const card = element("article", "saved-school");
      const number = element("span", "saved-number", String(index + 1).padStart(2, "0"));
      const content = element("div");
      content.append(element("strong", "", item.n), element("code", "", item.c));
      const open = element("button", "open-saved", "開く");
      open.type = "button";
      open.addEventListener("click", () => void openSaved(item));
      const remove = element("button", "remove-saved", "外す");
      remove.type = "button";
      remove.addEventListener("click", () => {
        saved = saved.filter((candidate) => candidate.c !== item.c);
        persistSaved();
        renderSaved();
        renderResults(false);
      });
      const actions = element("span", "saved-item-actions");
      actions.append(open, remove);
      card.append(number, content, actions);
      savedItems.append(card);
    });
  };

  const addToSaved = (school) => {
    if (!currentPrefecture || savedSchool(school)) return;
    if (saved.length >= 8) {
      setStatus("コード札の束は8校までです。不要な学校を外してから追加してください。");
      return;
    }
    saved.push({
      a: school.a,
      c: school.c,
      d: school.d,
      n: school.n,
      prefectureId: currentPrefecture.id,
      prefectureName: currentPrefecture.name,
      t: school.t,
      z: school.z,
    });
    persistSaved();
    renderSaved();
    renderResults(false);
    emit("saved");
  };

  const openMigration = async (code) => {
    emit("migration_opened");
    const prefectureId = code.slice(2, 4);
    pendingCode = code;
    await selectPrefecture(prefectureId, false);
    statusFilter = "all";
    statusButtons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.status === "all")),
    );
    if (schoolSearch) schoolSearch.value = code;
    renderResults(false);
    workspace?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const makeSchoolCard = (school) => {
    const card = element("article", `school-card ${school.d ? "is-closed" : "is-active"}`);
    const top = element("header", "card-tabs");
    top.append(
      element("span", "type-tab", labelFor("schoolTypes", school.t)),
      element("span", "owner-tab", labelFor("owners", school.o)),
      element(
        "span",
        school.d ? "state-tab closed" : "state-tab active",
        school.d ? "廃止" : "現役",
      ),
    );

    const codeRow = element("div", "code-row");
    const code = element("code", "school-code", school.c);
    const copyCode = element("button", "copy-code", "コードをコピー");
    copyCode.type = "button";
    copyCode.addEventListener("click", async () => {
      try {
        await writeClipboard(school.c);
        copyCode.textContent = "コピーしました";
        setTimeout(() => (copyCode.textContent = "コードをコピー"), 1400);
        emit("copied");
      } catch {
        setStatus("コピーできませんでした。コードを選択してコピーしてください。");
      }
    });
    codeRow.append(code, copyCode);

    const name = element("h3", "school-name", school.n);
    const address = element("p", "school-address");
    if (school.z) address.append(element("span", "postal", `〒${formatPostal(school.z)}`));
    address.append(document.createTextNode(school.a));

    const facts = element("dl", "school-facts");
    const appendFact = (term, description) => {
      facts.append(element("dt", "", term), element("dd", "", description || "記載なし"));
    };
    appendFact("本分校", labelFor("branches", school.b));
    appendFact("設定日", school.f);
    if (school.d) appendFact("廃止日", school.d);
    if (school.p) appendFact("旧調査番号", school.p);

    card.append(top, codeRow, name, address, facts);
    if (Array.isArray(school.m) && school.m.length) {
      const migrations = element("div", "migration-list");
      school.m.forEach((targetCode) => {
        const migration = element("button", "migration-link");
        migration.type = "button";
        migration.append(
          element("span", "", "移行後の学校コード"),
          element("code", "", targetCode),
          element("b", "", "開く →"),
        );
        migration.addEventListener("click", () => void openMigration(targetCode));
        migrations.append(migration);
      });
      card.append(migrations);
    }

    const actions = element("footer", "card-actions");
    const copyLine = element("button", "copy-record", "学校情報をコピー");
    copyLine.type = "button";
    copyLine.addEventListener("click", async () => {
      try {
        await writeClipboard(`${school.c}\t${school.n}\t${school.a}\t${school.z}`);
        copyLine.textContent = "コピーしました";
        setTimeout(() => (copyLine.textContent = "学校情報をコピー"), 1400);
        emit("copied");
      } catch {
        setStatus("コピーできませんでした。もう一度お試しください。");
      }
    });
    const save = element("button", "save-record", savedSchool(school) ? "束にあります" : "束へ");
    save.type = "button";
    save.disabled = savedSchool(school);
    save.addEventListener("click", () => addToSaved(school));
    actions.append(copyLine, save);
    card.append(actions);
    return card;
  };

  const searchSignature = () =>
    [normalize(schoolSearch?.value), schoolType?.value, schoolOwner?.value, statusFilter].join("|");
  const trackSearch = () => {
    const signature = searchSignature();
    if (trackedSearches.has(signature)) return;
    trackedSearches.add(signature);
    emit(filteredSchools.length ? "searched" : "no_result");
  };

  const renderResults = (track = true) => {
    if (!schoolGrid || !resultCount || !loadMore) return;
    const query = normalize(schoolSearch?.value);
    const type = schoolType?.value || "";
    const owner = schoolOwner?.value || "";
    filteredSchools = currentSchools.filter((school) => {
      if (statusFilter === "active" && school.d) return false;
      if (statusFilter === "closed" && !school.d) return false;
      if (type && school.t !== type) return false;
      if (owner && school.o !== owner) return false;
      if (!query) return true;
      return normalize(`${school.c} ${school.n} ${school.a} ${school.z} ${school.p}`).includes(
        query,
      );
    });
    schoolGrid.replaceChildren();
    resultCount.textContent = `${filteredSchools.length.toLocaleString("ja-JP")}校`;
    if (!filteredSchools.length) {
      schoolGrid.append(
        element(
          "p",
          "empty-result",
          "条件に合う学校がありません。掲載状態や学校種を広げてください。",
        ),
      );
    } else {
      filteredSchools
        .slice(0, visibleCount)
        .forEach((school) => schoolGrid.append(makeSchoolCard(school)));
    }
    loadMore.hidden = visibleCount >= filteredSchools.length;
    setStatus(
      `${currentPrefecture?.name || "選択地域"}の${filteredSchools.length.toLocaleString("ja-JP")}校が条件に合います。`,
    );
    if (track) trackSearch();
  };

  const selectPrefecture = async (code, track = true) => {
    const prefecture = indexData?.prefectures?.find((item) => item.id === code);
    if (!prefecture) {
      if (directCodeStatus)
        directCodeStatus.textContent = "学校コードの都道府県番号を確認してください。";
      return;
    }
    workspace.hidden = false;
    setStatus(`${prefecture.name}の学校台帳を開いています…`);
    if (schoolGrid)
      schoolGrid.replaceChildren(element("p", "loading-note", "学校台帳を開いています…"));
    try {
      let shard = shardCache.get(code);
      if (!shard) {
        const response = await fetch(`/data/${code}.json`, { cache: "force-cache" });
        if (!response.ok) throw new Error("shard_failed");
        shard = await response.json();
        shardCache.set(code, shard);
      }
      currentPrefecture = shard.p;
      currentSchools = shard.schools;
      visibleCount = 50;
      if (prefectureName) prefectureName.textContent = prefecture.name;
      if (prefectureBadge) prefectureBadge.textContent = code;
      if (prefectureCount)
        prefectureCount.textContent = `${prefecture.total.toLocaleString("ja-JP")}校`;
      if (!pendingCode && schoolSearch) schoolSearch.value = "";
      if (pendingCode && schoolSearch) {
        schoolSearch.value = pendingCode;
        pendingCode = "";
      }
      renderResults(false);
      if (track) emit("prefecture_selected");
      workspace.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      setStatus("学校台帳を開けませんでした。通信を確認して、もう一度お試しください。");
      if (schoolGrid)
        schoolGrid.replaceChildren(
          element("p", "empty-result", "学校台帳を読み込めませんでした。"),
        );
    }
  };

  const openDirectCode = async () => {
    const code = compactCode(directCode?.value);
    if (!codePattern.test(code)) {
      if (directCodeStatus)
        directCodeStatus.textContent = "英字1文字と数字12桁を入力してください。";
      directCode?.focus();
      return;
    }
    if (directCodeStatus) directCodeStatus.textContent = "該当する都道府県の台帳を開きます。";
    pendingCode = code;
    statusFilter = "all";
    statusButtons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.status === "all")),
    );
    await selectPrefecture(code.slice(2, 4));
    trackSearch();
  };

  document.querySelectorAll("[data-prefecture]").forEach((button) => {
    button.addEventListener("click", () => void selectPrefecture(button.dataset.prefecture));
  });
  document
    .querySelector("#change-prefecture")
    ?.addEventListener("click", () =>
      prefectureDeck.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  directCodeButton?.addEventListener("click", () => void openDirectCode());
  directCode?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void openDirectCode();
    }
  });

  let inputTimer = 0;
  schoolSearch?.addEventListener("input", () => {
    visibleCount = 50;
    renderResults(false);
    window.clearTimeout(inputTimer);
    inputTimer = window.setTimeout(trackSearch, 500);
  });
  [schoolType, schoolOwner].forEach((input) =>
    input?.addEventListener("change", () => {
      visibleCount = 50;
      renderResults();
    }),
  );
  statusButtons.forEach((button) =>
    button.addEventListener("click", () => {
      statusFilter = button.dataset.status || "active";
      statusButtons.forEach((candidate) =>
        candidate.setAttribute("aria-pressed", String(candidate === button)),
      );
      visibleCount = 50;
      renderResults();
      emit("status_changed");
    }),
  );
  document.querySelector("#reset-filters")?.addEventListener("click", () => {
    if (schoolSearch) schoolSearch.value = "";
    if (schoolType) schoolType.value = "";
    if (schoolOwner) schoolOwner.value = "";
    statusFilter = "active";
    statusButtons.forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.status === "active")),
    );
    visibleCount = 50;
    renderResults(false);
  });
  loadMore?.addEventListener("click", () => {
    visibleCount += 50;
    renderResults(false);
  });
  copySaved?.addEventListener("click", async () => {
    const lines = [
      "学校コード\t学校名\t所在地\t郵便番号",
      ...saved.map((item) => `${item.c}\t${item.n}\t${item.a}\t${item.z}`),
    ];
    try {
      await writeClipboard(lines.join("\n"));
      copySaved.textContent = "コピーしました";
      setTimeout(() => (copySaved.textContent = "まとめてコピー"), 1400);
      emit("copied");
    } catch {
      setStatus("コピーできませんでした。ブラウザの権限を確認してください。");
    }
  });
  clearSaved?.addEventListener("click", () => {
    saved = [];
    persistSaved();
    renderSaved();
    renderResults(false);
  });

  renderSaved();
  fetch("/data/index.json", { cache: "force-cache" })
    .then((response) => {
      if (!response.ok) throw new Error("index_failed");
      return response.json();
    })
    .then((payload) => {
      indexData = payload;
      payload.prefectures.forEach((prefecture) => {
        const target = document.querySelector(`[data-prefecture-count="${prefecture.id}"]`);
        if (target) target.textContent = prefecture.active.toLocaleString("ja-JP");
      });
    })
    .catch(() => {
      if (directCodeStatus)
        directCodeStatus.textContent =
          "学校一覧を開けませんでした。ページを再読み込みしてください。";
    });
})();
