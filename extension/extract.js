// Chạy bên trong trang web. Chỉ đọc nội dung hiển thị: không bấm, không sửa, không gửi gì.
// Hàm phải tự chứa đủ mọi thứ vì được chrome.scripting đưa nguyên vào trang.
function extractPage() {
  const HEADING = /công việc tôi xử lý chính\s*\(\s*(\d+)\s*\)/i;
  const DATE = "(?<![\\d/])\\d{1,2}/\\d{1,2}(?:/\\d{4})?(?![\\d/])";
  const RANGE = new RegExp(DATE + "[^\\d]{1,15}(?:\\d{1,2}:\\d{2}[^\\d]{1,5})?" + DATE);
  const text = (el) => (el.innerText || "").normalize("NFC").trim();
  const visible = (el) => el.getClientRects().length > 0;
  const deepest = (root, re) =>
    [root, ...root.querySelectorAll("*")].filter(
      (el) => visible(el) && re.test(text(el)) && ![...el.children].some((c) => re.test(text(c)))
    );

  const result = { url: location.href, found: false, total: null, rows: [], raw: "" };
  if (!document.body) return result;
  result.raw = text(document.body);

  const heading = deepest(document.body, HEADING)[0];
  if (!heading) return result;
  result.found = true;
  result.total = Number(text(heading).match(HEADING)[1]);

  // Vùng nhỏ nhất chứa cả tiêu đề mục và ít nhất một dòng có thời hạn.
  let section = heading;
  while (section !== document.body && !RANGE.test(text(section))) section = section.parentElement;
  if (!RANGE.test(text(section))) return result;

  const hits = deepest(section, RANGE);
  const rows = new Set();
  for (const hit of hits) {
    const tr = hit.closest("tr");
    if (tr && section.contains(tr) && !tr.contains(heading)) {
      rows.add(tr);
      continue;
    }
    let el = hit;
    while (
      el.parentElement && el !== section && el.parentElement !== section &&
      !el.parentElement.contains(heading) &&
      hits.filter((h) => el.parentElement.contains(h)).length === 1
    ) el = el.parentElement;
    rows.add(el);
  }

  for (const row of rows) {
    let cells = [];
    let headers = [];
    if (row.tagName === "TR") {
      cells = [...row.cells].map(text);
      const table = row.closest("table");
      const head = [...table.rows].find(
        (r) => r !== row && r.cells.length === row.cells.length &&
          /tiến độ|thời hạn|tên công việc/i.test(text(r)) && !RANGE.test(text(r))
      );
      if (head) headers = [...head.cells].map(text);
    }
    const links = [...row.querySelectorAll("a")].map(text).filter(Boolean);
    result.rows.push({ cells, headers, links, text: text(row) });
  }
  return result;
}

if (typeof module !== "undefined") module.exports = { extractPage };
