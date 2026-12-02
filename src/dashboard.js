import { ACCOUNTS, configured, supabase, validSession } from "./auth.js";

const syncStatus = document.querySelector("#syncStatus");
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
function status(text, error = false) {
  syncStatus.textContent = text;
  syncStatus.classList.toggle("error", error);
}

if (!configured) {
  location.replace("./index.html");
} else {
  const session = await validSession();
  if (!session) location.replace("./index.html");
  else await initialize(session);
}

async function initialize(session) {
  const username = session.user.user_metadata.username || Object.keys(ACCOUNTS).find(key => ACCOUNTS[key].email === session.user.email);
  const account = ACCOUNTS[username];
  if (!account) {
    await supabase.auth.signOut();
    location.replace("./index.html");
    return;
  }
  sessionStorage.setItem("xf_username", username);
  window.xfViewer = { username, role: account.role, userId: session.user.id };
  document.querySelector("#userName").textContent = account.name;
  document.querySelector("#userRole").textContent = account.role;
  document.querySelector("#userAvatar").textContent = account.role;
  const isSales = account.role === "销售";
  document.querySelector("#importAllButton").hidden = isSales;
  const followupTable = document.querySelector("#followupTable");
  const followupHint = document.querySelector("#followupHint") || followupTable.parentElement.previousElementSibling;
  const followupTitle = document.querySelector("#followupTitle") || followupHint.previousElementSibling;
  [followupTitle, followupHint, followupTable]
    .forEach(element => { if (element) element.hidden = isSales; });
  window.xfAuth = { signOut: () => supabase.auth.signOut() };
  document.documentElement.classList.add("authenticated");
  status("正在同步团队数据…");

  try {
    await migrateLocalData(session.user.id);
    await loadData();
    subscribe();
    status("团队数据已同步");
  } catch (error) {
    console.error(error);
    status("同步失败，请刷新重试", true);
  }

  window.xfSync = {
    addEntry: entry => addEntry(entry, session.user.id),
    deleteEntry: id => deleteEntry(id),
    setEntryFollowup: (id, value, field) => setEntryFollowup(id, value, field, session.user.id),
    importEntries: records => importEntries(records, session.user.id, account.role)
  };
}

function fromRow(row) {
  return {
    id: row.id,
    date: row.entry_date,
    person: row.person,
    salespersonName: row.salesperson_name || row.person,
    cust: row.customer || "",
    content: row.content || "",
    category: row.product_category || "",
    code: row.product_code || "",
    productName: row.product_name || "",
    outQuantity: row.out_quantity ?? "",
    unitPrice: row.unit_price ?? "",
    out: row.out_amount ?? "",
    in: row.in_amount ?? "",
    status: row.status,
    receiptDate: row.receipt_date || "",
    receiptAccount: row.receipt_account || "",
    note: row.note || "",
    followupStatus: row.followup_status || "待跟进",
    followupNote: row.followup_note || "",
    sourceKey: row.source_key || "",
    createdBy: row.created_by || "",
    createdAt: row.created_at || ""
  };
}

function nullableNumber(value) {
  return value === "" || value === null || value === undefined ? null : Number(value);
}

function toRow(entry, userId, updating = false) {
  const row = {
    entry_date: entry.date,
    person: entry.person,
    salesperson_name: entry.salespersonName || entry.person,
    customer: entry.cust || null,
    content: entry.content || null,
    product_category: entry.category || null,
    product_code: entry.code || null,
    product_name: entry.productName || null,
    out_quantity: nullableNumber(entry.outQuantity),
    unit_price: nullableNumber(entry.unitPrice),
    out_amount: nullableNumber(entry.out),
    in_amount: nullableNumber(entry.in),
    status: entry.status,
    receipt_date: entry.receiptDate || null,
    receipt_account: entry.receiptAccount || null,
    note: entry.note || null,
    followup_status: entry.followupStatus || "待跟进",
    followup_note: entry.followupNote || null,
    source_key: entry.sourceKey || null,
    updated_at: new Date().toISOString()
  };
  if (!updating) row.created_by = userId;
  return row;
}

async function loadData() {
  const { data, error } = await supabase
    .from("performance_entries")
    .select("*")
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  window.xfSetEntries(data.map(fromRow));
}

function subscribe() {
  supabase.channel("xiangfeng-team-sync")
    .on("postgres_changes", { event: "*", schema: "public", table: "performance_entries" }, payload => {
      const current = window.xfGetEntries();
      if (payload.eventType === "INSERT") {
        if (!current.some(item => item.id === payload.new.id)) window.xfSetEntries([fromRow(payload.new), ...current]);
      } else if (payload.eventType === "DELETE") {
        window.xfSetEntries(current.filter(item => item.id !== payload.old.id));
      } else {
        window.xfSetEntries(current.map(item => item.id === payload.new.id ? fromRow(payload.new) : item));
      }
    })
    .subscribe(state => {
      if (state === "SUBSCRIBED") status("团队数据已同步 · 实时连接");
      if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") status("实时连接中断，数据仍会保存", true);
    });
}

function readLocalJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
  catch { return fallback; }
}

async function migrateLocalData(userId) {
  if (localStorage.getItem("xf_cloud_migrated") === "1") return;
  const localEntries = readLocalJSON("xf_entries", []);
  if (localEntries.length) {
    const { error } = await supabase.from("performance_entries").insert(localEntries.map(entry => toRow(entry, userId)));
    if (error) throw error;
  }
  localStorage.setItem("xf_cloud_migrated", "1");
  localStorage.removeItem("xf_entries");
  localStorage.removeItem("xf_ustatus");
}

async function addEntry(entry, userId) {
  status("正在保存…");
  const { data, error } = await supabase.from("performance_entries").insert(toRow(entry, userId)).select().single();
  if (error) {
    status("保存失败，请重试", true);
    alert(`保存失败：${error.message}`);
    return false;
  }
  const current = window.xfGetEntries();
  if (!current.some(item => item.id === data.id)) window.xfSetEntries([fromRow(data), ...current]);
  status("已保存并同步");
  return true;
}

async function deleteEntry(id) {
  const entry = window.xfGetEntries().find(item => item.id === id);
  if (!entry?.id) return;
  const { error } = await supabase.from("performance_entries").delete().eq("id", entry.id);
  if (error) {
    alert(`删除失败：${error.message}`);
    return;
  }
  window.xfSetEntries(window.xfGetEntries().filter(item => item.id !== entry.id));
  status("记录已删除并同步");
}

async function setEntryFollowup(id, value, field, userId) {
  const entry = window.xfGetEntries().find(item => item.id === id);
  if (!entry || !["status", "note"].includes(field)) return;
  const next = { ...entry, [field === "status" ? "followupStatus" : "followupNote"]: value };
  if (field === "status" && value === "已收款") {
    next.status = "已到账";
    next.in = Number(next.out || 0);
    if (!next.receiptDate) next.receiptDate = today();
  }
  status("正在保存跟进状态…");
  const { data, error } = await supabase.from("performance_entries").update(toRow(next, userId, true)).eq("id", id).select().single();
  if (error) {
    status("跟进状态保存失败", true);
    alert(`保存失败：${error.message}`);
    return false;
  }
  window.xfSetEntries(window.xfGetEntries().map(item => item.id === id ? fromRow(data) : item));
  status(value === "已收款" ? "已收款，业绩金额与状态已同步" : "跟进状态已同步");
  return true;
}

function businessKey(entry) {
  return [entry.date, entry.person, entry.cust, entry.content, entry.code].map(value => String(value || "").trim()).join("|");
}

async function importEntries(records, userId, role) {
  if (!["财务", "管理"].includes(role)) throw new Error("仅财务和管理账号可以导入全表 CSV");
  const result = { inserted: 0, updated: 0, errors: [] };
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    const current = window.xfGetEntries();
    const key = businessKey(record);
    const existing = current.find(item => record.id && item.id === record.id)
      || current.find(item => record.sourceKey && item.sourceKey === record.sourceKey)
      || current.find(item => businessKey(item) === key);
    const merged = { ...(existing || {}), ...record };
    delete merged.id;
    if (existing && existing.status !== merged.status && merged.status === "已到账" && !record.followupStatus) merged.followupStatus = "已收款";
    try {
      if (existing) {
        const { data, error } = await supabase.from("performance_entries").update(toRow(merged, userId, true)).eq("id", existing.id).select().single();
        if (error) throw error;
        window.xfSetEntries(window.xfGetEntries().map(item => item.id === existing.id ? fromRow(data) : item));
        result.updated++;
      } else {
        const { data, error } = await supabase.from("performance_entries").insert(toRow(merged, userId)).select().single();
        if (error) throw error;
        window.xfSetEntries([fromRow(data), ...window.xfGetEntries()]);
        result.inserted++;
      }
      if ((index + 1) % 5 === 0) status(`正在导入 ${index + 1}/${records.length}…`);
    } catch (error) {
      result.errors.push(`第 ${index + 1} 条：${error.message}`);
    }
  }
  await loadData();
  status(`导入完成：新增 ${result.inserted}，更新 ${result.updated}，失败 ${result.errors.length}`, result.errors.length > 0);
  return result;
}
