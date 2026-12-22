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
// One order of 100 in each of the four quarters before, then what is given.
const past = (id, value = 100, extra = {}) => [100, 190, 280, 370, 460].map((d) => row(id, d, value, extra)).join("");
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
    assert.deepEqual([b.customers, b.slow.length, b.still, b.slow.filter((x) => x.season).length], [c.customers, c.slowing, c.still_ordering, c.season]);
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

test("what they stopped buying is on the list; the season is said, or used", () => {
  const two = past("Hotel", 100, { line: "Coffee" }) + past("Hotel", 60, { line: "Paper" }) + row("Hotel", 5, 60, { line: "Paper" });
  assert.deepEqual(run(two).tasks[0].gone, ["Coffee"]);
  // nothing in this quarter, and nothing in the same quarter a year ago
  const winter = [100, 150, 200, 250, 300, 350, 460, 500].map((d) => row("Beach", d, 100)).join("");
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
  assert.deepEqual([b.customers, b.slow.length, b.still, Math.round(b.missing)], [80, 23, 15, 17319]);
  assert.deepEqual([count("call"), count("ask"), count("write"), b.told.length, b.stopped, b.fresh], [14, 1, 6, 1, 1, 7]);
  assert.deepEqual([b.cancelled, b.repeated, b.fix.map((x) => x.why)], [1, 3, ["noCustomer", "badDate", "badAmount", "future"]]);
  assert.deepEqual(b.merged, [{ customer: "Studio 22", codes: ["C136", "C201"] }]);
  // The most money missing comes first, but there is a credit note of 2 December: first find out what happened.
  assert.deepEqual([b.tasks[0].customer, b.tasks[0].action, b.tasks[0].gone], ["Bar 17", "ask", ["Tableware"]]);
  for (const who of ["Anna", "Luca", "Sara"]) assert.equal(b.tasks.filter((x) => x.owner === who && x.action !== "write").length, 5);
  assert.deepEqual(b.tasks.filter((x) => x.season).map((x) => x.customer), ["Hotel 03"]);
});
