// The rule behind the page: who buys less than usual, who is late with a product they always reorder, who to call this week.
// No dependencies, no network: the orders stay where they are read.
// src/crm_slowing.py measures the same rule on real orders; tests/calls.test.mjs checks that they agree.
"use strict";

const RULES = {
  period: 90, // days in a "quarter": the last one is compared with the four before it
  low: 67,    // under this percent of the normal quarter a customer is slowing down
  late: 2,    // silent for more than this many times the days that usually pass between two orders: late
  calls: 5,   // calls a week for each salesperson
  again: 30,  // days before the same customer is contacted again
};
const SEASON = 33; // under this percent of it in the same quarter a year ago: maybe it is only their season
const ORDERS = 4;  // orders on different days before "usually" means something
const OFTEN = 10;  // who usually reorders sooner than this would be late after every holiday: no alert

// Column names recognised in English and Italian, after plain().
const NAMES = {
  date: ["order date", "invoice date", "document date", "date", "data ordine", "data fattura", "data documento", "data"],
  amount: ["net amount", "amount", "net value", "value", "total", "revenue", "imponibile", "importo netto", "importo", "valore", "totale", "fatturato"],
  customer: ["customer name", "customer", "company", "client", "ragione sociale", "nome cliente", "cliente", "azienda"],
  code: ["customer code", "customer id", "customer no", "customer number", "account number", "codice cliente", "cod cliente", "id cliente"],
  vat: ["vat number", "vat no", "vat", "tax id", "partita iva", "p iva", "piva"],
  email: ["email", "e mail", "mail"],
  owner: ["salesperson", "sales rep", "account manager", "agent", "owner", "agente", "commerciale", "venditore", "referente"],
  line: ["product line", "product family", "product group", "category", "family", "linea prodotto", "famiglia", "categoria", "gruppo merceologico", "linea"],
  order: ["order number", "order no", "order id", "order", "invoice number", "invoice no", "invoice", "document number", "numero ordine", "n ordine", "nr ordine", "ordine", "numero fattura", "fattura", "numero documento"],
  type: ["document type", "doc type", "type", "tipo documento", "tipo doc", "tipo"],
  status: ["status", "stato"],
  contacted: ["last contact", "contacted on", "ultimo contatto", "contattato il"],
  stop: ["do not contact", "do not call", "no contact", "opt out", "opted out", "unsubscribed", "non contattare", "non chiamare", "disiscritto"],
};
const CREDIT = /^(nc|nota (di )?credito|credit( note| memo)?|td04|reso|return|refund)\b/;
const CANCELLED = /^(cancel|annull|void)/;
// Whatever is written in "do not contact" counts as a no from the customer, unless it plainly says otherwise.
const free = (cell) => /^[\s\-–—/.]*$/.test(cell) || /^(0|n|no|f|false|falso|n a|n d)$/.test(plain(cell));

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const problem = (code, detail) => Object.assign(new Error(code), { code, detail });

// Cells of a file or of a paste from Excel: tab, semicolon or comma, with quotes.
function cells(text) {
  text = String(text).replace(/^\uFEFF/, "");
  const head = text.split("\n", 1)[0];
  const sep = ["\t", ";", ","].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], row = rows[rows.length - 1], n = row.length - 1;
    if (quoted) {
      if (c !== '"') row[n] += c;
      else if (text[i + 1] === '"') { row[n] += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && row[n] === "") quoted = true;
    else if (c === sep) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[n] += c;
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// Days since 1970. null when empty, NaN when it is not a date.
function day(text) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  let m, y, mo, d;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t))) [y, mo, d] = m.slice(1).map(Number);
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(t))) [d, mo, y] = m.slice(1).map(Number);
  else return NaN;
  if (y < 100) y += 2000;
  const ms = Date.UTC(y, mo - 1, d), back = new Date(ms);
  return back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? ms / 864e5 : NaN;
}
const iso = (n) => (n == null ? "" : new Date(n * 864e5).toISOString().slice(0, 10));

// "1.234,50", "1,234.50", "€ 1234.5", "100,00-" (SAP), "(100.00)" -> a number; NaN when there is none.
function amount(text) {
  const t = String(text ?? "").trim();
  let s = t.replace(/[^\d.,]/g, "");
  const cut = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const decimals = cut < 0 ? 0 : s.length - cut - 1;
  if (cut >= 0) s = decimals === 3 && !/[.,].*[.,]/.test(s) ? s.replace(/[.,]/, "") : s.slice(0, cut).replace(/[.,]/g, "") + "." + s.slice(cut + 1);
  const n = /\d/.test(s) ? Number(s) : NaN;
  return /^\(.*\)$|-$|^\D*-/.test(t) ? -n : n;
}

function read(text) {
  const [head, ...body] = cells(text);
  if (!body.length) throw problem("empty");
  const names = head.map(plain), at = {};
  for (const [role, known] of Object.entries(NAMES)) {
    const i = known.map((n) => names.indexOf(n)).find((x) => x >= 0);
    if (i !== undefined) at[role] = i;
  }
  const missing = ["date", "amount"].filter((c) => !(c in at));
  if (!("customer" in at) && !("code" in at) && !("vat" in at)) missing.push("customer");
  if (missing.length) throw problem("columns", missing);

  // 12/31/2026: a file with the month first would be read wrong in silence, so it is refused.
  if (body.some((r) => ["date", "contacted"].some((c) => c in at && /^\d{1,2}[-/.](1[3-9]|2\d|3[01])[-/.]\d{2}/.test(String(r[at[c]] ?? "").trim())))) throw problem("monthFirst");

  // Two exports that overlap repeat whole rows. Without an order number two equal rows can be two orders: they stay.
  const seen = new Set(), rows = [];
  let repeated = 0;
  body.forEach((r, i) => {
    const whole = JSON.stringify(r);
    if ("order" in at && seen.has(whole)) { repeated++; return; }
    seen.add(whole);
    const l = { row: i + 2 };
    for (const role of Object.keys(NAMES)) l[role] = role in at ? String(r[at[role]] ?? "").trim() : "";
    l.date = day(l.date); l.contacted = day(l.contacted); l.amount = amount(l.amount);
    if (CREDIT.test(plain(l.type))) l.amount = -Math.abs(l.amount);
    rows.push(l);
  });
  return { rows, repeated, has: at };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// One customer against their own past. normal is null when they are too new to say.
function judge(rows, today, { period, low, seasonal }) {
  const spend = [0, 0, 0, 0, 0];
  let first = Infinity, last = -Infinity, yearAgo = 0;
  for (const { date, amount } of rows) {
    first = Math.min(first, date);
    if (amount > 0) last = Math.max(last, date);
    const ago = today - date;
    if (ago < period * 5) spend[Math.floor(ago / period)] += amount;
    if (ago >= 365 && ago < 365 + period) yearAgo += amount;
  }
  const cents = (x) => Math.round(x * 100) / 100;
  const now = cents(spend[0]), past = [1, 2, 3, 4].filter((j) => first <= today - period * (j + 1) + 1);
  if (first > today - 365 - period + 1) yearAgo = null;
  let normal = past.length >= 2 ? median(past.map((j) => cents(spend[j]))) : null;
  const season = normal != null && yearAgo != null && cents(yearAgo) * 100 < normal * SEASON;
  if (seasonal && yearAgo != null) normal = cents(yearAgo);
  return { normal, now, last, past, slowing: normal > 0 && now * 100 < normal * low, season: season && !seasonal };
}

// The days that usually pass between two orders, and those since the last one. null with too few orders to say.
function rhythm(rows, today) {
  const days = [...new Set(rows.filter((l) => l.amount > 0).map((l) => l.date))].sort((a, b) => a - b);
  const gaps = days.slice(1).map((d, i) => d - days[i]);
  return days.length < ORDERS ? null : { every: median(gaps), silent: today - days[days.length - 1], longest: Math.max(...gaps) };
}
const put = (map, key, row) => { if (!map.has(key)) map.set(key, []); map.get(key).push(row); };

function build(text, today, rules = {}) {
  rules = { ...RULES, ...rules };
  const { rows, repeated, has } = read(text), fix = [], groups = new Map(), never = new Set(), contact = new Map();
  let cancelled = 0;
  // The same company under two codes is one customer. "Bar Sport" twice is not: names are used only without a code.
  const keys = (l) => {
    const vat = l.vat.replace(/[^0-9a-z]/gi, "").toUpperCase().replace(/^[A-Z]{2}(?=\d)/, "");
    return [/[1-9A-Z]/.test(vat) && "v" + vat, l.code && "c" + plain(l.code), !l.code && plain(l.customer) && "n" + plain(l.customer)].filter(Boolean);
  };
  // Who said no and who was just contacted: read on every row, also on those that are not counted as orders.
  for (const l of rows) for (const k of keys(l)) {
    if (!free(l.stop)) never.add(k);
    if (l.contacted > (contact.get(k) ?? 0)) contact.set(k, l.contacted);
  }
  for (const l of rows) {
    if (Number.isNaN(l.contacted)) fix.push({ row: l.row, order: l.order, customer: l.customer || l.code, why: "badContact" });
    if (CANCELLED.test(plain(l.status))) { cancelled++; continue; }
    const [key] = keys(l);
    const why = !key ? "noCustomer" : l.date == null ? "noDate" : Number.isNaN(l.date) ? "badDate" : l.date > today ? "future" : Number.isNaN(l.amount) ? "badAmount" : "";
    if (why) { fix.push({ row: l.row, order: l.order, customer: l.customer || l.code, why }); continue; }
    put(groups, key, l);
  }

  const slow = [], merged = [], waiting = [];
  let fresh = 0;
  for (const [key, own] of groups) {
    const j = judge(own, today, rules);
    const latest = own.reduce((a, b) => (b.date >= a.date ? b : a));
    const name = latest.customer || latest.code || latest.vat;
    const codes = [...new Set(own.map((l) => l.code).filter(Boolean))], ids = [...new Set(own.flatMap(keys))];
    if (codes.length > 1) merged.push({ customer: name, codes });
    if (j.normal == null) { fresh++; continue; }
    // A product they always reorder and is late, even if they keep buying the rest.
    const byLine = new Map();
    for (const l of own) if (l.line) put(byLine, plain(l.line), l);
    const late = [...byLine.values()].map((ls) => {
      const { normal, now } = judge(ls, today, rules);
      return { line: ls[0].line, ...rhythm(ls, today), missing: normal - now };
    }).filter((x) => x.every >= OFTEN && x.silent > x.every * rules.late && x.silent < 365 && x.missing > 0).sort((a, b) => b.missing - a.missing);
    // No order in the whole quarter, but they never order more often than that: it is not time yet.
    const usual = rhythm(own, today), early = usual && usual.silent >= rules.period && usual.silent <= usual.every * rules.late;
    if (!late.length && early && j.slowing) waiting.push({ customer: name, ...usual });
    if (!late.length && (early || !j.slowing)) continue;
    const credit = own.filter((l) => l.amount < 0 && today - l.date < rules.period).sort((a, b) => b.date - a.date)[0];
    slow.push({
      key, customer: name, code: codes.join(" + "), email: latest.email, owner: latest.owner, normal: j.normal, now: j.now,
      slowing: j.slowing, missing: j.slowing ? j.normal - j.now : late.reduce((n, x) => n + x.missing, 0),
      last: j.last, silent: today - j.last, still: today - j.last < rules.period, season: j.season, late, usual,
      credit: credit ? { on: credit.date, amount: -credit.amount } : null,
      contacted: Math.max(...ids.map((k) => contact.get(k) ?? 0)) || null,
      stop: ids.some((k) => never.has(k)),
    });
  }
  slow.sort((a, b) => b.missing - a.missing || (a.key < b.key ? -1 : 1));

  // The brakes come before the list: who said no, who was just contacted, who has a credit note.
  const calls = new Map(), tasks = [], told = [];
  let stopped = 0;
  for (const c of slow) {
    if (c.stop) { stopped++; continue; }
    if (c.contacted != null && today - c.contacted < rules.again) { told.push(c); continue; }
    const n = calls.get(c.owner) ?? 0;
    if (n < rules.calls) calls.set(c.owner, n + 1);
    tasks.push({ ...c, action: n >= rules.calls ? "write" : c.credit ? "ask" : "call" });
  }
  tasks.sort((a, b) => (a.action === "write") - (b.action === "write"));
  return {
    lines: rows.length, customers: groups.size, slow, tasks, told, waiting, stopped, fresh, fix, cancelled, repeated, merged, noStop: !("stop" in has), noLine: !("line" in has),
    missing: slow.reduce((n, c) => n + c.missing, 0), still: slow.filter((c) => c.still).length,
  };
}

// A cell that starts like a formula would run when the file is opened in Excel. Excel in Italian
// splits at ; and Excel in English at , so a formula could also hide after either of them.
const safe = (v) => (typeof v === "number" ? String(v) : String(v ?? "").replace(/(^|[;,\t\r\n])([\s"]*)(?=[=+\-@])/g, "$1$2'"));
const csv = (rows, sep = ",") => rows.map((r) => r.map((v) => {
  const s = safe(v);
  return /["\n\r;,\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(sep)).join("\r\n") + "\r\n";

if (typeof module !== "undefined") module.exports = { RULES, cells, day, iso, amount, read, judge, rhythm, build, csv };
