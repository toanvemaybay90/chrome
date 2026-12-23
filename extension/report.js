// Phần tính toán thuần: từ dòng chữ đọc được thành công việc, rồi thành báo cáo.
const DATE_SRC = "(?<![\\d/])(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?(?![\\d/])";
const RANGE_SRC = DATE_SRC + "[^\\d]{1,15}(?:\\d{1,2}:\\d{2}[^\\d]{1,5})?" + DATE_SRC;
const PERCENT = /(\d{1,3}(?:[.,]\d+)?)\s*%/g;
const UNIT = /^(phòng|ban|văn phòng|trung tâm|công ty|tổng công ty|chi nhánh|đảng|công đoàn|đoàn|hội đồng|khối|đội|tổ)(?=\s)/i;
const DAY = 86400000;

const oneLine = (s) => s.replace(/\s+/g, " ").trim();
const last = (list) => list[list.length - 1];

function makeDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}

function todayOf(now) {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

function parseRange(text, today) {
  const m = last([...text.matchAll(new RegExp(RANGE_SRC, "g"))]);
  if (!m) return null;
  const [d1, m1, y1, d2, m2, y2] = m.slice(1).map((v) => (v ? Number(v) : null));
  const year = today.getUTCFullYear();
  let startYear = y1 ?? y2 ?? year;
  let endYear = y2 ?? year;
  let start = makeDate(startYear, m1, d1);
  let end = makeDate(endYear, m2, d2);
  if (!start || !end) return null;
  if (end < start) {
    // Khoảng thời gian vắt qua năm mới.
    if (y2 && !y1) startYear -= 1;
    else if (!y2 && y1) endYear = m2 * 100 + d2 < m1 * 100 + d1 ? y1 + 1 : y1;
    else if (!y1 && !y2) today >= start ? (endYear += 1) : (startYear -= 1);
    else return null;
    start = makeDate(startYear, m1, d1);
    end = makeDate(endYear, m2, d2);
    if (!start || !end) return null;
  }
  return { start: start.getTime(), end: end.getTime(), yearGuessed: !y2 };
}

function parsePercent(text) {
  const m = last([...text.matchAll(PERCENT)]);
  return m ? Number(m[1].replace(",", ".")) : null;
}

function parseRow(row, today) {
  const column = (re) => {
    const i = row.headers.findIndex((h) => re.test(h));
    return i >= 0 ? row.cells[i] || "" : "";
  };
  const lines = row.text.split(/[\n\t]+/).map(oneLine).filter(Boolean);
  const range = parseRange(column(/thời hạn|hạn xử lý|thời gian/i), today) || parseRange(row.text, today);

  const isRange = (l) => new RegExp(DATE_SRC).test(l) && l.length < 45;
  const isPercent = (l) => /^\D{0,20}\d{1,3}(?:[.,]\d+)?\s*%$/.test(l);
  const words = lines.filter((l) => !isRange(l) && !isPercent(l) && !/^[\d.\s]+$/.test(l));
  const longest = (list) => list.reduce((a, b) => (b.length > a.length ? b : a), "");

  const links = row.links.map(oneLine).filter((l) => l.length >= 8 && !isRange(l) && !UNIT.test(l));
  const name = oneLine(column(/tên công việc|nội dung|^công việc/i)) ||
    longest(links) || longest(words.filter((l) => !UNIT.test(l))) || longest(words);
  const unit = oneLine(column(/đơn vị|người giao|nơi giao/i)) ||
    words.find((l) => l !== name && UNIT.test(l)) || "";

  let percent = parsePercent(column(/tiến độ|hoàn thành/i));
  if (percent === null) percent = parsePercent(lines.filter(isPercent).join("\n"));
  if (percent === null) percent = parsePercent(lines.filter((l) => l !== name).join("\n"));

  return { name, unit, percent, ...(range || { start: null, end: null, yearGuessed: false }) };
}

// Gộp thêm một trang vào danh sách; đọc lại cùng một trang thì cập nhật, không nhân đôi.
function mergeTasks(existing, incoming) {
  const merged = new Map(existing.map((t) => [t.key, t]));
  const seen = {};
  for (const task of incoming) {
    const base = [task.name, task.unit, task.start, task.end].join("|");
    seen[base] = (seen[base] || 0) + 1;
    const key = base + "|" + seen[base];
    merged.set(key, { ...task, key });
  }
  return [...merged.values()];
}

function classify(task, today) {
  const info = { overdue: 0, soon: false, done: task.percent !== null && task.percent >= 100, note: "" };
  if (info.done) return { ...info, note: "Đã hoàn thành" };
  if (task.end === null) return { ...info, note: "Không đọc được thời hạn, cần xem lại" };
  const left = Math.round((task.end - today.getTime()) / DAY);
  if (task.percent === null) {
    return { ...info, note: "Không đọc được tiến độ, cần xem lại" + (left < 0 ? "; đã qua ngày kết thúc" : "") };
  }
  if (left < 0) return { ...info, overdue: -left, note: `Quá hạn ${-left} ngày` };
  if (task.end - task.start >= 730 * DAY) return { ...info, note: "Việc định kỳ" };
  if (left <= 3) {
    return { ...info, soon: true, note: left === 0 ? "Đến hạn hôm nay" : `Sắp đến hạn, còn ${left} ngày` };
  }
  if (left <= 15 && task.percent === 0) return { ...info, note: `Lưu ý: còn ${left} ngày mà tiến độ vẫn 0%` };
  return info;
}

function formatDate(ms) {
  if (ms === null) return "chưa rõ";
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, "0");
  return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

function buildReport(tasks, total, now) {
  const today = todayOf(now);
  const items = tasks.map((t) => ({
    ...t, ...classify(t, today),
    title: t.name || "(không đọc được tên)",
    from: t.unit || "chưa rõ đơn vị giao",
    progress: t.percent === null ? "chưa rõ" : String(t.percent).replace(".", ",") + "%",
  }));
  const overdue = items.filter((t) => t.overdue).sort((a, b) => b.overdue - a.overdue);
  const time = `${now.getHours()}h${String(now.getMinutes()).padStart(2, "0")}`;
  const out = [
    `BÁO CÁO CÔNG VIỆC VATM – ${time} ngày ${formatDate(today.getTime())}`,
    `Mục: Công việc tôi xử lý chính (${total} việc)`,
  ];
  if (tasks.length !== total) {
    out.push(`CHÚ Ý: Trang ghi ${total} việc nhưng mới đọc được ${tasks.length} việc. Báo cáo chưa đầy đủ.`);
  }
  out.push("", "I. TỔNG QUAN",
    `Tổng số việc xử lý chính: ${total}`,
    `Số việc quá hạn: ${overdue.length}`,
    `Số việc đến hạn trong 3 ngày tới: ${items.filter((t) => t.soon).length}`,
    `Số việc đã hoàn thành 100%: ${items.filter((t) => t.done).length}`,
    "", "II. VIỆC QUÁ HẠN, CẦN ƯU TIÊN");
  if (overdue.length) {
    overdue.forEach((t, i) => out.push(
      `${i + 1}. ${t.title} – ${t.from} – tiến độ ${t.progress} – hạn ${formatDate(t.end)}, quá hạn ${t.overdue} ngày.`));
  } else {
    out.push(tasks.length === total && !items.some((t) => /cần xem lại/.test(t.note))
      ? "Không có việc quá hạn." : "Không thấy việc quá hạn trong số việc đã đọc được.");
  }
  out.push("", "III. DANH SÁCH CÔNG VIỆC");
  items.forEach((t, i) => out.push(
    `${i + 1}. ${t.title} – ${t.from} – ${t.progress} – ${formatDate(t.start)} đến ${formatDate(t.end)}.` +
    (t.note ? ` ${t.note}.` : "")));
  if (items.some((t) => t.yearGuessed)) {
    out.push("", "Ghi chú: thời hạn không ghi năm trên trang được suy ra theo năm hiện tại.");
  }
  return out.join("\n");
}

if (typeof module !== "undefined") {
  module.exports = { parseRange, parseRow, mergeTasks, classify, buildReport, todayOf };
}
