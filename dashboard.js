"use strict";

/* BetterMe owner dashboard.
   Shows every user's logins, habits and goals in one place.
   Safe by design: it uses the same public key as the app, and the database only
   reveals everyone's data to an account listed in the "admins" table. Anyone else
   who opens this page sees the "Owner only" message and no data. */

const config = window.BETTERME_CONFIG || {};
const ready = /^https:\/\//.test(config.supabaseUrl || "") && !/PASTE/.test(config.supabaseKey || "");
const db = ready && window.supabase ? window.supabase.createClient(config.supabaseUrl, config.supabaseKey) : null;

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function notice(message) {
  $("#notice").textContent = message || "";
  $("#notice").hidden = !message;
}
const fmtDate = iso => iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
const fmtDateTime = iso => iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

function show(view) {
  for (const id of ["authView", "denyView", "dashView"]) $("#" + id).hidden = id !== view;
  $("#refreshBtn").hidden = $("#logoutBtn").hidden = view !== "dashView";
}

// Read every row of a table, 1000 at a time (Supabase's per-request limit).
async function allRows(table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function loadDashboard() {
  if (!db) return notice(window.supabase ? "Setup needed: add your Supabase details to config.js." : "Can't load the database library. Check your internet connection.");
  notice();
  const { data: { session } } = await db.auth.getSession();
  if (!session) return show("authView");

  // Ask the database whether this account is an owner. Only owners get everyone's data.
  const { data: isAdmin, error } = await db.rpc("is_admin");
  if (error) return notice(error.message);
  if (!isAdmin) return show("denyView");

  show("dashView");
  let profiles, logins, habits, goals, days;
  try {
    [profiles, logins, habits, goals, days] = await Promise.all([
      allRows("profiles", "user_id, email, created_at"),
      allRows("login_events", "user_id, created_at"),
      allRows("habits", "id, user_id, name, target"),
      allRows("goals", "user_id, title, category, deadline, progress"),
      allRows("habit_days", "habit_id")
    ]);
  } catch (e) { return notice(e.message); }

  // Count ticked days per habit.
  const dayCount = {};
  for (const d of days) dayCount[d.habit_id] = (dayCount[d.habit_id] || 0) + 1;

  // Group everything by user.
  const users = new Map();
  const user = id => {
    if (!users.has(id)) users.set(id, { id, email: null, created_at: null, logins: [], habits: [], goals: [] });
    return users.get(id);
  };
  for (const p of profiles) Object.assign(user(p.user_id), { email: p.email, created_at: p.created_at });
  for (const l of logins) user(l.user_id).logins.push(l.created_at);
  for (const h of habits) user(h.user_id).habits.push(h);
  for (const g of goals) user(g.user_id).goals.push(g);

  $("#statUsers").textContent = users.size;
  $("#statLogins").textContent = logins.length;
  $("#statHabits").textContent = habits.length;
  $("#statGoals").textContent = goals.length;
  $("#updated").textContent = "updated " + new Date().toLocaleTimeString();

  // Newest signups first.
  const list = [...users.values()].sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  $("#userList").innerHTML = list.map(u => {
    const lastLogin = u.logins.length ? u.logins.slice().sort().at(-1) : null;
    const habitRows = u.habits.length ? u.habits.map(h =>
      `<div class="row">${esc(h.name)}<div class="sub">target ${h.target}/week · ${dayCount[h.id] || 0} days ticked</div></div>`).join("")
      : `<div class="none">No habits yet</div>`;
    const goalRows = u.goals.length ? u.goals.map(g =>
      `<div class="row">${esc(g.title)}<div class="sub">${esc(g.category)} · due ${esc(fmtDate(g.deadline))} · ${g.progress}% done</div></div>`).join("")
      : `<div class="none">No goals yet</div>`;
    return `<article class="card user-card">
      <div class="user-top">
        <h3>${esc(u.email || "(unknown email)")}</h3>
        <div class="meta">
          <span>Signed up <b>${esc(fmtDate(u.created_at))}</b></span>
          <span>Logins <b>${u.logins.length}</b></span>
          <span>Last login <b>${esc(fmtDateTime(lastLogin))}</b></span>
        </div>
      </div>
      <div class="cols">
        <div><h4>Habits (${u.habits.length})</h4>${habitRows}</div>
        <div><h4>Goals (${u.goals.length})</h4>${goalRows}</div>
      </div>
    </article>`;
  }).join("") || `<p class="card empty">No users yet</p>`;
}

/* Events */
$("#authForm").onsubmit = async e => {
  e.preventDefault();
  $("#authSubmit").disabled = true;
  const { error } = await db.auth.signInWithPassword({ email: $("#authEmail").value, password: $("#authPassword").value });
  $("#authSubmit").disabled = false;
  if (error) return notice(error.message);
  $("#authForm").reset();
  loadDashboard();
};
const logout = async () => { await db.auth.signOut(); show("authView"); };
$("#logoutBtn").onclick = logout;
$("#denyLogout").onclick = logout;
$("#refreshBtn").onclick = () => loadDashboard().catch(e => notice(e.message));

loadDashboard().catch(e => notice(e.message));
