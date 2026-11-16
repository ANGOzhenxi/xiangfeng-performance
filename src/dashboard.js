import { ACCOUNTS, configured, supabase, validSession } from "./auth.js";

const syncStatus = document.querySelector("#syncStatus");
function status(text, error = false) {
  syncStatus.textContent = text;
  syncStatus.classList.toggle("error", error);
}

if (!configured) {
  location.replace("./index.html");
} else {
  const session = await validSession();
  if (!session) {
    location.replace("./index.html");
  } else {
    await initialize(session);
  }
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
  document.querySelector("#userName").textContent = account.name;
  document.querySelector("#userRole").textContent = account.role;
  document.querySelector("#userAvatar").textContent = account.role;
  window.xfAuth = { signOut: () => supabase.auth.signOut() };
  document.documentElement.classList.add("authenticated");
  status("正在同步团队数据…");

  try {
    await migrateLocalData(session.user.id);
    await loadData();
    subscribe(session.user.id);
    status("团队数据已同步");
  } catch (error) {
    console.error(error);
    status("同步失败，请刷新重试", true);
  }

  window.xfSync = {
    addEntry: entry => addEntry(entry, session.user.id),
    deleteEntry: index => deleteEntry(index),
    setFollowup: (index, value, field) => setFollowup(index, value, field, session.user.id)
  };
}

function fromRow(row) {
  return {
    id: row.id,
    date: row.entry_date,
    person: row.person,
    cust: row.customer || "",
    content: row.content || "",
    out: row.out_amount ?? "",
    in: row.in_amount ?? "",
    status: row.status,
    note: row.note || ""
  };
}

function toRow(entry, userId) {
  return {
    entry_date: entry.date,
    person: entry.person,
    customer: entry.cust || null,
    content: entry.content || null,
    out_amount: entry.out === "" ? null : Number(entry.out),
    in_amount: entry.in === "" ? null : Number(entry.in),
    status: entry.status,
    note: entry.note || null,
    created_by: userId
  };
}

async function loadData() {
  const [entryResult, followupResult] = await Promise.all([
    supabase.from("performance_entries").select("*").order("created_at", { ascending: false }),
    supabase.from("uncollected_followups").select("*")
  ]);
  if (entryResult.error) throw entryResult.error;
  if (followupResult.error) throw followupResult.error;
  window.xfSetEntries(entryResult.data.map(fromRow));
  const followups = {};
  followupResult.data.forEach(row => { followups[row.item_index] = { status: row.status, note: row.note || "" }; });
  window.xfSetUstatus(followups);
}

function subscribe(userId) {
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
    .on("postgres_changes", { event: "*", schema: "public", table: "uncollected_followups" }, payload => {
      if (!payload.new) return;
      const current = window.xfGetUstatus();
      current[payload.new.item_index] = { status: payload.new.status, note: payload.new.note || "" };
      window.xfSetUstatus(current);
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
  const localFollowups = readLocalJSON("xf_ustatus", {});
  if (localEntries.length) {
    const { error } = await supabase.from("performance_entries").insert(localEntries.map(entry => toRow(entry, userId)));
    if (error) throw error;
  }
  const followupRows = Object.entries(localFollowups).map(([index, value]) => ({
    item_index: Number(index), status: value.status || "待跟进", note: value.note || null,
    updated_by: userId, updated_at: new Date().toISOString()
  }));
  if (followupRows.length) {
    const { error } = await supabase.from("uncollected_followups").upsert(followupRows);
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

async function deleteEntry(index) {
  const entry = window.xfGetEntries()[index];
  if (!entry?.id) return;
  const { error } = await supabase.from("performance_entries").delete().eq("id", entry.id);
  if (error) {
    alert(`删除失败：${error.message}`);
    return;
  }
  window.xfSetEntries(window.xfGetEntries().filter(item => item.id !== entry.id));
  status("记录已删除并同步");
}

async function setFollowup(index, value, field, userId) {
  const current = window.xfGetUstatus()[index] || { status: "待跟进", note: "" };
  const next = { ...current, [field]: value };
  const { error } = await supabase.from("uncollected_followups").upsert({
    item_index: index, status: next.status, note: next.note || null,
    updated_by: userId, updated_at: new Date().toISOString()
  });
  if (error) {
    status("跟进状态保存失败", true);
    alert(`保存失败：${error.message}`);
    return;
  }
  const all = window.xfGetUstatus();
  all[index] = next;
  window.xfSetUstatus(all);
  status("跟进状态已同步");
}
