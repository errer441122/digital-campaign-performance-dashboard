// The rule of the page, run by Node on small cases and on the 36,694 real orders.
//     node --test tests/calls.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import R from "../docs/calls.js";

const file = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const TODAY = R.day("2026-12-14");
const ago = (n) => R.iso(TODAY - n);
const HEAD = "customer code,customer,vat number,salesperson,product line,type,status,last contact,do not contact,date,amount\n";
// An order every 45 days, the last one 100 days ago: `value` in each of the four quarters before, then nothing.
const past = (id, value = 100, extra = {}) => [100, 145, 190, 235, 280, 325, 370, 415, 460].map((d) => row(id, d, value / 2, extra)).join("");
const row = (id, days, value, { vat = "", owner = "", line = "", type = "", status = "", contact = "", stop = "", name = id } = {}) =>
  `${id},${name},${vat},${owner},${line},${type},${status},${contact},${stop},${typeof days === "number" ? ago(days) : days},${value}\n`;
const run = (rows, rules) => R.build(HEAD + rows, TODAY, rules);
const names = (list) => list.map((c) => c.customer);

test("on the real orders it finds the same customers as the Python analysis", () => {
  const { checks } = JSON.parse(file("../analysis/crm_slowing_metrics.json"));
  const orders = R.cells(file("../data/online_retail_orders.csv")).slice(1).map((r) => ({ id: r[0], order: r[1], date: r[2], value: r[6] }));
  assert.equal(orders.length, 36694);
  for (const c of checks) {
    const text = "customer id,order,date,amount\n" + orders.filter((o) => o.date <= c.today).map((o) => `${o.id},${o.order},${o.date},${o.value}`).join("\n");
    const b = R.build(text, R.day(c.today));
    assert.deepEqual([b.customers, b.slow.length, b.still, b.slow.filter((x) => x.season).length, b.waiting.length], [c.customers, c.slowing, c.still_ordering, c.season, c.not_yet]);
    assert.ok(Math.abs(b.missing - c.missing) < 1, `${b.missing} ${c.missing}`);
    assert.deepEqual(b.slow.slice(0, 20).map((x) => x.customer), c.top);
  }
});

test("a customer who still orders but half as much is on the list, the others are not", () => {
  const b = run(past("Half") + row("Half", 5, 50) + past("Same") + row("Same", 5, 100) + past("Gone") + past("Growing") + row("Growing", 5, 300));
  assert.deepEqual(names(b.tasks), ["Gone", "Half"]);
  assert.deepEqual([b.still, b.missing], [1, 150]);
});

test("one big order does not become the normal quarter, and a new customer is not judged", () => {
  const b = run(row("Opening", 200, 9000) + past("Opening") + row("Opening", 5, 100) + row("New", 80, 100) + row("New", 170, 100) + row("Once", 300, 5000));
  assert.deepEqual([b.tasks.length, b.fresh], [0, 1]);
});

test("the same company under two codes is one customer, two bars with the same name are two", () => {
  const moved = past("C1", 100, { vat: "IT01234567890", name: "Studio" }) + row("C2", 5, 100, { vat: "01234567890", name: "Studio" });
  assert.deepEqual([run(moved).tasks.length, run(moved).merged[0].codes], [0, ["C1", "C2"]]);
  const bars = past("C1", 100, { vat: "00000000000", name: "Bar Sport" }) + row("C2", 5, 100, { vat: "00000000000", name: "Bar Sport" });
  assert.equal(run(bars).tasks.length, 1);
});

test("the brakes: who said no, who was just contacted, who has a credit note", () => {
  const b = run(past("No", 900, { stop: "yes" }) + past("Told", 800, { contact: ago(10) }) + past("Told long ago", 700, { contact: ago(40) })
    + past("Credit", 600) + row("Credit", 5, 200) + row("Credit", 3, 80, { type: "Credit note" }));
  assert.deepEqual(b.tasks.map((x) => `${x.action} ${x.customer} ${x.missing}`), ["call Told long ago 700", "ask Credit 480"]);
  assert.deepEqual([names(b.told), b.stopped, b.tasks[1].credit.amount], [["Told"], 1, 80]);
});

test("each salesperson gets the calls they can make, the rest is written to", () => {
  const b = run(["A", "B", "C"].map((x, i) => past(x, 300 - i, { owner: "Sara" })).join("") + past("D", 50, { owner: "Luca" }), { calls: 2 });
  assert.deepEqual(b.tasks.map((x) => `${x.action} ${x.customer}`), ["call A", "call B", "call D", "write C"]);
});

test("a no is a no however it is written, and on whichever row it is", () => {
  for (const stop of ["yes", "Sì", "X", "12/03/2026", "ha chiesto di no", "GDPR", "STOP", "✓", "✗", "+", "*", "да"]) assert.equal(run(past("A", 900, { stop })).stopped, 1, stop);
  for (const stop of ["", "no", "No", "0", "-", "—", "FALSE", "falso", "n/a"]) assert.equal(run(past("A", 900, { stop })).stopped, 0, stop);
  assert.deepEqual([run(past("A")).noStop, R.build("customer,date,amount\nA,2026-01-01,1", TODAY).noStop], [false, true]);
  const ours = past("A", 900, { vat: "IT123" });
  for (const only of [row("A", 20, 50, { vat: "123", status: "cancelled", stop: "x" }), row("A", "", 50, { stop: "x" }), row("B", "", 50, { vat: "123", stop: "x" })])
    assert.deepEqual([run(ours + only).stopped, run(ours + only).tasks.length], [1, 0], only);
  assert.equal(run(ours + row("A", 20, 50, { vat: "123", status: "cancelled", contact: ago(3) })).told.length, 1);
  assert.deepEqual(run(ours + row("A", 20, 50, { vat: "123", contact: "last week" })).fix.map((x) => x.why), ["badContact"]);
});

// The same order every so many days, the last one so many days ago.
const every = (id, days, last, value, extra) => Array.from({ length: Math.ceil((480 - last) / days) }, (_, i) => row(id, last + days * i, value, extra)).join("");
const lines = (list) => list.map((x) => `${x.line} ${x.every} ${x.silent} ${x.longest}`);

test("who stopped a product they always reorder is on the list, even if they buy more of the rest", () => {
  const rest = every("Hotel", 30, 10, 300, { line: "Paper" });
  const b = run(every("Hotel", 20, 50, 100, { line: "Coffee" }) + rest + row("Hotel", 12, 900, { line: "Paper" }));
  assert.deepEqual([lines(b.tasks[0].late), b.tasks[0].slowing, b.tasks[0].missing], [["Coffee 20 50 20"], false, 250]);
  assert.equal(run(every("Hotel", 20, 40, 100, { line: "Coffee" }) + rest).tasks.length, 0); // exactly double: not late yet
  assert.equal(run(every("Hotel", 20, 40, 100, { line: "Coffee" }) + rest, { late: 1.5 }).tasks.length, 1);
  assert.equal(run(every("Hotel", 7, 50, 40, { line: "Coffee" }) + rest).tasks.length, 0); // bought every week: any holiday would be an alert
  assert.equal(run([100, 200, 300].map((d) => row("Hotel", d, 80, { line: "Coffee" })).join("") + rest).tasks.length, 0); // three times are not a habit
});

test("who orders seldom and is still within their time is left alone", () => {
  const b = run(every("Seldom", 80, 100, 500) + every("Often", 30, 100, 500));
  assert.deepEqual([names(b.tasks), names(b.waiting), b.waiting[0].every, b.waiting[0].silent], [["Often"], ["Seldom"], 80, 100]);
  assert.deepEqual(names(run(every("Seldom", 80, 161, 500)).tasks), ["Seldom"]);
  // within their time as a whole, but late with a product: they are called for that
  const c = run(every("Seldom", 60, 110, 500, { line: "Paper" }) + every("Seldom", 60, 170, 200, { line: "Coffee" }));
  assert.deepEqual([names(c.tasks), c.waiting.length, lines(c.tasks[0].late)], [["Seldom"], 0, ["Coffee 60 170 60"]]);
});

test("the season is said, or used", () => {
  // nothing in this quarter, and nothing in the same quarter a year ago
  const winter = [110, 150, 200, 250, 300, 350, 460, 500].map((d) => row("Beach", d, 100)).join("");
  assert.equal(run(winter).tasks[0].season, true);
  assert.equal(run(winter, { seasonal: true }).tasks.length, 0);
});

test("rows nobody can read are listed, not guessed", () => {
  const b = run(past("A") + row("A", "31/02/2026", 10) + row("A", -20, 10) + row("A", "", 10) + row("A", 5, "n/a") + row("", 5, 10) + row("A", 5, 10, { status: "Cancelled" }));
  assert.deepEqual([b.fix.map((f) => f.why), b.cancelled], [["badDate", "future", "noDate", "badAmount", "noCustomer"], 1]);
});

test("overlapping exports are counted once, but only when an order number says so", () => {
  const twice = "order number,customer,date,amount\n" + `7,A,${ago(5)},10\n`.repeat(2);
  assert.equal(R.build(twice, TODAY).repeated, 1);
  assert.equal(R.build(twice.replace("order number", "note"), TODAY).repeated, 0);
});

test("amounts as Excel, SAP and accountants write them", () => {
  assert.deepEqual(["1.234,50", "1,234.50", "€ 1.234", "12,5", "100,00-", "(80.00)", "-7", "€ -7,5"].map(R.amount), [1234.5, 1234.5, 1234, 12.5, -100, -80, -7, -7.5]);
  assert.ok(Number.isNaN(R.amount("n/a")) && Number.isNaN(R.amount("")));
});

test("a file it cannot read is refused with the reason", () => {
  const code = (text) => { try { R.build(text, TODAY); } catch (e) { return [e.code, e.detail]; } };
  assert.deepEqual(code("order,customer\n1,A"), ["columns", ["date", "amount"]]);
  assert.deepEqual(code("date,amount\n2026-01-01,1"), ["columns", ["customer"]]);
  assert.deepEqual(code("customer,date,amount\nA,12/31/2026,5"), ["monthFirst", undefined]);
  assert.deepEqual(code("customer,date,amount"), ["empty", undefined]);
  assert.equal(R.build("Ragione sociale;Data fattura;Imponibile\nA;14/12/2026;1.234,50", TODAY).customers, 1);
});

test("the files to download do not run formulas in Excel", () => {
  const nasty = ["=1+1", "Bar;=1+1", "Bar,=1+1", 'Bar;"=1+1', 'Bar;" =1+1', 'Bar;" " =1+1', "Bar; @SUM(1)", "Bar\t-1", "Bar\n=1+1", " =1+1"];
  for (const written of [",", ";"]) for (const opened of [",", ";"])
    for (const cell of R.csv(nasty.map((v) => ["Rossi", v, "end"]), written).split(new RegExp(`[${opened}\\t\\r\\n]`)))
      assert.doesNotMatch(cell, /^[\s"]*[=+\-@]/, cell);
});

test("the invented company: what the page shows", () => {
  const b = R.build(file("../docs/example.csv"), TODAY);
  const count = (a) => b.tasks.filter((x) => x.action === a).length;
  assert.deepEqual([b.customers, b.slow.length, b.still, Math.round(b.missing)], [82, 31, 23, 21267]);
  assert.deepEqual([count("call"), count("ask"), count("write"), b.told.length, b.stopped, b.fresh], [14, 1, 14, 1, 1, 7]);
  assert.deepEqual(names(b.waiting).sort(), ["Boutique 23", "Studio 23"]);
  assert.deepEqual([b.cancelled, b.repeated, b.fix.map((x) => x.why)], [1, 3, ["noCustomer", "badDate", "badAmount", "future"]]);
  assert.deepEqual(b.merged, [{ customer: "Studio 22", codes: ["C136", "C201"] }]);
  // The most money missing comes first, but there is a credit note of 2 December: first find out what happened.
  assert.deepEqual([b.tasks[0].customer, b.tasks[0].action], ["Bar 17", "ask"]);
  for (const who of ["Anna", "Luca", "Sara"]) assert.equal(b.tasks.filter((x) => x.owner === who && x.action !== "write").length, 5);
  assert.deepEqual(b.tasks.filter((x) => x.season).map((x) => x.customer), ["Hotel 03"]);

  // The customer at the top of the page is one of the list, with the same numbers and the same orders.
  const page = file("../docs/call.html"), hero = eval(`(${/const HERO = (\{.*\});/.exec(page)[1]})`), top = b.tasks.find((x) => x.customer === hero.customer);
  const { rows } = R.read(file("../docs/example.csv")), own = rows.filter((l) => l.customer === hero.customer);
  const days = (mine) => [...new Set(own.filter((l) => mine(l.line === "Coffee")).map((l) => TODAY - l.date))].filter((d) => d >= 0 && d < 365).sort((x, y) => y - x);
  assert.deepEqual([days((coffee) => coffee), days((coffee) => !coffee)], [hero.line, hero.rest]);
  assert.deepEqual([top.owner, top.action, top.slowing, top.late.length, Math.round(top.late[0].every), top.late[0].silent, top.silent], ["Luca", "call", false, 1, 19, 109, 5]);
  assert.ok(top.late[0].longest < 109);
  for (const said of ["Why Luca should call Boutique 20", "about every 19 days. The last time was 109 days ago", "last order 5 days ago", "ogni 19 giorni circa. L'ultima volta è stata 109 giorni fa", "ultimo ordine 5 giorni fa"]) assert.ok(page.includes(said), said);
});
