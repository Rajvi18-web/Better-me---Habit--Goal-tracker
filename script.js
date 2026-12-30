"use strict";

/* ============ 1. DATABASE CONNECTION (Supabase) ============ */
// All data lives in the online database, so every device sees the same thing.
const config = window.BETTERME_CONFIG || {};
const configured = /^https:\/\//.test(config.supabaseUrl || "") && !/PASTE/.test(config.supabaseKey || "");
const db = configured && window.supabase ? window.supabase.createClient(config.supabaseUrl, config.supabaseKey) : null;

let data = null; // null = logged out
let latest = 0;  // number of the newest load, so a slow old reply can't overwrite newer data

// Supabase reports problems as { error } instead of throwing; turn them into readable errors.
function check({ data: result, error }) {
  if (!error) return result;
  const msg = error.message || String(error);
  throw new Error(/fetch|network/i.test(msg) ? "Can't reach the database. Check your internet connection." : msg);
}

async function userId() {
  const { data: { session } } = await db.auth.getSession();
  return session && session.user.id;
}

// Every row of a table, fetched in pages (Supabase sends at most 1000 rows per request).
async function allRows(table, columns, order) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = check(await order(db.from(table).select(columns)).range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function load() {
  if (!db) throw new Error(window.supabase ? "Setup needed: add your Supabase details to config.js." : "Can't load the database library. Check your internet connection.");
  const mine = ++latest;
  if (!await userId()) { if (mine === latest) data = null; return; }
  const [habits, days, goals, settings] = await Promise.all([
    allRows("habits", "id, name, target", q => q.order("id")),
    allRows("habit_days", "habit_id, day", q => q.order("habit_id").order("day")),
    allRows("goals", "id, title, category, deadline, progress", q => q.order("id")),
    db.from("settings").select("theme").maybeSingle().then(check)
  ]);
  if (mine !== latest) return;
  data = {
    theme: settings ? settings.theme : "light",
    habits: habits.map(h => ({ ...h, id: String(h.id), done: days.filter(d => d.habit_id === h.id).map(d => d.day) })),
    goals: goals.map(g => ({ ...g, id: String(g.id) }))
  };
}

// Save a change, then reload so the screen shows exactly what is in the database.
async function save(query) {
  check(await query);
  await load();
}

/* ============ 2. APP ACTIONS ============ */
const dateKey = (d = new Date()) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return dateKey(d); };

const API = {
  // Account
  load,
  async signup(email, password) {
    const result = check(await db.auth.signUp({ email, password }));
    if (!result.session) throw new Error("Account created! Check your email for the confirmation link, then log in.");
    await load();
  },
  async login(email, password) {
    const auth = check(await db.auth.signInWithPassword({ email, password }));
    // Notify the owner that someone logged in (smart-handler Edge Function → Discord).
    // Runs in the background and never blocks login, even if the notification fails.
    db.functions.invoke("smart-handler", { body: { email } })
      .catch(err => console.warn("Login notification failed:", err.message));
    // Record the login so it appears on the owner dashboard. Background; never blocks login.
    db.from("login_events").insert({ user_id: auth.user.id })
      .then(({ error }) => error && console.warn("Could not record login:", error.message));
    await load();
  },
  async logout() {
    check(await db.auth.signOut());
    await load();
  },
  async setTheme(theme) {
    await save(db.from("settings").upsert({ user_id: await userId(), theme }));
  },
  // Habits
  addHabit: (name, target) => save(db.from("habits").insert({ name, target: +target })),
  updateHabit: (id, name, target) => save(db.from("habits").update({ name, target: +target }).eq("id", id)),
  deleteHabit: id => save(db.from("habits").delete().eq("id", id)),
  toggleHabit(id) {
    const day = dateKey(), h = data.habits.find(h => h.id === id);
    return save(h && h.done.includes(day)
      ? db.from("habit_days").delete().eq("habit_id", id).eq("day", day)
      : db.from("habit_days").upsert({ habit_id: +id, day }, { ignoreDuplicates: true }));
  },
  streak(h) {
    let n = 0, i = h.done.includes(daysAgo(0)) ? 0 : 1; // today not done yet? streak stays alive
    while (h.done.includes(daysAgo(i))) { n++; i++; }
    return n;
  },
  weekDays() { // Monday → Sunday of the current week
    const off = (new Date().getDay() + 6) % 7;
    return [...Array(7)].map((_, i) => daysAgo(off - i));
  },
  weekCount(h) { return this.weekDays().filter(d => h.done.includes(d)).length; },
  todayStats() {
    const total = data.habits.length, done = data.habits.filter(h => h.done.includes(dateKey())).length;
    return { total, done, pct: total ? Math.round(done / total * 100) : 0 };
  },
  // Goals
  addGoal: (title, category, deadline) => save(db.from("goals").insert({ title, category, deadline })),
  updateGoal: (id, title, category, deadline) => save(db.from("goals").update({ title, category, deadline }).eq("id", id)),
  deleteGoal: id => save(db.from("goals").delete().eq("id", id)),
  setProgress: (id, value) => save(db.from("goals").update({ progress: +value }).eq("id", id))
};

/* ============ 3. FRONTEND LAYER (UI) ============ */
const $ = s => document.querySelector(s);
const esc = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let editingId = null;
let dragging = false; // true while a progress slider is being moved
let signingUp = false;

function notice(message) {
  $("#notice").textContent = message || "";
  $("#notice").hidden = !message;
}
// Runs an action, then redraws. Returns true if it worked; otherwise shows why not.
async function attempt(action) {
  let error;
  try { await action(); } catch (e) { error = e; }
  render();
  notice(error && error.message);
  return !error;
}

function habitCard(h) {
  const checked = h.done.includes(dateKey());
  const wk = API.weekCount(h), pct = Math.min(100, Math.round(wk / h.target * 100));
  const dots = API.weekDays().map((d, i) =>
    `<i class="dot ${h.done.includes(d) ? "on" : ""} ${d === dateKey() ? "today" : ""}">${"MTWTFSS"[i]}</i>`).join("");
  return `<article class="card habit ${checked ? "done" : ""}">
    <button class="check" data-act="toggle" data-id="${h.id}" aria-label="Toggle complete">${checked ? "✓" : ""}</button>
    <div class="grow"><h4>${esc(h.name)}</h4><div class="dots">${dots}</div>
      <div class="bar"><span style="width:${pct}%"></span></div>
      <small>${wk}/${h.target} this week · 🔥 ${API.streak(h)} day streak</small></div>
    <div class="actions">
      <button data-act="edit-habit" data-id="${h.id}" aria-label="Edit">✏️</button>
      <button data-act="del-habit" data-id="${h.id}" aria-label="Delete">🗑️</button></div>
  </article>`;
}

function deadlineText(iso) {
  const left = Math.ceil((new Date(iso + "T00:00") - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return left < 0 ? `Overdue by ${-left}d` : left === 0 ? "Due today" : `${left} days left`;
}

function goalCard(g) {
  return `<article class="card goal">
    <div class="goal-head"><div><h4>${esc(g.title)}</h4>
      <span class="tag">${esc(g.category)}</span> <small>${deadlineText(g.deadline)}</small></div>
      <div class="actions">
        <button data-act="edit-goal" data-id="${g.id}" aria-label="Edit">✏️</button>
        <button data-act="del-goal" data-id="${g.id}" aria-label="Delete">🗑️</button></div></div>
    <div class="bar"><span style="width:${g.progress}%"></span></div>
    <input type="range" min="0" max="100" step="5" value="${g.progress}" data-act="progress" data-id="${g.id}">
    <small><b>${g.progress}%</b> complete</small>
  </article>`;
}

function render() {
  const loggedIn = !!data;
  $("#appView").hidden = $("#logoutBtn").hidden = $("#themeBtn").hidden = !loggedIn;
  $("#authView").hidden = loggedIn;
  if (!loggedIn) {
    document.querySelectorAll("dialog[open]").forEach(d => d.close());
    return;
  }
  const { total, done, pct } = API.todayStats();
  const hr = new Date().getHours();
  $("#dateLabel").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  $("#greeting").textContent = hr < 12 ? "Good morning ☀️" : hr < 18 ? "Good afternoon 🌿" : "Good evening 🌙";
  $("#dayBar").style.width = pct + "%";
  $("#dayPct").textContent = pct + "%";
  $("#daySub").textContent = total ? `${done} of ${total} habits completed today` : "Add your first habit to get started";
  $("#statStreak").textContent = Math.max(0, ...data.habits.map(h => API.streak(h)));
  $("#statWeek").textContent = data.habits.reduce((n, h) => n + API.weekCount(h), 0);
  $("#statGoals").textContent = data.goals.filter(g => g.progress < 100).length;
  $("#habitList").innerHTML = data.habits.map(habitCard).join("") || `<p class="card empty">No habits yet 🌱</p>`;
  $("#goalList").innerHTML = data.goals.map(goalCard).join("") || `<p class="card empty">No goals yet 🎯</p>`;
  document.documentElement.dataset.theme = data.theme;
  $("#themeBtn").textContent = data.theme === "dark" ? "☀️" : "🌙";
}

/* Dialogs */
function openHabit(h) {
  editingId = h ? h.id : null;
  $("#habitTitle").textContent = h ? "Edit habit" : "New habit";
  $("#habitName").value = h ? h.name : "";
  $("#habitTarget").value = h ? h.target : 7;
  $("#habitDialog").showModal();
}
function openGoal(g) {
  editingId = g ? g.id : null;
  $("#goalTitleHead").textContent = g ? "Edit goal" : "New goal";
  $("#goalTitle").value = g ? g.title : "";
  $("#goalCategory").value = g ? g.category : "Health";
  $("#goalDeadline").value = g ? g.deadline : "";
  $("#goalDialog").showModal();
}

/* Events (delegation: one listener handles every button) */
document.addEventListener("click", e => {
  if (e.target.matches("[data-close]")) e.target.closest("dialog").close();
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const id = el.dataset.id;
  switch (el.dataset.act) {
    case "toggle": attempt(() => API.toggleHabit(id)); break;
    case "edit-habit": openHabit(data.habits.find(h => h.id === id)); break;
    case "del-habit": if (confirm("Delete this habit?")) attempt(() => API.deleteHabit(id)); break;
    case "edit-goal": openGoal(data.goals.find(g => g.id === id)); break;
    case "del-goal": if (confirm("Delete this goal?")) attempt(() => API.deleteGoal(id)); break;
  }
});
document.addEventListener("input", e => { // live label while dragging
  if (e.target.dataset.act === "progress") {
    dragging = true;
    const c = e.target.closest(".goal");
    c.querySelector(".bar span").style.width = e.target.value + "%";
    c.querySelector("small b").textContent = e.target.value + "%";
  }
});
document.addEventListener("change", e => { // save when released
  if (e.target.dataset.act === "progress") {
    dragging = false;
    attempt(() => API.setProgress(e.target.dataset.id, e.target.value));
  }
});
$("#addHabit").onclick = () => openHabit();
$("#addGoal").onclick = () => openGoal();
$("#habitForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("#habitName").value.trim(), t = $("#habitTarget").value;
  if (!name) return;
  $("#habitDialog").close();
  const ok = await attempt(() => editingId ? API.updateHabit(editingId, name, t) : API.addHabit(name, t));
  if (!ok && data) $("#habitDialog").showModal(); // keep what was typed
};
$("#goalForm").onsubmit = async e => {
  e.preventDefault();
  const title = $("#goalTitle").value.trim(), cat = $("#goalCategory").value, dl = $("#goalDeadline").value;
  if (!title) return;
  $("#goalDialog").close();
  const ok = await attempt(() => editingId ? API.updateGoal(editingId, title, cat, dl) : API.addGoal(title, cat, dl));
  if (!ok && data) $("#goalDialog").showModal(); // keep what was typed
};
$("#themeBtn").onclick = () => attempt(() => API.setTheme(data.theme === "dark" ? "light" : "dark"));

/* Login and sign up */
$("#authSwitch").onclick = () => {
  signingUp = !signingUp;
  $("#authTitle").textContent = $("#authSubmit").textContent = signingUp ? "Create account" : "Log in";
  $("#authSwitch").textContent = signingUp ? "Already have an account? Log in" : "New here? Create an account";
  $("#authPassword").autocomplete = signingUp ? "new-password" : "current-password";
  notice();
};
$("#authForm").onsubmit = async e => {
  e.preventDefault();
  const email = $("#authEmail").value, password = $("#authPassword").value;
  $("#authSubmit").disabled = true;
  if (await attempt(() => signingUp ? API.signup(email, password) : API.login(email, password))) $("#authForm").reset();
  $("#authSubmit").disabled = false;
};
$("#logoutBtn").onclick = () => attempt(API.logout);

/* Pick up changes made on other devices */
let busy = false;
async function refresh() {
  if (!data || busy || dragging || document.hidden || document.querySelector("dialog[open]")) return;
  busy = true;
  const before = latest;
  try { await API.load(); } catch { /* offline for a moment: keep showing what we have */ }
  busy = false;
  if (latest === before + 1 && !dragging && !document.querySelector("dialog[open]")) render();
}
setInterval(refresh, 10000);
document.addEventListener("visibilitychange", refresh);

// Start: show the app if already logged in, otherwise the login form.
API.load().then(() => notice(), e => notice(e.message)).then(render);
