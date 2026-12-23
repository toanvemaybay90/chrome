// Nạp tiện ích thật vào Chromium, chạy trên trang giả lập (không phải trang VATM thật).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const HOST = "https://vanphongdientu.vatm.vn";
const row = (i, unit, name, pct, time) =>
  `<tr><td>${i}</td><td>${unit}</td><td><a href="#">${name}</a></td><td>${pct}</td><td>${time}</td></tr>`;
const table = (total, rows) => `<div><h3>Công việc tôi xử lý chính (${total})</h3><table>
  <tr><th>STT</th><th>Đơn vị giao việc</th><th>Tên công việc</th><th>Tiến độ</th><th>Thời hạn</th></tr>
  ${rows}</table><a href="#">Sau&gt;</a></div>
  <div><h3>Công việc tôi phối hợp (1)</h3><table>${row(1, "Phòng X", "Việc phối hợp", "10%", "01/01/2026 - 02/01/2026")}</table></div>`;
const PAGES = {
  "/p1": table(3, row(1, "Phòng A", "Lập kế hoạch năm", "50%", "01/01/2020 - 31/01/2020") +
    row(2, "Ban B", "Báo cáo quý", "100%", "01/01/2020 - 31/03/2020")),
  "/p2": table(3, row(3, "Phòng A", "Theo dõi định kỳ", "0%", "01/01/2025 - 31/12/2090")),
  "/cards": `<section><h3>Công việc tôi xử lý chính (2)</h3><div>
    <div><b>Phòng A</b><p>Soạn công văn trả lời</p><div><span>20%</span> <span>01/01/2020 - 05/01/2020</span></div></div>
    <div><b>Phòng C</b><p>Rà soát hồ sơ lưu trữ</p><div><span>30%</span> <span>01/01/2020 - 06/01/2020</span></div></div>
    </div></section>`,
  "/frame": `<iframe src="/cards" width="800" height="400"></iframe>`,
  "/other": "<p>Trang khác</p>",
  "/security/login.aspx": "<form>Đăng nhập</form>",
};

test("tiện ích chạy trong Chromium", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vatm-"));
  const ext = path.join(dir, "ext");
  fs.cpSync(path.join(__dirname, "../extension"), ext, { recursive: true });
  // Chỉ trong bản kiểm thử: thay cho quyền activeTab, vốn cần người bấm vào biểu tượng.
  const mf = path.join(ext, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(mf));
  manifest.host_permissions = [HOST + "/*"];
  fs.writeFileSync(mf, JSON.stringify(manifest));

  const ctx = await chromium.launchPersistentContext(path.join(dir, "profile"), {
    channel: "chromium", headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  t.after(async () => { await ctx.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  await ctx.route(HOST + "/**", (r) => {
    const body = PAGES[new URL(r.request().url()).pathname];
    return r.fulfill({ status: body ? 200 : 404, contentType: "text/html; charset=utf-8", body: `<body>${body || ""}</body>` });
  });

  const admin = await ctx.newPage();
  await admin.goto("chrome://extensions");
  const id = await admin.evaluate(() => new Promise((ok) =>
    chrome.developerPrivate.getExtensionsInfo({}, (l) => ok(l.find((e) => /VATM/.test(e.name)).id))));
  const site = await ctx.newPage();
  const popup = await ctx.newPage();
  await popup.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = async () => (await query({})).filter((x) => x.url && x.url.includes("vatm.vn"));
  });
  await popup.goto(`chrome-extension://${id}/popup.html`);
  const readPage = async (p) => {
    await site.goto(HOST + p);
    await popup.evaluate(() => { document.getElementById("status").textContent = ""; });
    await popup.click("#read");
    await popup.waitForFunction(() => document.getElementById("status").textContent);
    return { status: await popup.textContent("#status"), report: await popup.inputValue("#report") };
  };

  let r = await readPage("/security/login.aspx");
  assert.match(r.status, /chưa đăng nhập/);
  r = await readPage("/other");
  assert.match(r.status, /Không thấy mục/);

  r = await readPage("/p1");
  assert.match(r.status, /2\/3/);
  r = await readPage("/p2");
  assert.match(r.status, /Đã đọc đủ 3 việc/);
  assert.match(r.report, /1\. Lập kế hoạch năm – Phòng A – tiến độ 50% – hạn 31\/01\/2020, quá hạn \d+ ngày\./);
  assert.match(r.report, /Theo dõi định kỳ – Phòng A – 0% .*Việc định kỳ\./);
  assert.doesNotMatch(r.report, /Việc phối hợp/);
  if (process.env.SHOT) await popup.screenshot({ path: process.env.SHOT });

  for (const p of ["/cards", "/frame"]) {
    await popup.click("#reset");
    await popup.waitForSelector("#result", { state: "hidden" });
    r = await readPage(p);
    assert.match(r.status, /Đã đọc đủ 2 việc/, p);
    assert.match(r.report, /Soạn công văn trả lời – Phòng A – 20%/, p);
  }
});
