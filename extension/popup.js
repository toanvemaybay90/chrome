const HOST = "vanphongdientu.vatm.vn";
const TASK_URL = `https://${HOST}/modules/tsk/task.aspx?tsk_action=8`;
const KEEP_MS = 30 * 60 * 1000; // Quá 30 phút thì lần đọc sau bắt đầu danh sách mới.
const $ = (id) => document.getElementById(id);
let rawText = "";

function say(message, warn = false) {
  $("status").textContent = message;
  $("status").className = warn ? "warn" : "";
}

function show(state) {
  $("result").hidden = false;
  $("report").value = buildReport(state.tasks, state.total, new Date(state.at));
  const missing = state.total - state.tasks.length;
  if (missing > 0) {
    say(`Đã đọc ${state.tasks.length}/${state.total} việc. Nếu danh sách có nhiều trang, chị bấm sang trang sau rồi bấm "Đọc trang này" lần nữa.`, true);
  } else if (missing < 0) {
    say(`Đọc được ${state.tasks.length} việc, nhiều hơn số ${state.total} ghi trên trang. Chị bấm "Làm lại từ đầu" rồi đọc lại.`, true);
  } else {
    say(`Đã đọc đủ ${state.total} việc.`);
  }
}

async function load() {
  const { state } = await chrome.storage.session.get("state");
  return state && Date.now() - state.at < KEEP_MS ? state : null;
}

async function read() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let url = null;
  try { url = new URL(tab.url); } catch { /* trang không cho đọc địa chỉ */ }
  if (!url || url.protocol !== "https:" || url.hostname !== HOST) {
    return say("Đây không phải trang Văn phòng điện tử VATM. Chị bấm \"Mở trang Công việc\" trước.", true);
  }
  if (/\/security\/login\.aspx/i.test(url.pathname)) {
    return say("Chị chưa đăng nhập hoặc phiên đã hết. Chị đăng nhập xong rồi bấm lại.", true);
  }
  const frames = (await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true }, func: extractPage,
  })).map((r) => r.result).filter(Boolean);
  rawText = frames.map((f) => f.raw).filter(Boolean).join("\n\n");
  $("raw").hidden = !rawText;

  const page = frames.find((f) => f.found && f.rows.length) || frames.find((f) => f.found);
  if (!page) {
    return say("Không thấy mục \"Công việc tôi xử lý chính\" trên trang này. Chị bấm \"Mở trang Công việc\" rồi thử lại.", true);
  }
  if (!page.rows.length && page.total > 0) {
    return say(`Trang ghi có ${page.total} việc nhưng tiện ích không đọc được dòng nào. Có thể cấu trúc trang khác dự kiến.`, true);
  }
  const now = new Date();
  const tasks = page.rows.map((r) => parseRow(r, todayOf(now)));
  const old = await load();
  const state = { tasks: mergeTasks(old ? old.tasks : [], tasks), total: page.total, at: now.getTime() };
  await chrome.storage.session.set({ state });
  show(state);
}

async function copy(text, done) {
  await navigator.clipboard.writeText(text);
  say(done);
}

const guard = (fn) => () => fn().catch((e) => say("Có lỗi: " + e.message, true));
$("open").onclick = guard(() => chrome.tabs.create({ url: TASK_URL }));
$("read").onclick = guard(read);
$("copy").onclick = guard(() => copy($("report").value, "Đã chép báo cáo. Chị dán vào Zalo hoặc Word."));
$("raw").onclick = guard(() => copy(rawText, "Đã chép chữ gốc của trang. Chị kiểm tra, xóa phần riêng tư trước khi gửi cho ai."));
$("reset").onclick = guard(async () => {
  await chrome.storage.session.remove("state");
  $("result").hidden = true;
  say("Đã xóa danh sách. Chị về trang đầu rồi bấm \"Đọc trang này\".");
});
load().then((state) => state && show(state));
