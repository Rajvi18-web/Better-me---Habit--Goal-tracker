'use strict';

/* ========== 1. Data (state) & storage ========== */
const KEY = 'betterme:v1';
let state = load();          // { habits: [], goals: [], theme: null }
let editingHabit = null;     // id of the habit being edited (or null)
let editingGoal = null;      // id of the goal being edited (or null)

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.habits) && Array.isArray(saved.goals)) return saved;
  } catch (err) { /* corrupted or blocked storage: start fresh */ }
  return { habits: [], goals: [], theme: null };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (err) { /* storage full or blocked */ }
}

/* ========== 2. Helpers ========== */
const $ = sel => document.querySelector(sel);
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // "2026-12-02"
const todayKey = () => dayKey(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The 7 days of the current week, Monday first
function weekDays() {
  const now = new Date();
  const offset = (now.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset + i);
    return { key: dayKey(d), label: 'MTWTFSS'[i], future: dayKey(d) > todayKey() };
  });
}

// Consecutive completed days up to today (a missed today doesn't break the streak until tomorrow)
function streak(habit) {
  const d = new Date();
  if (!habit.log[dayKey(d)]) d.setDate(d.getDate() - 1);
  let count = 0;
  while (habit.log[dayKey(d)]) { count++; d.setDate(d.getDate() - 1); }
  return count;
}

/* ========== 3. Rendering ========== */
function renderDashboard() {
  const total = state.habits.length;
  const done = state.habits.filter(h => h.log[todayKey()]).length;
  const pct = total ? Math.round(done / total * 100) : 0;
  const hour = new Date().getHours();

  $('#dateText').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#greeting').textContent = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  $('#dayPct').textContent = pct + '%';
  $('#dayBar').style.width = pct + '%';
  $('#dayText').textContent = total ? `${done} of ${total} habits done today` : 'Add a habit to get started';

  // Weekly completion: ticks so far this week / ticks possible so far
  const days = weekDays().filter(d => !d.future);
  const possible = total * days.length;
  const ticks = state.habits.reduce((n, h) => n + days.filter(d => h.log[d.key]).length, 0);
  $('#statWeek').textContent = (possible ? Math.round(ticks / possible * 100) : 0) + '%';
  $('#statStreak').textContent = Math.max(0, ...state.habits.map(streak));
  $('#statGoals').textContent = `${state.goals.filter(g => g.progress >= 100).length}/${state.goals.length}`;
}

function renderHabits() {
  const week = weekDays(), today = todayKey();
  $('#habitList').innerHTML = state.habits.length ? state.habits.map(h => `
    <li>
      <div class="row">
        <button class="check ${h.log[today] ? 'on' : ''}" data-act="toggle" data-id="${h.id}" data-day="${today}"
          aria-label="Mark ${esc(h.name)} as done today">✓</button>
        <div class="grow"><strong>${esc(h.name)}</strong><span class="muted">🔥 ${streak(h)} day streak</span></div>
        <button class="link" data-act="edit-habit" data-id="${h.id}">Edit</button>
        <button class="link danger" data-act="del-habit" data-id="${h.id}">Delete</button>
      </div>
      <div class="week">${week.map(d => `
        <button class="dot ${h.log[d.key] ? 'on' : ''} ${d.key === today ? 'today' : ''}" data-act="toggle"
          data-id="${h.id}" data-day="${d.key}" ${d.future ? 'disabled' : ''}>${d.label}</button>`).join('')}
      </div>
    </li>`).join('') : '<p class="empty">No habits yet. Add your first one above.</p>';
}

function dueText(g) {
  const due = new Date(g.deadline + 'T00:00:00');
  const days = Math.round((due - new Date(todayKey() + 'T00:00:00')) / 864e5);
  const date = due.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  if (g.progress >= 100) return `Completed, due ${date}`;
  if (days < 0) return `<span class="late">Overdue by ${-days} day${days === -1 ? '' : 's'}</span>`;
  return days === 0 ? 'Due today' : `${days} day${days === 1 ? '' : 's'} left, due ${date}`;
}

function renderGoals() {
  const sorted = [...state.goals].sort((a, b) => a.deadline.localeCompare(b.deadline));
  $('#goalList').innerHTML = sorted.length ? sorted.map(g => `
    <li class="goal" data-id="${g.id}">
      <div class="goal-head">
        <div class="grow"><strong>${esc(g.title)}</strong><span><span class="chip">${esc(g.category)}</span></span></div>
        <div><button class="link" data-act="edit-goal" data-id="${g.id}">Edit</button>
        <button class="link danger" data-act="del-goal" data-id="${g.id}">Delete</button></div>
      </div>
      <div class="bar"><span style="width:${g.progress}%"></span></div>
      <div class="goal-foot"><span class="due">${dueText(g)}</span><b class="gpct">${g.progress}%</b></div>
      <input type="range" min="0" max="100" step="5" value="${g.progress}" data-act="progress" aria-label="Progress for ${esc(g.title)}">
    </li>`).join('') : '<p class="empty">No goals yet. Set one with a deadline above.</p>';

  // Suggest categories the user has already created
  const cats = [...new Set(state.goals.map(g => g.category))];
  $('#cats').innerHTML = cats.map(c => `<option value="${esc(c)}">`).join('');
}

function render() { renderDashboard(); renderHabits(); renderGoals(); }

/* ========== 4. Forms (add + edit) ========== */
function resetHabitForm() {
  editingHabit = null;
  $('#habitForm').reset();
  $('#habitBtn').textContent = 'Add habit';
  $('#habitCancel').hidden = true;
}
function resetGoalForm() {
  editingGoal = null;
  $('#goalForm').reset();
  $('#goalBtn').textContent = 'Add goal';
  $('#goalCancel').hidden = true;
}

$('#habitForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#habitName').value.trim();
  if (!name) return;
  if (editingHabit) state.habits.find(h => h.id === editingHabit).name = name;
  else state.habits.push({ id: uid(), name, log: {} });
  resetHabitForm(); save(); render();
});

$('#goalForm').addEventListener('submit', e => {
  e.preventDefault();
  const data = { title: $('#goalTitle').value.trim(), category: $('#goalCat').value.trim(), deadline: $('#goalDate').value };
  if (!data.title || !data.category || !data.deadline) return;
  if (editingGoal) Object.assign(state.goals.find(g => g.id === editingGoal), data);
  else state.goals.push({ id: uid(), progress: 0, ...data });
  resetGoalForm(); save(); render();
});

$('#habitCancel').addEventListener('click', resetHabitForm);
$('#goalCancel').addEventListener('click', resetGoalForm);

/* ========== 5. Clicks (one listener handles every button) ========== */
document.addEventListener('click', e => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { act, id, day } = btn.dataset;

  if (act === 'toggle') {
    const h = state.habits.find(x => x.id === id);
    if (h.log[day]) delete h.log[day]; else h.log[day] = true;
  } else if (act === 'edit-habit') {
    editingHabit = id;
    $('#habitName').value = state.habits.find(h => h.id === id).name;
    $('#habitBtn').textContent = 'Save changes';
    $('#habitCancel').hidden = false;
    $('#habitName').focus();
    return;
  } else if (act === 'del-habit') {
    if (!confirm('Delete this habit and its history?')) return;
    state.habits = state.habits.filter(h => h.id !== id);
  } else if (act === 'edit-goal') {
    const g = state.goals.find(x => x.id === id);
    editingGoal = id;
    $('#goalTitle').value = g.title; $('#goalCat').value = g.category; $('#goalDate').value = g.deadline;
    $('#goalBtn').textContent = 'Save changes';
    $('#goalCancel').hidden = false;
    $('#goalTitle').focus();
    return;
  } else if (act === 'del-goal') {
    if (!confirm('Delete this goal?')) return;
    state.goals = state.goals.filter(g => g.id !== id);
  } else return;

  save(); render();
});

// Goal sliders: update live while dragging without rebuilding the list
document.addEventListener('input', e => {
  if (e.target.dataset.act !== 'progress') return;
  const li = e.target.closest('.goal');
  const g = state.goals.find(x => x.id === li.dataset.id);
  g.progress = Number(e.target.value);
  li.querySelector('.bar span').style.width = g.progress + '%';
  li.querySelector('.gpct').textContent = g.progress + '%';
  li.querySelector('.due').innerHTML = dueText(g);
  save(); renderDashboard();
});

/* ========== 6. Dark mode ========== */
function applyTheme() {
  const dark = state.theme ? state.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
$('#themeBtn').addEventListener('click', () => {
  state.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(); save();
});

/* ========== 7. Start ========== */
applyTheme();
render();