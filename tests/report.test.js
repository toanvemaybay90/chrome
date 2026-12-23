const test = require("node:test");
const assert = require("node:assert");
const { parseRange, parseRow, mergeTasks, classify, buildReport, todayOf } = require("../extension/report.js");

const now = new Date(2026, 11, 23, 8, 10);
const today = todayOf(now);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const range = (s, t = today) => { const r = parseRange(s, t); return r && [iso(r.start), iso(r.end)]; };
const task = (o) => ({ name: "Việc", unit: "Phòng A", percent: 0, ...parseRange(o.range, today), ...o });

test("thời hạn có năm, thiếu năm và vắt qua năm mới", () => {
  assert.deepEqual(range("01/12/2026 - 31/12/2026"), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(range("01/12 đến 25/12"), ["2026-12-01", "2026-12-25"]);
  assert.deepEqual(range("20/12 - 10/01/2027"), ["2026-12-20", "2027-01-10"]);
  assert.deepEqual(range("20/12 - 10/01"), ["2026-12-20", "2027-01-10"]);
  assert.deepEqual(range("20/12 - 10/01", new Date(Date.UTC(2027, 0, 5))), ["2026-12-20", "2027-01-10"]);
  assert.deepEqual(range("01/03/2025 - 31/12/2030"), ["2025-03-01", "2030-12-31"]);
  assert.equal(range("Nghị định 30/2020/NĐ-CP"), null);
  assert.equal(range("31/02 - 05/03"), null);
});

test("phân loại đúng ở các mốc ngày", () => {
  const note = (r, percent) => classify(task({ range: r, percent }), today).note;
  assert.equal(note("01/12 - 22/12", 50), "Quá hạn 1 ngày");
  assert.equal(note("01/12 - 23/12", 50), "Đến hạn hôm nay");
  assert.equal(note("01/12 - 26/12", 50), "Sắp đến hạn, còn 3 ngày");
  assert.equal(note("01/12 - 27/12", 50), "");
  assert.equal(note("01/12 - 27/12", 0), "Lưu ý: còn 4 ngày mà tiến độ vẫn 0%");
  assert.equal(note("01/12 - 22/12", 100), "Đã hoàn thành");
  assert.equal(note("01/01/2025 - 31/12/2030", 0), "Việc định kỳ");
  assert.match(note("01/12 - 22/12", null), /Không đọc được tiến độ/);
});

test("dòng không có tiêu đề cột: tên có % và ngày không bị nhầm", () => {
  const t = parseRow({
    cells: [], headers: [], links: [],
    text: "1\nPhòng Kế hoạch\nBáo cáo giải ngân đạt 95% từ 01/10 đến 05/10 của toàn đơn vị\n40%\n01/12 - 25/12",
  }, today);
  assert.equal(t.unit, "Phòng Kế hoạch");
  assert.equal(t.percent, 40);
  assert.match(t.name, /^Báo cáo giải ngân/);
  assert.equal(iso(t.end), "2026-12-25");
});

test("đọc lại cùng trang không nhân đôi, hai việc trùng tên vẫn đủ hai", () => {
  const page = [task({ range: "01/12 - 25/12" }), task({ range: "01/12 - 25/12" })];
  const once = mergeTasks([], page);
  assert.equal(once.length, 2);
  const again = mergeTasks(once, page.map((t) => ({ ...t, percent: 80 })));
  assert.deepEqual(again.map((t) => t.percent), [80, 80]);
});

test("báo cáo thiếu việc phải nói rõ là chưa đầy đủ", () => {
  const r = buildReport([task({ range: "01/12 - 31/12", percent: 50 })], 3, now);
  assert.match(r, /mới đọc được 1 việc/);
  assert.doesNotMatch(r, /Không có việc quá hạn/);
  assert.doesNotMatch(r, /[*#]|---/);
});
