/* HomeCue business module: home maintenance scheduling (rule engine + ICS).
   Flow: home profile (name / age / climate / systems) -> seasonal maintenance plan
   (deterministic rule engine) -> ICS/CSV reminders into any calendar -> local
   completion log.
   v1 is local-only: it does not connect to smart home devices or dispatch anyone.
   Factory module contract: MODULE = { id, title, order, init(ctx), render(el) }.
   Limits are soft (localStorage, resettable by clearing storage). */
import { makeLimit } from './limit.js';

export const MODULE = {
  id: 'homecue',
  title: 'Homes',
  order: 70,
  async init(ctx) {
    const api = makeHomeCue(ctx.config, ctx);
    ctx.homecue = api;
    return api;
  },
  render(el) { el.__api.render(el); }
};

export const SYSTEMS = [
  { id: 'boiler', label: 'Boiler / furnace service', intervalMonths: 12, season: 9 },
  { id: 'filters', label: 'Replace HVAC filter', intervalMonths: 3, season: -1 },
  { id: 'battery', label: 'Check smoke detector battery', intervalMonths: 6, season: -1 },
  { id: 'roof', label: 'Inspect roof', intervalMonths: 24, season: 3 },
  { id: 'gutters', label: 'Clean gutters', intervalMonths: 6, season: 9 }
];

export function addMonths(d, months) {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

/* Next due date for a system: align to season month if set, else interval from now. */
export function nextDue(system, lastDone, todayISO) {
  const today = new Date(String(todayISO || '').length >= 10 ? String(todayISO).slice(0, 10) + 'T00:00:00Z' : Date.now());
  let base = lastDone ? new Date(String(lastDone).slice(0, 10) + 'T00:00:00Z') : null;
  if (!base || isNaN(base.getTime())) base = today;
  let due = addMonths(base, system.intervalMonths || 12);
  if (system.season >= 0) {
    // align to the preferred month (0-based) in the year of the interval due
    const y = due.getUTCFullYear();
    const target = new Date(Date.UTC(y, system.season, 15));
    if (target.getTime() < base.getTime()) target.setUTCFullYear(y + 1);
    due = target;
  }
  return due.toISOString().slice(0, 10);
}

/* Build the plan for one home: one task per enabled system with its next due date. */
export function buildPlan(profile, todayISO) {
  const systems = (profile && profile.systems) || [];
  const out = [];
  for (const s of systems) {
    const sys = SYSTEMS.find((x) => x.id === s.id);
    if (!sys) continue;
    if (s.enabled === false) continue;
    out.push({
      systemId: sys.id,
      label: sys.label,
      intervalMonths: sys.intervalMonths,
      due: nextDue(sys, s.lastDone, todayISO),
      lastDone: s.lastDone || ''
    });
  }
  out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return out;
}

export function makeHomeCue(config, ctx) {
  const cfg = config || {};
  const homeLimit = makeLimit({ prefix: cfg.limitPrefix || 'homecue_home_', max: cfg.homeMax || 1 });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function nowIso() { return new Date().toISOString(); }
  function ts(v) { const n = Number(v); return isFinite(n) ? n : (Date.parse(String(v || '')) || 0); }

  async function list() {
    const rows = await ctx.db.getAll('homes');
    return rows.sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
  }

  async function createHome(rec) {
    const name = String(rec.name || '').trim();
    if (!name) return { ok: false, error: 'Enter a home name.' };
    if (Number(homeLimit.remaining()) <= 0) {
      return { ok: false, error: 'Home limit reached for this month (up to ' + homeLimit.max + '). Pro removes the limit \u2014 coming soon.' };
    }
    const systems = (rec.systems || []).map((id) => ({ id, enabled: true, lastDone: '' }));
    const row = {
      name,
      age: String(rec.age || '').trim(),
      climate: String(rec.climate || '').trim(),
      systems,
      systemCount: systems.length,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    const id = await ctx.db.add('homes', row);
    homeLimit.recordUsage();
    return { ok: true, id };
  }

  async function saveHome(id, changes) {
    const cur = await ctx.db.get('homes', id);
    if (!cur) return { ok: false, error: 'Home not found.' };
    const c = Object.assign({}, changes || {});
    const next = await ctx.db.update('homes', id, c);
    if (!next) return { ok: false, error: 'Home not found.' };
    return { ok: true };
  }

  async function removeHome(id) { return ctx.db.remove('homes', id); }

  /* Mark one system done: set lastDone to today so the next due shifts forward. */
  async function markDone(id, systemId, dateISO) {
    const cur = await ctx.db.get('homes', id);
    if (!cur) return { ok: false, error: 'Home not found.' };
    const systems = (cur.systems || []).map((s) => s.id === systemId ? { id: s.id, enabled: s.enabled !== false, lastDone: String(dateISO || new Date().toISOString().slice(0, 10)) } : s);
    return saveHome(id, { systems });
  }

  async function toggleSystem(id, systemId, enabled) {
    const cur = await ctx.db.get('homes', id);
    if (!cur) return { ok: false, error: 'Home not found.' };
    const systems = (cur.systems || []).map((s) => s.id === systemId ? { id: s.id, enabled: !!enabled, lastDone: s.lastDone || '' } : s);
    return saveHome(id, { systems });
  }

  /* ---------- exports ---------- */

  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportIcs() {
    const homes = await list();
    if (!homes.length) return 0;
    let body = '';
    let count = 0;
    for (const h of homes) {
      const plan = buildPlan(h);
      for (const t of plan) {
        const stamp = t.due.replace(/-/g, '') + 'T090000Z';
        body += 'BEGIN:VEVENT\nSUMMARY:' + t.label.replace(/[,;]/g, ' ') + ' \u2014 ' + String(h.name || '').replace(/[,;]/g, ' ') +
          '\nDTSTART:' + stamp + '\nDURATION:PT30M\nEND:VEVENT\n';
        count += 1;
      }
    }
    download('homecue-maintenance.ics',
      'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//LxStudio//HomeCue//EN\nCALSCALE:GREGORIAN\n' + body + 'END:VCALENDAR',
      'text/calendar');
    return count;
  }

  async function exportCsv() {
    const homes = await list();
    if (!homes.length) return 0;
    const rows = [['Home', 'Task', 'Interval (months)', 'Next due', 'Last done']];
    for (const h of homes) {
      const plan = buildPlan(h);
      for (const t of plan) rows.push([h.name, t.label, String(t.intervalMonths), t.due, t.lastDone || '']);
    }
    const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
    download('homecue-plan.csv', csv, 'text/csv');
    return rows.length - 1;
  }

  /* ---------- UI ---------- */

  function renderLimits(el) {
    const node = el.querySelector('[data-x="limits"]');
    if (node) node.textContent = 'Free limits this month \u2014 homes: ' + homeLimit.remaining() + '/' + homeLimit.max + '.';
  }

  async function renderList(el) {
    const rows = await list();
    const box = el.querySelector('[data-x="list"]');
    if (!rows.length) {
      box.innerHTML = '<p class="empty">No homes yet. Add a home profile above to build its maintenance plan.</p>';
      return;
    }
    box.innerHTML = rows.map((r) => {
      const plan = buildPlan(r);
      const dueSoon = plan.filter((t) => t.due <= new Date().toISOString().slice(0, 10)).length;
      return '<div class="add-form" data-home="' + r.id + '">' +
        '<div class="row between"><h3>' + esc(r.name) + (r.climate ? ' <span class="muted small">/ ' + esc(r.climate) + '</span>' : '') + '</h3>' +
        '<span class="muted small">' + plan.length + ' tasks \u00b7 ' + dueSoon + ' due now</span></div>' +
        '<div class="sections" data-tasks="' + r.id + '">' +
        plan.map((t) => '<div class="row between"><span>' + esc(t.label) + ' <span class="muted small">due ' + esc(t.due) + '</span></span>' +
          '<button class="ghost" data-done="' + r.id + '" data-sys="' + t.systemId + '">Done</button></div>').join('') +
        '</div>' +
        '<div class="row"><button class="ghost" data-del="' + r.id + '">Delete</button></div>' +
        '</div>';
    }).join('');

    box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Delete this home?')) return;
      await removeHome(Number(b.dataset.del));
      renderList(el);
    }));
    box.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', async () => {
      const id = Number(b.dataset.done);
      const sys = b.dataset.sys;
      await markDone(id, sys);
      renderList(el);
    }));
  }

  function render(el) {
    el.innerHTML =
      '<div class="panel narrow">' +
        '<h2>Home maintenance</h2>' +
        '<div class="row between"><p class="muted small" data-x="limits"></p>' +
        '<button class="ghost" data-x="upgrade">Upgrade to Pro ($12) \u2014 coming soon</button></div>' +
      '</div>' +
      '<div class="panel narrow add-form">' +
        '<h3>Add a home</h3>' +
        '<div class="grid2">' +
          '<label><span>Home name</span><input data-x="name" placeholder="Maple House" /></label>' +
          '<label><span>House age (years)</span><input data-x="age" type="number" min="0" placeholder="12" /></label>' +
        '</div>' +
        '<label><span>Climate / region</span><input data-x="climate" placeholder="Austin, TX \u2014 hot summers, mild winters" /></label>' +
        '<label><span>Systems</span></label>' +
        '<div class="row wrap">' +
        SYSTEMS.map((s) => '<label class="inline"><input type="checkbox" data-sys="' + s.id + '" checked /> ' + esc(s.label) + '</label>').join('') +
        '</div>' +
        '<div class="row"><button class="primary" data-x="create">Add home</button>' +
        '<button class="ghost" data-x="ics">Export ICS reminders</button>' +
        '<button class="ghost" data-x="csv">Export plan (CSV)</button></div>' +
        '<p class="muted small" data-x="status"></p>' +
      '</div>' +
      '<div class="panel narrow"><h3>Maintenance plans</h3><div data-x="list"></div></div>';

    const q = (x) => el.querySelector('[data-x="' + x + '"]');
    const upgradeBtn = el.querySelector('[data-x="upgrade"]');
    if (upgradeBtn) upgradeBtn.addEventListener('click', () => ctx.pro && ctx.pro.openCheckout());

    q('create').addEventListener('click', async () => {
      const status = q('status');
      const checked = Array.from(el.querySelectorAll('[data-sys]:checked')).map((c) => c.dataset.sys);
      if (!checked.length) { status.textContent = 'Select at least one system.'; return; }
      const res = await createHome({ name: q('name').value, age: q('age').value, climate: q('climate').value, systems: checked });
      if (!res.ok) { status.textContent = res.error; return; }
      q('name').value = ''; q('age').value = ''; q('climate').value = '';
      status.textContent = 'Home added with ' + checked.length + ' systems.';
      renderLimits(el);
      renderList(el);
    });

    q('ics').addEventListener('click', async () => {
      const n = await exportIcs();
      q('status').textContent = n ? ('Exported ' + n + ' maintenance reminder' + (n === 1 ? '' : 's') + ' as ICS.') : 'No homes to export.';
    });

    q('csv').addEventListener('click', async () => {
      const n = await exportCsv();
      q('status').textContent = n ? ('Exported ' + n + ' task row' + (n === 1 ? '' : 's') + ' as CSV.') : 'No homes to export.';
    });

    renderLimits(el);
    renderList(el);
  }

  return { list, createHome, saveHome, removeHome, markDone, toggleSystem, buildPlan, nextDue, exportIcs, exportCsv, render };
}
