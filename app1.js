'use strict';
/* =====================================================================
   Bass SongMap – Querformat: links jeder Teil einmal (Akkorde + Rhythmus),
   rechts der Ablauf des Songs als Kacheln.
   Daten liegen lokal im Browser (localStorage). Sicherung per Export.
   ===================================================================== */

const VERSION = '1.5 · 27.12.2026';   // bei jedem Update zusammen mit CACHE in sw.js erhöhen
const SPEICHER = 'bsm.songs.v1';
const EINST = 'bsm.einst.v1';
const LEADSHEET_SPEICHER = 'bla.songs.v1';   // Songs der Leadsheet-App (gleiche Adresse slowfox089.github.io)
const TPW = 192;                    // Ticks pro ganzer Note
const PRO_ZEILE = 4;                // Takte pro Zeile
const TEILTYPEN = [
  ['intro','Intro'], ['strophe','Strophe'], ['refrain','Refrain'], ['zwisch','Zwischenteil'],
  ['bridge','Bridge'], ['solo','Solo'], ['outro','Outro / Schluss']
];
const WERTE = [1, 2, 4, 8, 16];
const WERTNAME = {1:'Ganze', 2:'Halbe', 4:'Viertel', 8:'Achtel', 16:'Sechzehntel'};

/* ---------- Zustand ---------- */
let songs = laden();
let einst = Object.assign({ toene: true }, ladeJSON(EINST, {}));
let aktId = null;         // geöffneter Song
let bearbeiten = false;
let auswahl = null;       // {pi, bi, ei}
let edModus = 'neu';      // 'neu' = Note einfügen, 'aendern' = Auswahl ändern
let zwischenablage = null;
let undo = [];
const PLAYLISTS = 'bsm.playlists.v1';
let playlists = ladeJSON(PLAYLISTS, []); if (!Array.isArray(playlists)) playlists = [];
let plAktiv = null;       // geöffnete Playlist (Listenansicht)
let herkunft = null;      // von wo ein Song geöffnet wurde: Playlist-ID oder null = Bibliothek
let play = null;          // Play-Ansicht: {ids, i, plId}
let abAuswahl = null;     // ausgewählte Kachel im Ablauf (Bearbeiten)
let markiert = null;      // in der Ansicht hervorgehobener Teil (Kopf-ID)
function plSpeichern() {
  try { localStorage.setItem(PLAYLISTS, JSON.stringify(playlists)); }
  catch (e) { meldung('Speichern fehlgeschlagen – bitte exportieren!'); }
}

function ladeJSON(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function laden() { const d = ladeJSON(SPEICHER, []); return Array.isArray(d) ? d : []; }
function speichern() {
  try { localStorage.setItem(SPEICHER, JSON.stringify(songs)); }
  catch (e) { meldung('Speichern fehlgeschlagen – bitte exportieren!'); }
}
function einstSpeichern() { try { localStorage.setItem(EINST, JSON.stringify(einst)); } catch (e) {} }
if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(() => {}); }

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function kopie(o) { return JSON.parse(JSON.stringify(o)); }
function song() { return songs.find(s => s.id === aktId) || null; }
function $(s, r) { return (r || document).querySelector(s); }

function meldung(t) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), 2200);
}

/* ---------- Änderungen mit Rückgängig ---------- */
function merken() {
  const s = song(); if (!s) return;
  undo.push(JSON.stringify(s)); if (undo.length > 80) undo.shift();
}
function aendern(fn, opt) {
  merken(); fn(); song().geaendert = Date.now(); speichern();
  zeichneBlatt(); if (auswahl && !(opt && opt.ohneEditor)) zeichneEditor();
  zeichneLeiste();
}
function rueckgaengig() {
  if (!undo.length) return;
  const alt = JSON.parse(undo.pop());
  const i = songs.findIndex(s => s.id === alt.id); if (i < 0) return;
  songs[i] = alt; speichern();
  if (auswahl) {
    const p = alt.teile[auswahl.pi];
    if (!p || !p.takte[auswahl.bi]) schliesseEditor();
    else { const n = (p.takte[auswahl.bi].events || []).length; if (auswahl.ei != null && auswahl.ei >= n) auswahl.ei = n ? n - 1 : null; }
  }
  zeichneBlatt(); if (auswahl) zeichneEditor(); zeichneLeiste();
}

/* ---------- Musik-Hilfen ---------- */
function evTicks(e) { let t = TPW / e.dur; if (e.dot) t *= 1.5; if (e.triplet) t = t * 2 / 3; return t; }
function taktKap(s) { return (s.taktZ || 4) * TPW / (s.taktN || 4); }
function schlagTicks(s) {
  const n = s.taktN || 4, z = s.taktZ || 4;
  if (n === 8 && z % 3 === 0) return 72;        // 6/8, 9/8, 12/8: punktierte Viertel
  return TPW / n;
}
function anordnung(takt, s) {
  const ev = takt.events || []; const starts = [], ticks = []; let t = 0;
  ev.forEach(e => { starts.push(t); const k = evTicks(e); ticks.push(k); t += k; });
  return { ev, starts, ticks, summe: t, kap: taktKap(s) };
}
function triolenGruppen(ev, ticks) {
  const gr = []; let g = null;
  ev.forEach((e, i) => {
    if (!e.triplet) { g = null; return; }
    if (!g || g.voll) { g = { idx: [], acc: 0, ziel: (TPW / e.dur) * 2, voll: false }; gr.push(g); }
    g.idx.push(i); g.acc += ticks[i]; if (g.acc >= g.ziel - 0.01) g.voll = true;
  });
  return gr;
}
function grundton(akkord, anteil) {
  const teile = String(akkord || '').trim().split(/\s+/).filter(Boolean);
  if (!teile.length) return '';
  const a = teile[Math.min(teile.length - 1, Math.floor(anteil * teile.length))];
  const m = a.match(/^([A-H])([#b]?)/); if (!m) return '';
  return (m[1] === 'H' ? 'B' : m[1]) + m[2];
}
function schlaegeText(t, s) {
  const b = Math.round(t / schlagTicks(s) * 100) / 100;
  return String(b).replace('.', ',') + (b === 1 ? ' Schlag' : ' Schläge');
}

/* ---------- Rhythmus-Grafik ---------- */
const G_NORMAL = { W: 120, H: 40, links: 6, rechts: 4, tonY: 7, hals: 13, y: 30, rx: 3, ry: 2.2 };
const G_KOMPAKT = Object.assign({}, G_NORMAL, { H: 32, hals: 11, y: 22 });   // gleiche Notengröße, weniger Leerraum
const G_FLACH = Object.assign({}, G_NORMAL, { H: 25, hals: 4, y: 15, tonY: -20 });  // Muster ohne Notennamen
// Ganze Pause als Grafik (das Unicode-Notenzeichen fehlt in der iPad-Schrift)
const PAUSE_SVG = '<svg class="pause-sym" viewBox="0 0 24 12" xmlns="http://www.w3.org/2000/svg"><line x1="1" y1="3" x2="23" y2="3" stroke="#000" stroke-width="1.4"/><rect x="7" y="3" width="10" height="5" fill="#000"/></svg>';
let G = G_NORMAL;

function kopfSVG(x, y, hohl) {
  return `<ellipse cx="${x}" cy="${y}" rx="${G.rx}" ry="${G.ry}" transform="rotate(-20 ${x} ${y})" ${hohl ? 'fill="#fff" stroke="#000" stroke-width="1"' : 'fill="#000"'}/>`;
}
function deadSVG(x, y) {   // abgedämpfte Note: x statt Notenkopf
  return `<path d="M${x - 2.6} ${y - 2.4} L${x + 2.6} ${y + 2.4} M${x - 2.6} ${y + 2.4} L${x + 2.6} ${y - 2.4}" stroke="#000" stroke-width="1.1" stroke-linecap="round"/>`;
}
/* Tonhöhe für Hammer-on/Pull-off: Bass-Lage ab E (E F G A B C D), ' = Oktave höher */
function tonHoehe(n) {
  const m = String(n || '').match(/^([A-H])([#b]?)('*)$/); if (!m) return null;
  const basis = { E: 0, F: 1, G: 3, A: 5, B: 7, H: 7, C: 8, D: 10 }[m[1]];
  return basis + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * m[3].length;
}
function halsSVG(sx, y, oben) { return `<line x1="${sx}" y1="${y - 0.5}" x2="${sx}" y2="${oben}" stroke="#000" stroke-width="0.9"/>`; }
function faehnchenSVG(sx, oben, n) {
  let p = '';
  for (let k = 0; k < n; k++) { const t = oben + k * 3.6; p += `<path d="M${sx} ${t} q0.6 3 3.6 4.6 q1.6 1.3 0.4 4.6 q0.2 -2.6 -4 -5.6 z" fill="#000"/>`; }
  return p;
}
function pauseSVG(x, y, dur) {
  if (dur === 1) return `<rect x="${x - 3}" y="${y}" width="6" height="2.4" fill="#000"/>`;
  if (dur === 2) return `<rect x="${x - 3}" y="${y - 2.4}" width="6" height="2.4" fill="#000"/>`;
  if (dur === 4) return `<path d="M${x - 1.4} ${y - 11} L${x + 1.8} ${y - 7.2} L${x - 1.2} ${y - 3.8} L${x + 1.8} ${y - 0.4} C${x - 1} ${y - 1.6} ${x - 2.4} ${y + 0.8} ${x - 0.2} ${y + 3.4}" fill="none" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/>`;
  let p = ''; const n = dur === 8 ? 1 : 2;
  for (let k = 0; k < n; k++) {
    const t = y - 7 + k * 3.6, dx = -k * 0.8;
    p += `<circle cx="${x - 2 + dx}" cy="${t}" r="1.25" fill="#000"/><path d="M${x - 2.8 + dx} ${t + 0.2} Q${x + dx} ${t + 1.6} ${x + 2.4 + dx} ${t - 1.2}" fill="none" stroke="#000" stroke-width="0.9"/>`;
  }
  p += `<line x1="${x + 2.4}" y1="${y - 8.2}" x2="${x - 0.6 - (n - 1) * 0.8}" y2="${y + 1 + (n - 1) * 1.5}" stroke="#000" stroke-width="0.9"/>`;
  return p;
}

function rhythmusSVG(takt, s, o) {
  o = o || {};
  const A = anordnung(takt, s), ev = A.ev;
  const span = Math.max(A.kap, A.summe);
  const nutz = G.W - G.links - G.rechts, y = G.y;
  const x0 = i => G.links + A.starts[i] / span * nutz;
  const x1 = i => G.links + (A.starts[i] + A.ticks[i]) / span * nutz;
  const xs = ev.map((e, i) => x0(i) + G.rx);
  const sx = i => xs[i] + G.rx - 0.45;
  let h = '';

  // Hintergrund: Auswahl, Bezugslinie, Schlagmarken
  if (o.sel != null && ev[o.sel]) h += `<rect class="selr" x="${x0(o.sel)}" y="0" width="${Math.max(3, x1(o.sel) - x0(o.sel))}" height="${G.H}"/>`;
  h += `<line x1="0" x2="${G.W}" y1="${y}" y2="${y}" stroke="#d6d6d6" stroke-width="0.6"/>`;
  const sb = schlagTicks(s);
  for (let t = 0; t < A.kap - 0.01; t += sb) {
    const bx = G.links + t / span * nutz + G.rx;
    h += `<line x1="${bx}" x2="${bx}" y1="${G.H - 2.2}" y2="${G.H}" stroke="#c4c4c4" stroke-width="0.6"/>`;
  }

  // Balkengruppen: Achtel/Sechzehntel innerhalb eines Schlags
  const gruppen = []; let g = [];
  ev.forEach((e, i) => {
    const balkbar = !e.rest && e.dur >= 8;
    const b = Math.floor(A.starts[i] / sb + 1e-6);
    const be = Math.floor((A.starts[i] + A.ticks[i] - 1e-6) / sb);
    const tg = e.triplet ? 't' : 'n';
    if (balkbar && b === be) {
      if (g.length && g.b === b && g.tg === tg) g.push(i);
      else { if (g.length) gruppen.push(g); g = [i]; g.b = b; g.tg = tg; }
    } else { if (g.length) gruppen.push(g); g = []; }
  });
  if (g.length) gruppen.push(g);
  const inBalken = new Set();
  gruppen.filter(gr => gr.length > 1).forEach(gr => {
    gr.forEach(i => inBalken.add(i));
    const a = sx(gr[0]), z = sx(gr[gr.length - 1]);
    h += `<rect x="${a - 0.45}" y="${G.hals}" width="${z - a + 0.9}" height="2.2" fill="#000"/>`;
    gr.forEach((i, k) => {
      if (ev[i].dur < 16) return;
      const naechster = gr[k + 1] != null && ev[gr[k + 1]].dur >= 16;
      const vorher = k > 0 && ev[gr[k - 1]].dur >= 16;
      if (naechster) h += `<rect x="${sx(i) - 0.45}" y="${G.hals + 3.6}" width="${sx(gr[k + 1]) - sx(i) + 0.9}" height="2.2" fill="#000"/>`;
      else if (!vorher) {
        const l = 4.5, links = gr[k + 1] == null;
        h += `<rect x="${links ? sx(i) - l : sx(i) - 0.45}" y="${G.hals + 3.6}" width="${l + 0.45}" height="2.2" fill="#000"/>`;
      }
    });
  });

  // Haltebogen vom Vortakt
  if (o.bogenRein && ev.length && !ev[0].rest) {
    h += `<path d="M0 ${y + 3} Q${xs[0] / 2} ${y + 7.5} ${xs[0] - 1} ${y + 3}" fill="none" stroke="#000" stroke-width="0.9"/>`;
  }

  // Noten & Pausen
  ev.forEach((e, i) => {
    const x = xs[i];
    if (e.rest) {
      h += pauseSVG(x, y, e.dur);
      if (e.dot) h += `<circle cx="${x + 3.8}" cy="${y - 3}" r="0.9" fill="#000"/>`;
    } else {
      h += e.dead ? deadSVG(x, y) : kopfSVG(x, y, e.dur <= 2);
      if (e.dur >= 2) h += halsSVG(sx(i), y, G.hals);
      if (e.dur >= 8 && !inBalken.has(i)) h += faehnchenSVG(sx(i), G.hals, e.dur === 16 ? 2 : 1);
      if (e.dot) h += `<circle cx="${x + G.rx + 2.3}" cy="${y - 1}" r="0.9" fill="#000"/>`;
      if (e.tie) {
        const z = i + 1 < ev.length ? xs[i + 1] - 1 : G.W;
        h += `<path d="M${x + 1} ${y + 3} Q${(x + z) / 2} ${y + 7.5} ${z} ${y + 3}" fill="none" stroke="#000" stroke-width="0.9"/>`;
      }
      if (e.stacc) h += `<circle cx="${x}" cy="${y + 4.6}" r="0.85" fill="#000"/>`;
      // Hammer-on / Pull-off (Bogen + H/P) und Slide (Linie + sl.) zur nächsten Note im Takt
      const nx = ev[i + 1];
      if (e.leg && nx && !nx.rest) {
        const z = xs[i + 1], m = (x + z) / 2;
        if (e.leg === 's') {
          const auf = (tonHoehe(nx.note) ?? 0) >= (tonHoehe(e.note) ?? 0);
          h += `<line x1="${x + G.rx + 0.6}" y1="${auf ? y + 1.2 : y - 1.2}" x2="${z - G.rx - 0.6}" y2="${auf ? y - 1.2 : y + 1.2}" stroke="#000" stroke-width="0.9"/>`;
          h += `<text x="${m}" y="${y + 8.6}" text-anchor="middle" font-size="4.4" font-style="italic" font-family="Helvetica, Arial, sans-serif">sl.</text>`;
        } else {
          // Bogen etwas flacher, Buchstabe darunter (passt auch bei Sechzehnteln zwischen die Noten)
          h += `<path d="M${x + 1} ${y + 2.8} Q${m} ${y + 6.2} ${z - 1} ${y + 2.8}" fill="none" stroke="#000" stroke-width="0.9"/>`;
          h += `<text x="${m}" y="${y + 9.4}" text-anchor="middle" font-size="4.4" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${e.leg === 'h' ? 'H' : 'P'}</text>`;
        }
      }
      if (o.toene && e.note) h += `<text x="${x}" y="${G.tonY}" text-anchor="middle" font-size="6.6" font-weight="bold" font-family="Helvetica, Arial, sans-serif">${esc(e.note)}</text>`;
    }
  });

  // Triolen
  triolenGruppen(ev, A.ticks).forEach(tg => {
    const a = xs[tg.idx[0]], z = xs[tg.idx[tg.idx.length - 1]] + G.rx;
    const m = (a + z) / 2;
    const ganzBalken = tg.idx.every(i => inBalken.has(i));
    if (!ganzBalken) h += `<path d="M${a - 2} ${G.hals - 0.5} v-2 H${m - 2.5} M${m + 2.5} ${G.hals - 2.5} H${z + 1} v2" fill="none" stroke="#000" stroke-width="0.6"/>`;
    h += `<text x="${m}" y="${G.hals - 1.2}" text-anchor="middle" font-size="5.4" font-style="italic" font-weight="bold" font-family="Helvetica, Arial, sans-serif">3</text>`;
  });

  // Tippflächen (Editor)
  if (o.tippen) ev.forEach((e, i) => {
    const a = x0(i), b = i + 1 < ev.length ? x0(i + 1) : Math.max(x1(i), a + 6);
    h += `<rect class="hit" data-ei="${i}" x="${a}" y="0" width="${b - a}" height="${G.H}"/>`;
  });

  return `<svg class="rsvg" viewBox="0 0 ${G.W} ${G.H}" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">${h}</svg>`;
}

function wertIcon(dur, pause) {
  const x = 8, y = 27, oben = 6; let h = '';
  if (pause) h = pauseSVG(x + 1, y - 2, dur);
  else {
    h = kopfSVG(x, y, dur <= 2);
    if (dur >= 2) h += halsSVG(x + G.rx - 0.45, y, oben);
    if (dur >= 8) h += faehnchenSVG(x + G.rx - 0.45, oben, dur === 16 ? 2 : 1);
  }
  return `<svg viewBox="0 0 18 34" xmlns="http://www.w3.org/2000/svg">${h}</svg>`;
}

/* ---------- Obere Leiste ---------- */
function plName(id) { const p = playlists.find(x => x.id === id); return p ? p.name : ''; }
function zeichneLeiste() {
  const s = song(); const L = $('#topbar');
  if (!s) {
    const pl = plAktiv && playlists.find(x => x.id === plAktiv);
    L.innerHTML = pl ? `<button class="btn" data-a="bib">‹ Bibliothek</button><span class="titel">${esc(pl.name)}</span>`
                     : `<span class="titel">🗺️ Bass SongMap</span>`;
    return;
  }
  const zurueck = herkunft && plName(herkunft) ? '‹ ' + plName(herkunft) : '‹ Bibliothek';
  L.innerHTML = `
    <button class="btn" data-a="liste">${esc(zurueck)}</button>
    <span class="titel">${esc(s.titel || 'Ohne Titel')}</span>
    <button class="btn ${einst.toene ? 'an' : ''}" data-a="toene" title="Töne über dem Rhythmus anzeigen">♪ Töne</button>
    ${bearbeiten ? `<button class="btn" data-a="undo" ${undo.length ? '' : 'disabled'}>↶</button>
                   <button class="btn" data-a="songdaten">Song-Daten</button>`
                 : `<button class="btn" data-a="play">▶ Play</button>`}
    <button class="btn ${bearbeiten ? 'primaer' : ''}" data-a="bearbeiten">${bearbeiten ? 'Fertig' : '✎ Bearbeiten'}</button>`;
}
$('#topbar').addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'bib') { plAktiv = null; zeige(); }
  else if (a === 'liste') {
    schliesseEditor(); aktId = null; bearbeiten = false; undo = [];
    plAktiv = herkunft && playlists.some(p => p.id === herkunft) ? herkunft : null; zeige();
  }
  else if (a === 'toene') { einst.toene = !einst.toene; einstSpeichern(); zeichneLeiste(); zeichneBlatt(); }
  else if (a === 'bearbeiten') { bearbeiten = !bearbeiten; abAuswahl = null; if (!bearbeiten) schliesseEditor(); zeichneLeiste(); zeichneBlatt(); window.scrollTo(0, 0); }
  else if (a === 'undo') rueckgaengig();
  else if (a === 'songdaten') songDatenDialog();
  else if (a === 'play') starteAusSong();
});

/* ---------- Bibliothek & Playlists ---------- */
let suche = '';
function nachTitel(a, b) { return (a.titel || '').localeCompare(b.titel || '', 'de'); }
function songMeta(s) { return [s.interpret, s.tonart, (s.taktZ || 4) + '/' + (s.taktN || 4)].filter(Boolean).join(' · '); }
function plBereinigen() { playlists.forEach(p => { p.songIds = p.songIds.filter(id => songs.some(s => s.id === id)); }); }

function zeichneBibliothek() {
  const M = $('#ansicht');
  plBereinigen();
  const liste = songs.slice().sort(nachTitel)
    .filter(s => !suche || ((s.titel || '') + ' ' + (s.interpret || '')).toLowerCase().includes(suche.toLowerCase()));
  M.innerHTML = `<div class="liste">
    <h2>Playlists</h2>
    ${playlists.map(p => `<div class="song-item">
        <div class="st" data-l="plauf" data-id="${p.id}"><b>☰ ${esc(p.name)}</b><small>${p.songIds.length} Song${p.songIds.length === 1 ? '' : 's'}</small></div>
        <button class="btn" data-l="plplay" data-id="${p.id}" ${p.songIds.length ? '' : 'disabled'} title="Abspielen">▶</button>
      </div>`).join('') || `<div class="leer-hinweis" style="padding:10px 4px;text-align:left">Noch keine Playlists.</div>`}
    <div class="aktionen" style="margin-top:8px"><button class="btn" data-l="plneu">＋ Neue Playlist</button></div>

    <h2>Alle Songs (${songs.length})</h2>
    <div class="aktionen">
      <button class="btn primaer" data-l="neu">＋ Neuer Song</button>
      <button class="btn" data-l="import">Importieren</button>
      <button class="btn" data-l="leadsheet">Aus Leadsheet-App holen</button>
      <button class="btn" data-l="exportalle" ${songs.length ? '' : 'disabled'}>Alles sichern</button>
      <button class="btn" data-l="pedaltest">Pedal testen</button>
    </div>
    ${songs.length > 5 ? `<input type="search" id="suche" placeholder="Suchen …" value="${esc(suche)}">` : ''}
    ${songs.length ? liste.map(s => {
      const pls = playlists.filter(p => p.songIds.includes(s.id));
      return `<div class="song-item">
        <div class="st" data-l="oeffnen" data-id="${s.id}"><b>${esc(s.titel || 'Ohne Titel')}</b>
          <small>${esc(songMeta(s))}</small>${pls.length ? `<div>${pls.map(p => `<span class="pl">☰ ${esc(p.name)}</span>`).join('')}</div>` : ''}</div>
        <button class="btn" data-l="zupl" data-id="${s.id}" title="Zu Playlists hinzufügen">＋☰</button>
        <button class="btn" data-l="dup" data-id="${s.id}" title="Duplizieren">⧉</button>
        <button class="btn" data-l="export" data-id="${s.id}" title="Exportieren">⇪</button>
        <button class="btn gefahr" data-l="del" data-id="${s.id}" title="Löschen">🗑</button>
      </div>`; }).join('') : `<div class="leer-hinweis">Noch keine Songs.<br>Lege einen neuen Song an, hole die Songs aus der Leadsheet-App oder importiere eine Sicherung (.json) – auch die „Alles sichern“-Datei der Leadsheet-App.</div>`}
    <div class="version">Bass SongMap · Version ${esc(VERSION)}</div>
  </div>`;
  const su = $('#suche');
  if (su) su.addEventListener('input', () => { suche = su.value; const pos = su.selectionStart; zeichneBibliothek(); const n = $('#suche'); n.focus(); n.setSelectionRange(pos, pos); });
}

function zeichnePlaylist() {
  const M = $('#ansicht');
  const pl = playlists.find(x => x.id === plAktiv);
  if (!pl) { plAktiv = null; return zeichneBibliothek(); }
  plBereinigen();
  M.innerHTML = `<div class="liste">
    <h2 class="gross">☰ ${esc(pl.name)}</h2>
    <div class="aktionen">
      <button class="btn primaer" data-l="plplay" data-id="${pl.id}" ${pl.songIds.length ? '' : 'disabled'}>▶ Play</button>
      <button class="btn" data-l="plsongs">＋ Songs auswählen</button>
      <button class="btn" data-l="plname">Umbenennen</button>
      <button class="btn" data-l="plexport" ${pl.songIds.length ? '' : 'disabled'}>Exportieren</button>
      <button class="btn gefahr" data-l="pldel">Löschen</button>
    </div>
    ${pl.songIds.length ? pl.songIds.map((id, i) => { const s = songs.find(x => x.id === id); return `<div class="song-item pl-zeile" data-i="${i}">
        <span class="griff" title="Festhalten und ziehen zum Sortieren">≡</span>
        <span class="nr">${i + 1}.</span>
        <div class="st" data-l="oeffnen" data-id="${id}"><b>${esc(s.titel || 'Ohne Titel')}</b><small>${esc(songMeta(s))}</small></div>
        <button class="btn" data-l="plplayab" data-i="${i}" title="Ab hier abspielen">▶</button>
        <button class="btn gefahr" data-l="plraus" data-i="${i}" title="Aus Playlist entfernen">✕</button>
      </div>`; }).join('') : `<div class="leer-hinweis">Noch keine Songs in dieser Playlist.<br>Über „＋ Songs auswählen“ hinzufügen.</div>`}
  </div>`;
}

$('#ansicht').addEventListener('click', ev => {
  if (song()) return;
  const b = ev.target.closest('[data-l]'); if (!b || b.disabled) return;
  const a = b.dataset.l, id = b.dataset.id, i = +b.dataset.i;
  const pl = playlists.find(x => x.id === plAktiv);
  switch (a) {
    case 'neu': return neuerSong();
    case 'import': return $('#datei').click();
    case 'leadsheet': return ausLeadsheetApp();
    case 'pedaltest': return starteTest();
    case 'exportalle': return exportieren(songs, playlists, 'BassSongMap_Sicherung_' + new Date().toISOString().slice(0, 10) + '.json');
    case 'oeffnen': aktId = id; herkunft = plAktiv; bearbeiten = false; undo = []; return zeige();
    case 'dup': {
      const s = kopie(songs.find(x => x.id === id)); s.id = uid(); s.titel = (s.titel || '') + ' (Kopie)';
      songs.push(s); speichern(); return zeige();
    }
    case 'export': { const s = songs.find(x => x.id === id); return exportieren([s], [], dateiname(s.titel) + '.json'); }
    case 'del': {
      const s = songs.find(x => x.id === id);
      if (!confirm(`„${s.titel || 'Ohne Titel'}“ wirklich löschen? Er wird auch aus allen Playlists entfernt.`)) return;
      songs = songs.filter(x => x.id !== id); plBereinigen(); speichern(); plSpeichern(); return zeige();
    }
    case 'zupl': return zuPlaylistDialog(id);
    case 'plneu': return formular('Neue Playlist', [{ k: 'name', l: 'Name', v: '', ph: 'z. B. Probe Dienstag' }], w => {
      const n = w.name.trim(); if (!n) return;
      playlists.push({ id: uid(), name: n, songIds: [] }); plSpeichern(); zeige();
    });
    case 'plauf': plAktiv = id; return zeige();
    case 'plplay': { const p = playlists.find(x => x.id === id); return starte(p.songIds, 0, p.id); }
    case 'plplayab': return starte(pl.songIds, i, pl.id);
    case 'plhoch': case 'plrunter': {
      const z = a === 'plhoch' ? i - 1 : i + 1;
      const t = pl.songIds.splice(i, 1)[0]; pl.songIds.splice(z, 0, t); plSpeichern(); return zeichnePlaylist();
    }
    case 'plraus': pl.songIds.splice(i, 1); plSpeichern(); return zeichnePlaylist();
    case 'plsongs': return songsAuswahlDialog(pl);
    case 'plname': return formular('Playlist umbenennen', [{ k: 'name', l: 'Name', v: pl.name }], w => {
      if (w.name.trim()) { pl.name = w.name.trim(); plSpeichern(); zeige(); }
    });
    case 'plexport': {
      const ids = [...new Set(pl.songIds)];
      return exportieren(ids.map(x => songs.find(s => s.id === x)), [pl], 'Playlist_' + dateiname(pl.name) + '.json');
    }
    case 'pldel':
      if (!confirm(`Playlist „${pl.name}“ löschen? Die Songs selbst bleiben erhalten.`)) return;
      playlists = playlists.filter(x => x !== pl); plSpeichern(); plAktiv = null; return zeige();
  }
});

/* Sortieren per Griff: festhalten, ziehen, loslassen (Finger, Stift oder Maus) */
let zieh = null;
$('#ansicht').addEventListener('pointerdown', ev => {
  const g = ev.target.closest('.griff'); if (!g || song()) return;
  const zeile = g.closest('.pl-zeile');
  const liste = [...document.querySelectorAll('.pl-zeile')];
  ev.preventDefault();
  try { g.setPointerCapture(ev.pointerId); } catch (e) {}
  const oben = liste.map(z => z.getBoundingClientRect().top + window.scrollY);
  const hoehe = liste.map(z => z.getBoundingClientRect().height);
  const von = +zeile.dataset.i;
  zieh = { von, nach: von, y0: ev.clientY + window.scrollY, zeile, liste, oben, hoehe };
  zeile.classList.add('zieht');
});
document.addEventListener('pointermove', ev => {
  if (!zieh) return;
  ev.preventDefault();
  if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
  else if (ev.clientY < 90) window.scrollBy(0, -12);
  const y = ev.clientY + window.scrollY, dy = y - zieh.y0;
  const { von, liste, oben, hoehe } = zieh;
  zieh.zeile.style.transform = `translateY(${dy}px)`;
  const mitte = oben[von] + hoehe[von] / 2 + dy;
  let nach = von;
  liste.forEach((z, j) => {
    const m = oben[j] + hoehe[j] / 2;
    if (j < von && mitte < m) nach = Math.min(nach, j);
    if (j > von && mitte > m) nach = Math.max(nach, j);
  });
  zieh.nach = nach;
  liste.forEach((z, j) => {
    if (j === von) return;
    let v = 0;
    if (von < nach && j > von && j <= nach) v = -hoehe[von];
    if (nach < von && j >= nach && j < von) v = hoehe[von];
    z.style.transform = v ? `translateY(${v}px)` : '';
  });
}, { passive: false });
function ziehEnde() {
  if (!zieh) return;
  const { von, nach } = zieh; zieh = null;
  const pl = playlists.find(x => x.id === plAktiv);
  if (pl && von !== nach) { const t = pl.songIds.splice(von, 1)[0]; pl.songIds.splice(nach, 0, t); plSpeichern(); }
  zeichnePlaylist();
}
document.addEventListener('pointerup', ziehEnde);
document.addEventListener('pointercancel', ziehEnde);

function zuPlaylistDialog(sid) {
  const s = songs.find(x => x.id === sid);
  const felder = [];
  if (playlists.length) felder.push({ t: 'scroll', f: playlists.map(p => ({ k: 'pl_' + p.id, l: p.name, t: 'cb', v: p.songIds.includes(sid) })) });
  felder.push({ k: 'neu', l: 'Neue Playlist anlegen (optional)', v: '', ph: 'Name der neuen Playlist' });
  formular(`„${s.titel || 'Ohne Titel'}“ in Playlists`, felder, w => {
    playlists.forEach(p => {
      const drin = p.songIds.includes(sid), soll = !!w['pl_' + p.id];
      if (soll && !drin) p.songIds.push(sid);
      if (!soll && drin) p.songIds = p.songIds.filter(x => x !== sid);
    });
    if (w.neu && w.neu.trim()) playlists.push({ id: uid(), name: w.neu.trim(), songIds: [sid] });
    plSpeichern(); zeige();
  });
}
function songsAuswahlDialog(pl) {
  if (!songs.length) { meldung('Noch keine Songs vorhanden'); return; }
  const sortiert = songs.slice().sort(nachTitel);
  formular(`Songs in „${pl.name}“`, [{ t: 'scroll', f: sortiert.map(s => ({ k: 's_' + s.id, l: s.titel || 'Ohne Titel', t: 'cb', v: pl.songIds.includes(s.id) })) }], w => {
    pl.songIds = pl.songIds.filter(id => w['s_' + id]);
    sortiert.forEach(s => { if (w['s_' + s.id] && !pl.songIds.includes(s.id)) pl.songIds.push(s.id); });
    plSpeichern(); zeichnePlaylist();
  });
}

/* ---------- Blatt ---------- */
function kopfHTML(s, klickbar) {
  return `<header ${klickbar ? 'data-b="songdaten"' : ''}>
      <div><h1>${esc(s.titel || 'Ohne Titel')}</h1>
      <div class="untertitel">${esc([s.interpret, s.untertitel].filter(Boolean).join(' · '))}</div></div>
      <div class="eckdaten"><b>${esc([s.tonart ? 'Tonart: ' + s.tonart : '', (s.taktZ || 4) + '/' + (s.taktN || 4), s.bpm ? 'ca. ' + s.bpm + ' BPM' : ''].filter(Boolean).join('  |  '))}</b>
      <small>1 Kästchen = 1 Takt</small></div></header>`;
}
function teilHTML(s, p, pi, ed, o) {
  o = o || {};
  const zeilen = Math.max(1, Math.ceil(p.takte.length / PRO_ZEILE));
  const von = o.von || 0, bis = o.bis != null ? o.bis : zeilen;          // nur Zeilen [von, bis) zeigen (Play: Teil über Spalten/Seiten verteilt)
  const name = o.forts ? o.forts + ' (Forts.)' : von > 0 ? (p.name ? p.name + ' (Forts.)' : '') : p.name;
  let h = `<section class="teil ${p.typ} ${p.klammer ? 'wdh-klammer' : ''} ${p.fortsetzung || von > 0 ? 'fortsetzung' : ''}">
      <div class="name">${esc(name)}${p.hinweis && von === 0 ? `<em class="${p.hinweisRot ? 'rot' : ''}">${esc(p.hinweis)}</em>` : ''}${o.muster && von === 0 ? o.muster.map(m => `<div class="muster-zelle"><b>${m.l}</b>${rhythmusSVG(m.t, s, { toene: false })}</div>`).join('') : ''}
      ${ed ? `<div class="teil-werkzeug">
          <button class="btn" data-b="teil" data-pi="${pi}" title="Teil bearbeiten">✎</button>
          <button class="btn" data-b="hoch" data-pi="${pi}" ${pi ? '' : 'disabled'} title="nach oben">↑</button>
          <button class="btn" data-b="runter" data-pi="${pi}" ${pi < s.teile.length - 1 ? '' : 'disabled'} title="nach unten">↓</button>
          <button class="btn" data-b="teildup" data-pi="${pi}" title="Teil duplizieren">⧉</button>
          <button class="btn" data-b="mal2" data-pi="${pi}" title="Jeden Takt verdoppeln">×2</button>
          <button class="btn" data-b="halb" data-pi="${pi}" ${p.takte.length > 1 ? '' : 'disabled'} title="Je zwei Takte zusammenfassen">½</button>
          <button class="btn gefahr" data-b="teildel" data-pi="${pi}" title="Teil löschen">✕</button>
        </div>` : ''}
      </div><div class="raster">`;
  for (let r = von; r < bis; r++) {
    h += `<div class="zeile${r === 0 ? ' z-erste' : ''}${r === zeilen - 1 ? ' z-letzte' : ''}">`;
    if (r === zeilen - 1 && p.wdh) h += `<span class="wdh-mark">${esc(p.wdh)}</span>`;
    for (let k = 0; k < PRO_ZEILE; k++) {
      const bi = r * PRO_ZEILE + k, t = p.takte[bi];
      if (!t) { h += `<div class="takt fueller"></div>`; continue; }
      const gew = ed && auswahl && auswahl.pi === pi && auswahl.bi === bi ? ' gewaehlt' : '';
      if (t.leer) { h += `<div class="takt leer${gew}" data-pi="${pi}" data-bi="${bi}"></div>`; continue; }
      if (o.kurz) {
        const bd = o.badge(bi), pause = (t.events || []).length && !(t.events || []).some(e => !e.rest);
        h += `<div class="takt kurz" data-pi="${pi}" data-bi="${bi}"><div class="akkord">${esc(t.akkord) || (pause ? PAUSE_SVG : '&nbsp;')}${bd ? `<span class="badge${bd === '♪' ? ' sonder' : ''}">${bd}</span>` : ''}</div></div>`;
        continue;
      }
      const A = anordnung(t, s);
      const vor = p.takte[bi - 1];
      const rein = !!(vor && !vor.leer && vor.events && vor.events.length && vor.events[vor.events.length - 1].tie);
      h += `<div class="takt${gew}${A.summe > A.kap + 0.01 ? ' ueber' : ''}" data-pi="${pi}" data-bi="${bi}">
          <div class="akkord">${esc(t.akkord) || '&nbsp;'}</div>
          <div class="rhythmus">${rhythmusSVG(t, s, { toene: einst.toene, bogenRein: rein })}</div></div>`;
    }
    h += `</div>`;
  }
  if (ed) h += `<div class="takt-plus"><button class="btn" data-b="taktplus" data-pi="${pi}">＋ Takt</button><button class="btn" data-b="zeileplus" data-pi="${pi}">＋ 4 Takte</button></div>`;
  h += `</div><div class="wdh"></div></section>`;
  return h;
}
function fussHTML(s) {
  return s.fusszeile && s.fusszeile.trim() ? `<footer>${s.fusszeile.split('\n').filter(z => z.trim()).map(z => `<p>${esc(z)}</p>`).join('')}</footer>` : '';
}
/* ---------- Karte: links jeder Teil einmal, rechts der Ablauf als Liste ----------
   Ein Teil = ein Eintrag in s.teile plus die direkt folgenden „Fortsetzungen“ (eigene Zeilen,
   z. B. mit eigener Wiederholung). s.ablauf = [{ teil: ID des Teils, wdh: '2x' }] in Spielreihenfolge. */
function gruppenKoepfe(s) {
  const g = [];
  s.teile.forEach((p, pi) => { if (p.fortsetzung && g.length) g[g.length - 1].idx.push(pi); else g.push({ kopf: p, idx: [pi] }); });
  return g;
}
function kopfVon(s, id) {
  const i = s.teile.findIndex(p => p.id === id); if (i < 0) return null;
  let k = i; while (k > 0 && s.teile[k].fortsetzung) k--;
  return s.teile[k].id;
}
function ablaufBereinigen(s) {
  s.teile.forEach(p => { if (!p.id) p.id = uid(); });
  if (!Array.isArray(s.ablauf)) s.ablauf = gruppenKoepfe(s).map(g => ({ teil: g.kopf.id, wdh: '' }));
  s.ablauf = s.ablauf.map(a => Object.assign({ teil: kopfVon(s, a.teil), wdh: a.wdh || '' }, a.pause ? { pause: true } : {}, a.name ? { name: a.name } : {})).filter(a => a.teil);
}
function teilName(s, id) {
  const p = s.teile.find(x => x.id === id); if (!p) return '?';
  return p.name || (TEILTYPEN.find(t => t[0] === p.typ) || ['', 'Teil'])[1].toUpperCase();
}
songs.forEach(ablaufBereinigen);

/* Wiederholungen innerhalb eines Teils (z. B. nur die ersten Takte 7x) für die Ablauf-Liste: „T. 1: 7x“ */
function innereWdh(s, kopfId) {
  const g = gruppenKoepfe(s).find(x => x.kopf.id === kopfId); if (!g) return '';
  let takt = 1; const r = [];
  g.idx.forEach(pi => {
    const p = s.teile[pi], n = p.takte.length;
    if (p.wdh) r.push(`T. ${n > 1 ? takt + '–' + (takt + n - 1) : takt}: ${p.wdh}`);
    takt += n;
  });
  return r.join(' · ');
}
function karteHTML(s, ed, hoehe) {
  const gruppen = gruppenKoepfe(s);
  const links = ed ? linksHTML(s, true) : '';    // Ansicht: wird beim Einpassen passend zur Spaltenbreite erzeugt
  const kacheln = s.ablauf.map((a, k) => {
    const p = s.teile.find(x => x.id === a.teil); if (!p) return '';
    const innen = innereWdh(s, a.teil);
    // Pause: an dieser Stelle spielt der Bass nicht – groß „PAUSE“, darunter klein der Teil (zur Orientierung)
    // Anzeige-Name: im Ablauf darf ein Teil anders heißen (z. B. Teil „A-TEIL“ erscheint als „VERSE“)
    const anzeige = a.name || teilName(s, a.teil);
    const name = a.pause ? 'PAUSE' : anzeige;
    const info = [a.pause ? anzeige : '', a.name ? 'Teil: ' + teilName(s, a.teil) : ''].filter(Boolean).join(' · ');
    const klein = [info ? `<i>${esc(info)}</i>` : '', innen ? esc(innen) : ''].filter(Boolean).join(' · ');
    return `<div class="kachel ${p.typ}${a.pause ? ' pause' : ''}${ed && abAuswahl === k ? ' gewaehlt' : ''}" data-ab="${k}"><span class="nr">${k + 1}</span><span class="n">${esc(name)}${klein ? `<small>${klein}</small>` : ''}</span>${a.wdh ? `<span class="w">${esc(a.wdh)}</span>` : ''}</div>`;
  }).join('') || `<div style="color:#888;font-size:13px">Noch leer</div>`;
  const kopf = `<div class="k-kopf" ${ed ? 'data-b="songdaten" style="cursor:pointer"' : ''}><div class="k-titel"><b>${esc(s.titel || 'Ohne Titel')}</b>${s.untertitel ? `<span class="preset">${esc(s.untertitel)}</span>` : ''}</div><span>${esc([s.interpret, s.tonart ? 'Tonart: ' + s.tonart : '', (s.taktZ || 4) + '/' + (s.taktN || 4), s.bpm ? 'ca. ' + s.bpm + ' BPM' : ''].filter(Boolean).join('  |  '))}</span></div>`;
  let werkzeug = '';
  if (ed) {
    const i = abAuswahl, sel = i != null && s.ablauf[i];
    werkzeug = `<div class="ab-werkzeug">
      ${sel ? `<button class="btn" data-abw="links" ${i ? '' : 'disabled'} title="nach vorne">◀</button>
        <button class="btn" data-abw="rechts" ${i < s.ablauf.length - 1 ? '' : 'disabled'} title="nach hinten">▶</button>
        <button class="btn" data-abw="name" title="Anzeige-Name im Ablauf">Name</button>
        <button class="btn" data-abw="wdh">Wdh.</button>
        <button class="btn ${s.ablauf[i].pause ? 'an' : ''}" data-abw="pause" title="An dieser Stelle nicht spielen">Pause</button>
        <button class="btn" data-abw="teil">✎ Teil</button>
        <button class="btn gefahr" data-abw="weg" title="Eintrag entfernen">✕</button>` : `<span class="lbl" style="margin-top:0">Eintrag antippen zum Verschieben, Umbenennen, Wiederholen, Pausieren oder Entfernen.</span>`}
      <span class="lbl">Teil anhängen${sel ? ' (hinter der Auswahl)' : ''}:</span>
      ${gruppen.map(g => `<button class="btn chip ${g.kopf.typ}" data-abw="neu" data-id="${g.kopf.id}">${esc(teilName(s, g.kopf.id))}</button>`).join('')}
    </div>`;
  }
  const plus = ed ? `<div class="teil-plus"><button class="btn primaer" data-b="teilneu">＋ Teil hinzufügen</button>
      <button class="btn" data-b="fusszeile">Fußzeile bearbeiten</button>
      <button class="btn" data-b="allemal2">Alle Takte ×2</button>
      <button class="btn" data-b="allehalb">Alle Takte ½</button></div>` : '';
  return `<div class="karte ${ed ? 'bearbeiten' : 'fit'}" ${hoehe ? `style="height:${hoehe}px;width:100%;padding-top:40px"` : ''}>${ed ? '' : kopf}
    <div class="k-links">${ed ? kopf : ''}<div class="k-innen blatt">${links}${plus}${fussHTML(s)}</div></div>
    <div class="k-rechts"><h3>Ablauf</h3><div class="kacheln">${kacheln}</div>${werkzeug}</div></div>${ed ? '' : '<div class="hochkant-hinweis">Am besten im Querformat</div>'}`;
}
/* Teil ohne Noten (nur im Ablauf, z. B. Pause): links nur im Bearbeiten-Modus als schmale Zeile */
function nurAblaufHTML(s, g) {
  const pi = g.idx[0], p = s.teile[pi];
  return `<div class="gruppe" data-g="${p.id}"><section class="teil ${p.typ} nur-ablauf"><div class="name">${esc(teilName(s, p.id))}
      <div class="teil-werkzeug">
        <button class="btn" data-b="teil" data-pi="${pi}" title="Teil bearbeiten">✎</button>
        <button class="btn" data-b="hoch" data-pi="${pi}" ${pi ? '' : 'disabled'} title="nach oben">↑</button>
        <button class="btn" data-b="runter" data-pi="${pi}" ${pi < s.teile.length - 1 ? '' : 'disabled'} title="nach unten">↓</button>
        <button class="btn gefahr" data-b="teildel" data-pi="${pi}" title="Teil löschen">✕</button>
      </div></div><div class="raster"><div class="nur-hinweis">Ohne Noten – steht nur im Ablauf</div></div></section></div>`;
}
function linksHTML(s, ed, W) {
  const G0 = G; if (!ed) G = Object.assign({}, G_KOMPAKT, W ? { W } : {});
  // Ansicht/Play: links nur Akkorde und Rhythmus – Wiederholungen stehen im Ablauf
  const teil = pi => ed ? s.teile[pi] : Object.assign({}, s.teile[pi], { wdh: '', klammer: false });
  const h = gruppenKoepfe(s).map(g => g.kopf.nurAblauf ? (ed ? nurAblaufHTML(s, g) : '') : `<div class="gruppe${!ed && markiert === g.kopf.id ? ' markiert' : ''}" data-g="${g.kopf.id}">${g.idx.map(pi => teilHTML(s, teil(pi), pi, ed)).join('')}</div>`).join('');
  G = G0;
  return h;
}
/* Ansicht: Teile so groß wie möglich einpassen. Die Rhythmus-Zeilen behalten ihre Höhe, auch wenn die
   Kästchen breiter werden (die Noten rücken nur auseinander). So bestimmt die Zeilenzahl die Größe,
   und die Breite wird über Spaltenzahl und Spaltenbreite ausgefüllt. */
function einpassen(K, s) {
  if (!K) return;
  const box = K.querySelector('.k-links'), inn = K.querySelector('.k-innen');
  // Die Teil-Namen stehen über dem Teil statt links daneben – das spart Breite
  const fuss = fussHTML(s), GAP = 22, MAX = 1150, BH = box.clientWidth, HH = box.clientHeight;
  const rand = () => 8;                                       // Breite neben den vier Takten
  const rhythmusW = (BW, sp) => Math.max(96, (BW - rand(sp)) / 4 * 32 / 33);   // Rhythmus-Höhe bleibt ca. 33 px
  const setze = (sp, BW) => {
    inn.classList.add('namen-oben');
    inn.innerHTML = linksHTML(s, false, rhythmusW(BW, sp)) + fuss; inn.style.columnCount = sp;
    inn.style.width = (sp * BW + (sp - 1) * GAP) + 'px'; inn.style.transform = '';
  };
  let best = null;
  for (const sp of [1, 2, 3]) {
    const MIN = sp > 1 ? 400 : 520;
    setze(sp, 640);
    let sc = Math.min(HH / inn.scrollHeight, 1.6);
    let BW = (BH / sc - (sp - 1) * GAP) / sp;
    if (BW < MIN) { BW = MIN; sc = Math.min(sc, BH / (sp * MIN + (sp - 1) * GAP)); }
    BW = Math.min(BW, MAX);
    if (!best || sc > best.sc * 1.25) best = { sp, BW, sc };   // mehr Spalten nur, wenn es deutlich größer wird
  }
  setze(best.sp, best.BW);
  let sc = Math.min(best.sc, HH / inn.scrollHeight, BH / inn.offsetWidth);
  // Spalten nach dem Umbruch unterschiedlich hoch? Breite anpassen, damit die Seite gefüllt wird
  for (let k = 0; k < 3 && best.BW > (best.sp > 1 ? 400 : 520); k++) {
    const BW2 = Math.max(best.sp > 1 ? 400 : 520, (BH / Math.min(HH / inn.scrollHeight, 1.6) - (best.sp - 1) * GAP) / best.sp);
    if (BW2 >= best.BW - 2) break;
    best.BW = BW2; setze(best.sp, best.BW);
    sc = Math.min(1.6, HH / inn.scrollHeight, BH / inn.offsetWidth);
  }
  inn.style.transform = `scale(${sc.toFixed(4)})`;
  const re = K.querySelector('.k-rechts'), kc = re.querySelector('.kacheln');
  let f = 1; kc.style.zoom = 1;
  while (re.scrollHeight > re.clientHeight + 1 && f > 0.4) { f -= 0.05; kc.style.zoom = f; }
  K.dataset.spalten = best.sp; K.dataset.massstab = sc.toFixed(2); K.dataset.breite = Math.round(best.BW);
}
function zeichneBlatt() {
  const s = song(); if (!s) return;
  ablaufBereinigen(s);
  const M = $('#ansicht');
  if (abAuswahl != null && abAuswahl >= s.ablauf.length) abAuswahl = null;
  if (bearbeiten) {
    const y = window.scrollY;
    document.documentElement.style.setProperty('--leiste-h', $('#topbar').offsetHeight + 'px');
    M.innerHTML = karteHTML(s, true);
    window.scrollTo(0, y);
  } else {
    M.innerHTML = karteHTML(s, false, Math.max(200, window.innerHeight - $('#topbar').offsetHeight));
    einpassen(M.querySelector('.karte'), s);
  }
}

$('#ansicht').addEventListener('click', ev => {
  const s = song(); if (!s) return;
  const b = ev.target.closest('[data-b]');
  if (b) { if (!b.disabled) blattAktion(b.dataset.b, +b.dataset.pi); return; }
  const w = ev.target.closest('[data-abw]');
  if (w) { if (!w.disabled) ablaufAktion(w.dataset.abw, w.dataset.id); return; }
  const k = ev.target.closest('.kachel');
  if (k) {
    const i = +k.dataset.ab;
    if (bearbeiten) { abAuswahl = abAuswahl === i ? null : i; zeichneBlatt(); }
    else { const id = s.ablauf[i].teil; markiert = markiert === id ? null : id; zeichneBlatt(); }
    return;
  }
  if (!bearbeiten) { if (markiert) { markiert = null; zeichneBlatt(); } return; }
  const t = ev.target.closest('.takt[data-bi]');
  if (t) oeffneEditor(+t.dataset.pi, +t.dataset.bi);
});

function ablaufAktion(a, id) {
  const s = song(), i = abAuswahl;
  if (a === 'neu') return aendern(() => { const pos = i == null ? s.ablauf.length : i + 1; s.ablauf.splice(pos, 0, { teil: id, wdh: '' }); abAuswahl = i == null ? null : pos; });
  if (i == null || !s.ablauf[i]) return;
  if (a === 'links' && i > 0) return aendern(() => { const x = s.ablauf.splice(i, 1)[0]; s.ablauf.splice(i - 1, 0, x); abAuswahl = i - 1; });
  if (a === 'rechts' && i < s.ablauf.length - 1) return aendern(() => { const x = s.ablauf.splice(i, 1)[0]; s.ablauf.splice(i + 1, 0, x); abAuswahl = i + 1; });
  if (a === 'weg') return aendern(() => { s.ablauf.splice(i, 1); abAuswahl = null; });
  if (a === 'name') return formular('Anzeige-Name im Ablauf', [{ k: 'name', l: `Name für diesen Eintrag (leer = Name des Teils „${teilName(s, s.ablauf[i].teil)}“)`, v: s.ablauf[i].name || '', ph: 'z. B. VERSE 2' }], w => aendern(() => { const n = w.name.trim(); if (n) s.ablauf[i].name = n; else delete s.ablauf[i].name; }));
  if (a === 'pause') return aendern(() => { if (s.ablauf[i].pause) delete s.ablauf[i].pause; else s.ablauf[i].pause = true; });
  if (a === 'wdh') return formular('Wiederholung im Ablauf', [{ k: 'wdh', l: 'z. B. 2x (leer = keine)', v: s.ablauf[i].wdh || '' }], w => aendern(() => { s.ablauf[i].wdh = w.wdh.trim(); }));
  if (a === 'teil') { const pi = s.teile.findIndex(p => p.id === s.ablauf[i].teil); if (pi >= 0) teilDialog(pi); }
}

function neuerTakt(akkord) { return { akkord: akkord || '', events: [] }; }

/* Takte verdoppeln: aus jedem Takt werden zwei; der zweite bekommt den Akkord, aber keinen Rhythmus.
   Stehen zwei Akkorde in einem Takt („C C/B“), bekommt jeder seinen eigenen Takt. */
function verdoppeln(p) {
  const neu = [];
  p.takte.forEach(t => {
    if (t.leer) { neu.push(t); neu.push({ akkord: '', events: [], leer: true }); return; }
    const ak = (t.akkord || '').trim().split(/\s+/).filter(Boolean);
    if (ak.length >= 2) {
      const k = Math.ceil(ak.length / 2);
      t.akkord = ak.slice(0, k).join(' ');
      neu.push(t); neu.push(neuerTakt(ak.slice(k).join(' ')));
    } else { neu.push(t); neu.push(neuerTakt(t.akkord)); }
  });
  p.takte = neu;
}
/* Je zwei Takte zusammenfassen: gleiche Akkorde bleiben einer, verschiedene werden „A B“ */
function halbieren(p) {
  const neu = [];
  for (let i = 0; i < p.takte.length; i += 2) {
    const a = p.takte[i], b = p.takte[i + 1];
    if (!b) { neu.push(a); continue; }
    if (a.leer && b.leer) { neu.push({ akkord: '', events: [], leer: true }); continue; }
    const ka = (a.akkord || '').trim(), kb = (b.akkord || '').trim();
    const letzter = ka.split(/\s+/).pop();
    neu.push(neuerTakt(!kb || kb === ka || kb === letzter ? ka : (ka ? ka + ' ' + kb : kb)));
  }
  p.takte = neu;
}

function blattAktion(a, pi) {
  const s = song();
  if (a === 'songdaten') return songDatenDialog();
  if (a === 'teil') return teilDialog(pi);
  if (a === 'teilneu') return teilDialog(null);
  if (a === 'fusszeile') return formular('Fußzeile', [{ k: 'fusszeile', l: 'Text (jede Zeile ein Absatz)', t: 'textarea', v: s.fusszeile || '' }],
    w => aendern(() => { s.fusszeile = w.fusszeile; }));
  if (a === 'hoch' || a === 'runter') {
    const z = a === 'hoch' ? pi - 1 : pi + 1;
    schliesseEditor();
    return aendern(() => { const t = s.teile.splice(pi, 1)[0]; s.teile.splice(z, 0, t); });
  }
  if (a === 'teildup') { schliesseEditor(); return aendern(() => { const t = kopie(s.teile[pi]); t.id = uid(); s.teile.splice(pi + 1, 0, t); }); }
  if (a === 'teildel') {
    if (!confirm(`Teil „${s.teile[pi].name}“ löschen?`)) return;
    schliesseEditor(); return aendern(() => { s.teile.splice(pi, 1); ablaufBereinigen(s); });
  }
  if (a === 'mal2' || a === 'allemal2') {
    const ziel = a === 'mal2' ? [s.teile[pi]] : s.teile;
    if (a === 'allemal2' && !confirm('Alle Takte im ganzen Song verdoppeln?')) return;
    schliesseEditor();
    return aendern(() => ziel.forEach(verdoppeln));
  }
  if (a === 'halb' || a === 'allehalb') {
    const ziel = a === 'halb' ? [s.teile[pi]] : s.teile;
    const mitRhythmus = ziel.some(p => p.takte.some(t => (t.events || []).length));
    if (!confirm((a === 'halb' ? 'Je zwei Takte dieses Teils' : 'Je zwei Takte im ganzen Song') + ' zu einem zusammenfassen?'
      + (mitRhythmus ? '\n\nAchtung: Eingetragener Rhythmus geht dabei verloren.' : ''))) return;
    schliesseEditor();
    return aendern(() => ziel.forEach(halbieren));
  }
  if (a === 'taktplus') return aendern(() => s.teile[pi].takte.push(neuerTakt()));
  if (a === 'zeileplus') return aendern(() => { for (let i = 0; i < 4; i++) s.teile[pi].takte.push(neuerTakt()); });
}

