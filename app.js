/* AI stocks scorecard: live Off 52-week high via David's Cloudflare Worker; other columns from TSY fundamentals. */
const WORKER = "https://atalaya-data.djancom.workers.dev";
const MARK_RANK = { pass: 3, close: 2, na: 1, fail: 0 };
const ICONS = { pass: "✓", close: "–", fail: "✗", na: "—" };
const TESTS = ["growth", "pe", "china", "challengers", "backlog"];

function $(id) { return document.getElementById(id); }

function fmtUKDateTime(d) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(d);
  const get = t => parts.find(p => p.type === t).value;
  return `${Number(get("day"))} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")} UK time`;
}

function fmtUKFromIso(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return fmtUKDateTime(d);
}

function offTxt(n) {
  if (n == null || Number.isNaN(n)) return "—";
  const rounded = Math.round(n);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return sign + Math.abs(rounded) + "%";
}

function ticksOf(row) {
  return TESTS.reduce((n, k) => n + (row.tests[k].mark === "pass" ? 1 : 0), 0);
}

async function fetchQuote(sym) {
  const r = await fetch(`${WORKER}/s/quote?t=${encodeURIComponent(sym)}`);
  if (!r.ok) throw new Error(`quote ${sym} HTTP ${r.status}`);
  const j = await r.json();
  if (!j || !j.ok || j.price == null || !(j.hi52 > 0)) throw new Error(`quote ${sym} incomplete`);
  return j;
}

async function fetchChartOff(sym) {
  const r = await fetch(`${WORKER}/s/chart?t=${encodeURIComponent(sym)}&range=1y`);
  if (!r.ok) throw new Error(`chart ${sym} HTTP ${r.status}`);
  const j = await r.json();
  const pts = j && j.pts;
  if (!pts || !pts.length) throw new Error(`chart ${sym} empty`);
  let hi = -Infinity, last = null;
  for (const p of pts) {
    const c = Number(p[1]);
    if (!Number.isFinite(c)) continue;
    if (c > hi) hi = c;
    last = c;
  }
  if (!(hi > 0) || last == null) throw new Error(`chart ${sym} no closes`);
  return { price: last, hi52: hi, asof: j.asof, via: "chart" };
}

async function loadOff(row) {
  const symbols = row.yahoo_fallback ? [row.yahoo, row.yahoo_fallback] : [row.yahoo];
  let lastErr;
  for (const sym of symbols) {
    try {
      const q = await fetchQuote(sym);
      return {
        live: true,
        pct: (q.price / q.hi52 - 1) * 100,
        asof: q.asof,
        via: "quote",
        symbol: q.sym || sym,
        price: q.price,
        hi52: q.hi52
      };
    } catch (e) { lastErr = e; }
  }
  for (const sym of symbols) {
    try {
      const q = await fetchChartOff(sym);
      return {
        live: true,
        pct: (q.price / q.hi52 - 1) * 100,
        asof: q.asof,
        via: "chart",
        symbol: sym,
        price: q.price,
        hi52: q.hi52
      };
    } catch (e) { lastErr = e; }
  }
  return {
    live: false,
    pct: row.off_high_tsy,
    asof: null,
    via: "tsy",
    error: String(lastErr && lastErr.message || lastErr || "unavailable")
  };
}

function markCell(test) {
  const mark = (test && test.mark) || "na";
  const icon = ICONS[mark] || "—";
  const text = mark === "na" ? (test && test.text && test.text !== "—" ? test.text : "—") : (test.text || "");
  if (mark === "na") return `<span class="mark na"><span class="ico">${icon}</span></span>`;
  return `<span class="mark ${mark}"><span class="ico">${icon}</span><span class="txt">${text}</span></span>`;
}

const state = {
  rows: [],
  sortKey: "score",
  sortDir: "desc",
  fundamentals: null
};

function sortValue(row, key) {
  if (key === "company") return row.company.toLowerCase();
  if (key === "ticker") return row.ticker.toLowerCase();
  if (key === "off") return row.off.pct;
  if (key === "score") return row.score;
  if (TESTS.includes(key)) return MARK_RANK[row.tests[key].mark] ?? -1;
  return 0;
}

function sortedRows() {
  const { sortKey, sortDir, rows } = state;
  const dir = sortDir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const va = sortValue(a, sortKey);
    const vb = sortValue(b, sortKey);
    if (va < vb) return -1 * dir;
    if (va > vb) return 1 * dir;
    return a.tsyOrder - b.tsyOrder;
  });
}

function renderTable() {
  const rows = sortedRows();
  $("tbody").innerHTML = rows.map(row => {
    const live = row.off.live;
    const hl = row.highlight ? " highlight" : "";
    const offCls = row.off.pct < 0 ? "off neg" : "off";
    const scoreCls = row.score >= 4 ? "score high" : "score";
    const src = live ? "" : `<span class="src">TSY figure</span>`;
    const tip = live && row.off.price != null && row.off.hi52 != null
      ? ` title="Last ${row.off.price} vs 52-week high ${row.off.hi52}"`
      : (!live ? ` title="Live price unavailable; TSY snapshot figure"` : "");
    return `<tr class="${hl.trim()}">` +
      `<td class="name">${row.company}</td>` +
      `<td class="ticker">${row.ticker}</td>` +
      `<td class="${offCls}"${tip}>${offTxt(row.off.pct)}${src}</td>` +
      TESTS.map(k => `<td>${markCell(row.tests[k])}</td>`).join("") +
      `<td class="${scoreCls}">${row.score}/5</td>` +
      `</tr>`;
  }).join("");

  document.querySelectorAll("thead button[data-sort]").forEach(btn => {
    const key = btn.getAttribute("data-sort");
    if (key === state.sortKey) btn.setAttribute("aria-sort", state.sortDir === "asc" ? "ascending" : "descending");
    else btn.removeAttribute("aria-sort");
  });
}

function bindSort() {
  document.querySelectorAll("thead button[data-sort]").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-sort");
      if (state.sortKey === key) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      else {
        state.sortKey = key;
        state.sortDir = key === "company" || key === "ticker" ? "asc" : "desc";
      }
      renderTable();
    });
  });
}

function renderStatus() {
  const status = $("status");
  const live = state.rows.filter(r => r.off.live);
  const snap = state.rows.filter(r => !r.off.live);
  const now = fmtUKDateTime(new Date());
  const asofs = live.map(r => r.off.asof).filter(Boolean).sort();
  const priceWhen = asofs.length ? fmtUKFromIso(asofs[asofs.length - 1]) : null;
  const fund = state.fundamentals && state.fundamentals.as_of_label ? state.fundamentals.as_of_label : "Q4 2026";
  let src;
  if (live.length === state.rows.length) {
    src = `Off 52-week highs are live from Yahoo Finance via a Cloudflare Worker` +
      (priceWhen ? `, prices as of ${priceWhen}` : "") +
      `. Refreshed on this page load (${now}).`;
  } else if (live.length) {
    const names = snap.map(r => r.company).join(", ");
    src = `Off 52-week highs: ${live.length} of ${state.rows.length} live from Yahoo Finance via a Cloudflare Worker` +
      (priceWhen ? `, prices as of ${priceWhen}` : "") +
      `. ${names} ${snap.length === 1 ? "uses" : "use"} the TSY figure. Refreshed ${now}.`;
  } else {
    src = `Live prices could not be fetched, so Off 52-week highs are the TSY snapshot figures. Checked ${now}.`;
  }
  status.textContent = `${src} Fundamentals and test marks from the TSY scorecard, ${fund}.`;
}

async function main() {
  const status = $("status");
  try {
    const fundamentals = await (await fetch("fundamentals.json")).json();
    state.fundamentals = fundamentals;
    const loaded = await Promise.all(fundamentals.rows.map(async (row, i) => {
      const off = await loadOff(row);
      return {
        ...row,
        tsyOrder: i,
        off,
        ticks: ticksOf(row)
      };
    }));
    state.rows = loaded;
    renderTable();
    renderStatus();
  } catch (e) {
    status.textContent = "Could not load the scorecard: " + (e.message || e);
    $("tbody").innerHTML = `<tr><td class="name" colspan="9">Failed to load data.</td></tr>`;
    console.error(e);
  }
}

bindSort();
main();
