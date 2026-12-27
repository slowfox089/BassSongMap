'use strict';
/* ---------- Takt-Editor ---------- */
function aktTakt() { const s = song(); return auswahl && s.teile[auswahl.pi] && s.teile[auswahl.pi].takte[auswahl.bi]; }
function oeffneEditor(pi, bi) {
  auswahl = { pi, bi, ei: null };
  const t = aktTakt(); if (t && t.events && t.events.length) auswahl.ei = t.events.length - 1;
  $('#editor').classList.remove('hidden');
  zeichneEditor(); zeichneBlatt();
  requestAnimationFrame(() => {
    document.body.style.paddingBottom = $('#editor').offsetHeight + 20 + 'px';
    document.body.classList.add('mit-editor');
    const el = document.querySelector('.takt.gewaehlt');
    if (el) {
      const r = el.getBoundingClientRect(), frei = window.innerHeight - $('#editor').offsetHeight;
      if (r.bottom > frei - 10 || r.top < 60) window.scrollBy(0, r.top - Math.max(70, frei / 2 - r.height));
    }
  });
}
function schliesseEditor() {
  auswahl = null; $('#editor').classList.add('hidden');
  document.body.style.paddingBottom = ''; document.body.classList.remove('mit-editor');
  if (song()) zeichneBlatt();
}
function alleTakte() { const r = []; song().teile.forEach((p, pi) => p.takte.forEach((t, bi) => r.push([pi, bi]))); return r; }

function zeichneEditor() {
  const s = song(), t = aktTakt(); if (!t) return schliesseEditor();
  const p = s.teile[auswahl.pi];
  const A = anordnung(t, s);
  const ev = t.events || (t.events = []);
  if (auswahl.ei != null && auswahl.ei >= ev.length) auswahl.ei = ev.length ? ev.length - 1 : null;
  const e = auswahl.ei != null ? ev[auswahl.ei] : null;
  const nachEv = e ? ev[auswahl.ei + 1] : null;
  const legMoeglich = !!(e && !e.rest && nachEv && !nachEv.rest);
  let status, kl;
  if (t.leer) { status = 'Platzhalter-Takt (leeres Kästchen)'; kl = 'frei'; }
  else if (Math.abs(A.summe - A.kap) < 0.01) { status = 'Takt voll ✓'; kl = 'ok'; }
  else if (A.summe < A.kap) { status = 'noch ' + schlaegeText(A.kap - A.summe, s) + ' frei'; kl = 'frei'; }
  else { status = 'zu lang um ' + schlaegeText(A.summe - A.kap, s); kl = 'zuviel'; }
  const akkorde = [...new Set(s.teile.flatMap(x => x.takte.map(y => (y.akkord || '').trim())).filter(Boolean))].slice(0, 14);
  const vor = p.takte[auswahl.bi - 1];
  const rein = !!(vor && vor.events && vor.events.length && vor.events[vor.events.length - 1].tie);
  const alle = alleTakte(), pos = alle.findIndex(x => x[0] === auswahl.pi && x[1] === auswahl.bi);

  const E = $('#editor');
  const fokus = document.activeElement && document.activeElement.id === 'edAkkord';
  E.innerHTML = `
    <div class="ed-kopf">
      <button class="btn" data-e="vor" ${pos > 0 ? '' : 'disabled'}>◀</button>
      <button class="btn" data-e="undo" ${undo.length ? '' : 'disabled'}>↶</button>
      <span class="ed-titel">${esc(p.name)} · Takt ${auswahl.bi + 1}</span>
      <button class="btn" data-e="nach" ${pos < alle.length - 1 ? '' : 'disabled'}>▶</button>
      <button class="btn primaer" data-e="zu">Fertig</button>
    </div>
    <div class="ed-zeile"><span class="lbl">Akkord</span>
      <input type="text" id="edAkkord" value="${esc(t.akkord || '')}" autocomplete="off" autocapitalize="characters" spellcheck="false">
      ${akkorde.map(a => `<button class="chip" data-e="chip" data-v="${esc(a)}">${esc(a)}</button>`).join('')}
    </div>
    <div class="ed-vorschau" id="edVorschau">${rhythmusSVG(t, s, { toene: true, sel: auswahl.ei, tippen: true, bogenRein: rein })}</div>
    <div class="ed-status ${kl}">${status}${e ? ` · ausgewählt: ${e.rest ? 'Pause' : 'Note'} ${WERTNAME[e.dur]}${e.dot ? ' punktiert' : ''}${e.triplet ? ' (Triole)' : ''}${e.dead ? ', Dead Note' : ''}${e.stacc ? ', staccato' : ''}${e.leg ? ', ' + { h: 'Hammer-on', p: 'Pull-off', s: 'Slide' }[e.leg] + ' zur nächsten' : ''}${e.note ? ' – ' + esc(e.note) : ''}` : ''}</div>

    <div class="ed-zeile"><span class="lbl">Notenwert</span>
      <span class="seg"><button data-e="modus" data-v="neu" class="${edModus === 'neu' ? 'an' : ''}">Einfügen</button><button data-e="modus" data-v="aendern" class="${edModus === 'aendern' ? 'an' : ''}">Auswahl ändern</button></span>
    </div>
    <div class="ed-zeile"><span class="lbl">Note</span>${WERTE.map(d => `<button class="btn wert" data-e="wert" data-d="${d}" title="${WERTNAME[d]}">${wertIcon(d, false)}</button>`).join('')}</div>
    <div class="ed-zeile"><span class="lbl">Pause</span>${WERTE.map(d => `<button class="btn wert" data-e="pause" data-d="${d}" title="${WERTNAME[d]}-Pause">${wertIcon(d, true)}</button>`).join('')}</div>
    <div class="ed-zeile"><span class="lbl">Auswahl</span>
      <button class="btn ${e && e.dot ? 'an' : ''}" data-e="punkt" ${e ? '' : 'disabled'}>• Punkt</button>
      <button class="btn ${e && e.triplet ? 'an' : ''}" data-e="triole" ${e ? '' : 'disabled'}>3 Triole</button>
      <button class="btn ${e && e.tie ? 'an' : ''}" data-e="bogen" ${e && !e.rest ? '' : 'disabled'}>‿ Haltebogen</button>
      <button class="btn" data-e="np" ${e ? '' : 'disabled'}>Note ↔ Pause</button>
      <button class="btn gefahr" data-e="loeschen" ${e ? '' : 'disabled'}>⌫ Löschen</button>
    </div>
    <div class="ed-zeile"><span class="lbl">Technik</span>
      <button class="btn ${e && (e.leg === 'h' || e.leg === 'p') ? 'an' : ''}" data-e="hp" ${legMoeglich ? '' : 'disabled'} title="Hammer-on / Pull-off zur nächsten Note">⌒ H/P</button>
      <button class="btn ${e && e.leg === 's' ? 'an' : ''}" data-e="slide" ${legMoeglich ? '' : 'disabled'} title="Slide zur nächsten Note">╱ Slide</button>
      <button class="btn ${e && e.dead ? 'an' : ''}" data-e="dead" ${e && !e.rest ? '' : 'disabled'} title="Abgedämpfte Note">✕ Dead Note</button>
      <button class="btn ${e && e.stacc ? 'an' : ''}" data-e="stacc" ${e && !e.rest ? '' : 'disabled'} title="Kurz gespielt">· Staccato</button>
    </div>
    <div class="ed-zeile"><span class="lbl">Ton</span>
      ${['E', 'F', 'G', 'A', 'B', 'C', 'D'].map(n => `<button class="btn ton" data-e="ton" data-v="${n}" ${e && !e.rest ? '' : 'disabled'}>${n}</button>`).join('')}
      <button class="btn ton" data-e="vz" data-v="#" ${e && !e.rest ? '' : 'disabled'}>♯</button>
      <button class="btn ton" data-e="vz" data-v="b" ${e && !e.rest ? '' : 'disabled'}>♭</button>
      <button class="btn ton ${e && /(^|[^'])'$/.test(e.note || '') ? 'an' : ''}" data-e="okt" data-v="1" ${e && !e.rest && e.note ? '' : 'disabled'} title="Eine Oktave höher">'</button>
      <button class="btn ton ${e && /''$/.test(e.note || '') ? 'an' : ''}" data-e="okt" data-v="2" ${e && !e.rest && e.note ? '' : 'disabled'} title="Zwei Oktaven höher">''</button>
      <button class="btn" data-e="gt" ${e && !e.rest ? '' : 'disabled'}>Grundton</button>
      <button class="btn" data-e="tonweg" ${e && e.note ? '' : 'disabled'}>Ton ✕</button>
    </div>
    <div class="ed-zeile"><span class="lbl">Takt</span>
      <button class="btn" data-e="fuellen">Grundton-Achtel</button>
      <button class="btn" data-e="fuellen4">Grundton-Viertel</button>
      <button class="btn" data-e="leeren">Leeren</button>
      <button class="btn" data-e="kopieren">Kopieren</button>
      <button class="btn" data-e="einfuegen" ${zwischenablage ? '' : 'disabled'}>Einfügen</button>
      <button class="btn ${t.leer ? 'an' : ''}" data-e="platzhalter">Platzhalter</button>
      <button class="btn" data-e="taktdavor">＋ Takt davor</button>
      <button class="btn" data-e="taktdanach">＋ Takt danach</button>
      <button class="btn gefahr" data-e="taktweg">Takt löschen</button>
    </div>`;
  const inp = $('#edAkkord');
  inp.addEventListener('focus', () => merken());
  inp.addEventListener('input', () => { aktTakt().akkord = inp.value; song().geaendert = Date.now(); speichern(); zeichneBlatt(); });
  inp.addEventListener('keydown', k => { if (k.key === 'Enter') inp.blur(); });
  if (fokus) { inp.focus(); }
}

$('#editor').addEventListener('click', ev => {
  const s = song(), t = aktTakt(); if (!t) return;
  const hit = ev.target.closest('.hit');
  if (hit) { auswahl.ei = +hit.dataset.ei; zeichneEditor(); return; }
  if (ev.target.closest('#edVorschau')) { auswahl.ei = null; zeichneEditor(); return; }
  const b = ev.target.closest('[data-e]'); if (!b || b.disabled) return;
  const a = b.dataset.e, ev_ = t.events || (t.events = []);
  const e = auswahl.ei != null ? ev_[auswahl.ei] : null;
  const p = s.teile[auswahl.pi];

  switch (a) {
    case 'zu': return schliesseEditor();
    case 'undo': return rueckgaengig();
    case 'vor': case 'nach': {
      const alle = alleTakte(), pos = alle.findIndex(x => x[0] === auswahl.pi && x[1] === auswahl.bi);
      const z = alle[pos + (a === 'vor' ? -1 : 1)]; if (z) oeffneEditor(z[0], z[1]); return;
    }
    case 'chip': return aendern(() => { t.akkord = b.dataset.v; });
    case 'modus': edModus = b.dataset.v; return zeichneEditor();
    case 'wert': case 'pause': {
      const d = +b.dataset.d, pause = a === 'pause';
      if (edModus === 'aendern' && e) return aendern(() => { e.dur = d; e.rest = pause; if (pause) { e.tie = false; } });
      return aendern(() => {
        t.leer = false;
        const idx = auswahl.ei == null ? ev_.length : auswahl.ei + 1;
        // Triole fortsetzen, wenn die vorherige Triolengruppe noch nicht voll ist
        const A = anordnung(t, s);
        const tg = triolenGruppen(ev_, A.ticks).find(g => g.idx[g.idx.length - 1] === idx - 1 && !g.voll);
        let ton = '';
        if (!pause) { for (let i = idx - 1; i >= 0; i--) if (!ev_[i].rest && ev_[i].note) { ton = ev_[i].note; break; } }
        ev_.splice(idx, 0, { dur: d, dot: false, triplet: !!tg, rest: pause, tie: false, note: ton });
        auswahl.ei = idx;
      });
    }
    case 'punkt': return aendern(() => { e.dot = !e.dot; });
    case 'triole': return aendern(() => { e.triplet = !e.triplet; });
    case 'bogen': return aendern(() => { e.tie = !e.tie; if (e.tie) delete e.leg; });
    case 'np': return aendern(() => { e.rest = !e.rest; if (e.rest) { e.tie = false; delete e.leg; delete e.dead; delete e.stacc; } });
    case 'hp': return aendern(() => {
      // Ist die nächste Note höher: Hammer-on, tiefer: Pull-off. Ohne Töne: H → P → aus
      const a = tonHoehe(e.note), z = tonHoehe((ev_[auswahl.ei + 1] || {}).note);
      if (a != null && z != null && a !== z) { if (e.leg === 'h' || e.leg === 'p') delete e.leg; else e.leg = z > a ? 'h' : 'p'; }
      else e.leg = e.leg === 'h' ? 'p' : e.leg === 'p' ? undefined : 'h';
      if (!e.leg) delete e.leg; else e.tie = false;
    });
    case 'slide': return aendern(() => { if (e.leg === 's') delete e.leg; else { e.leg = 's'; e.tie = false; } });
    case 'dead': return aendern(() => { e.dead = !e.dead; if (!e.dead) delete e.dead; });
    case 'stacc': return aendern(() => { e.stacc = !e.stacc; if (!e.stacc) delete e.stacc; });
    case 'loeschen': return aendern(() => { ev_.splice(auswahl.ei, 1); auswahl.ei = auswahl.ei > 0 ? auswahl.ei - 1 : (ev_.length ? 0 : null); });
    case 'ton': return aendern(() => { e.note = b.dataset.v; });
    case 'vz': return aendern(() => {
      const m = (e.note || '').match(/^([A-H])([#b]?)(.*)$/); if (!m) return;
      e.note = m[1] + (m[2] === b.dataset.v ? '' : b.dataset.v) + m[3];
    });
    case 'okt': return aendern(() => {        // ' = eine Oktave höher, '' = zwei; nochmal tippen = zurück
      if (!e.note) return;
      const basis = e.note.replace(/'+$/, ''), jetzt = e.note.length - basis.length, soll = +b.dataset.v;
      e.note = basis + "'".repeat(jetzt === soll ? 0 : soll);
    });
    case 'gt': return aendern(() => {
      const A = anordnung(t, s); e.note = grundton(t.akkord, A.starts[auswahl.ei] / A.kap) || e.note;
    });
    case 'tonweg': return aendern(() => { e.note = ''; });
    case 'fuellen': case 'fuellen4': {
      const d = a === 'fuellen' ? 8 : 4;
      if (ev_.length && !confirm('Vorhandenen Rhythmus in diesem Takt ersetzen?')) return;
      return aendern(() => {
        const kap = taktKap(s), n = Math.round(kap / (TPW / d));
        t.leer = false;
        t.events = Array.from({ length: n }, (_, i) => ({ dur: d, dot: false, triplet: false, rest: false, tie: false, note: grundton(t.akkord, i / n) }));
        auswahl.ei = n - 1;
      });
    }
    case 'leeren': return aendern(() => { t.events = []; auswahl.ei = null; });
    case 'kopieren': zwischenablage = kopie(t); delete zwischenablage.leer; meldung('Takt kopiert'); return zeichneEditor();
    case 'einfuegen': return aendern(() => { t.akkord = zwischenablage.akkord; t.events = kopie(zwischenablage.events || []); t.leer = false; auswahl.ei = t.events.length ? t.events.length - 1 : null; });
    case 'platzhalter': return aendern(() => { t.leer = !t.leer; });
    case 'taktdavor': return aendern(() => { p.takte.splice(auswahl.bi, 0, neuerTakt(t.akkord)); auswahl.ei = null; });   // neuer Takt rückt an die Stelle und ist ausgewählt
    case 'taktdanach': return aendern(() => { p.takte.splice(auswahl.bi + 1, 0, neuerTakt(t.akkord)); auswahl.bi++; auswahl.ei = null; });
    case 'taktweg':
      if (p.takte.length <= 1) { meldung('Ein Teil braucht mindestens einen Takt'); return; }
      return aendern(() => { p.takte.splice(auswahl.bi, 1); auswahl.bi = Math.min(auswahl.bi, p.takte.length - 1); auswahl.ei = null; });
  }
});

/* ---------- Dialoge ---------- */
function formular(titel, felder, ok, extra, abbruch) {
  const hg = document.createElement('div'); hg.className = 'dlg-hg';
  const feld = f => {
    if (f.t === 'scroll') return `<div class="scroll">${f.f.map(feld).join('')}</div>`;
    if (f.t === 'cb') return `<label class="cb"><input type="checkbox" data-k="${f.k}" ${f.v ? 'checked' : ''}> ${esc(f.l)}</label>`;
    if (f.t === 'select') return `<label>${esc(f.l)}</label><select data-k="${f.k}">${f.o.map(o => `<option value="${esc(o[0])}" ${o[0] === f.v ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    if (f.t === 'textarea') return `<label>${esc(f.l)}</label><textarea data-k="${f.k}">${esc(f.v)}</textarea>`;
    return `<label>${esc(f.l)}</label><input type="${f.t === 'number' ? 'number' : 'text'}" data-k="${f.k}" value="${esc(f.v)}" ${f.ph ? `placeholder="${esc(f.ph)}"` : ''} ${f.t === 'number' ? 'inputmode="numeric"' : ''}>`;
  };
  const inhalt = felder.map(f => Array.isArray(f) ? `<div class="zwei">${f.map(x => `<div>${feld(x)}</div>`).join('')}</div>` : feld(f)).join('');
  hg.innerHTML = `<div class="dlg"><h3>${esc(titel)}</h3>${inhalt}
    <div class="knoepfe">${extra ? `<button class="btn gefahr" data-d="extra" style="margin-right:auto">${esc(extra.l)}</button>` : ''}
    <button class="btn" data-d="ab">Abbrechen</button><button class="btn primaer" data-d="ok">OK</button></div></div>`;
  document.body.appendChild(hg);
  const erstes = hg.querySelector('input[type=text]'); if (erstes && !('ontouchstart' in window)) erstes.focus();
  hg.addEventListener('click', ev => {
    const b = ev.target.closest('[data-d]');
    if (ev.target === hg || (b && b.dataset.d === 'ab')) { hg.remove(); if (abbruch) abbruch(); return; }
    if (b && b.dataset.d === 'extra') { hg.remove(); extra.f(); return; }
    if (b && b.dataset.d === 'ok') {
      const w = {}; hg.querySelectorAll('[data-k]').forEach(i => { w[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; });
      hg.remove(); ok(w);
    }
  });
}

function songFelder(s) {
  return [
    { k: 'titel', l: 'Titel', v: s.titel || '' },
    { k: 'interpret', l: 'Interpret', v: s.interpret || '' },
    { k: 'untertitel', l: 'Zusatz (z. B. „Leadsheet Bass“)', v: s.untertitel || '' },
    [{ k: 'tonart', l: 'Tonart', v: s.tonart || '', ph: 'z. B. A-Dur' }, { k: 'bpm', l: 'BPM (ca.)', t: 'number', v: s.bpm || '' }],
    [{ k: 'taktZ', l: 'Takt: Schläge', t: 'number', v: s.taktZ || 4 }, { k: 'taktN', l: 'Notenwert', t: 'select', v: String(s.taktN || 4), o: [['4', '4 (Viertel)'], ['8', '8 (Achtel)'], ['2', '2 (Halbe)']] }]
  ];
}
function songUebernehmen(s, w) {
  s.titel = w.titel.trim(); s.interpret = w.interpret.trim(); s.untertitel = w.untertitel.trim();
  s.tonart = w.tonart.trim(); s.bpm = w.bpm ? +w.bpm : '';
  s.taktZ = Math.max(1, Math.min(16, +w.taktZ || 4)); s.taktN = +w.taktN || 4;
}
function neuerSong() {
  const s = { id: uid(), titel: '', interpret: '', untertitel: 'Leadsheet Bass', tonart: '', bpm: '', taktZ: 4, taktN: 4, teile: [], ablauf: [], fusszeile: '', geaendert: Date.now() };
  formular('Neuer Song', songFelder(s), w => {
    songUebernehmen(s, w);
    const p = { id: uid(), typ: 'intro', name: 'INTRO', hinweis: '', wdh: '', klammer: false, fortsetzung: false, takte: [neuerTakt(), neuerTakt(), neuerTakt(), neuerTakt()] };
    s.teile.push(p); s.ablauf.push({ teil: p.id, wdh: '' });
    songs.push(s); speichern(); aktId = s.id; herkunft = null; bearbeiten = true; undo = []; zeige();
  });
}
function songDatenDialog() {
  const s = song();
  formular('Song-Daten', songFelder(s), w => aendern(() => songUebernehmen(s, w)));
}
function teilDialog(pi) {
  const s = song(), neu = pi == null;
  const p = neu ? { id: uid(), typ: 'strophe', name: '', hinweis: '', hinweisRot: false, wdh: '', klammer: false, fortsetzung: false, takte: [] } : s.teile[pi];
  const felder = [
    { k: 'typ', l: 'Art (Farbe)', t: 'select', v: p.typ, o: TEILTYPEN },
    { k: 'name', l: 'Name (darf leer bleiben, z. B. bei einer Fortsetzung)', v: p.name, ph: 'z. B. VERSE oder A-TEIL' },
    { k: 'nurAblauf', l: 'Ohne Noten – nur im Ablauf (z. B. Pause, Gitarrensolo), links nicht angezeigt', t: 'cb', v: !!p.nurAblauf },
    { k: 'hinweis', l: 'Hinweis (klein unter dem Namen)', v: p.hinweis || '' },
    { k: 'hinweisRot', l: 'Hinweis rot (unsicher)', t: 'cb', v: p.hinweisRot },
    { k: 'wdh', l: 'Wiederholung (z. B. 2x, leer = keine)', v: p.wdh || '' },
    { k: 'klammer', l: 'Wiederholungszeichen ( :  : ) anzeigen', t: 'cb', v: p.klammer },
    { k: 'fortsetzung', l: 'Fortsetzung des vorigen Teils (enger Abstand)', t: 'cb', v: p.fortsetzung }
  ];
  if (neu) felder.push({ k: 'anzahl', l: 'Anzahl Takte', t: 'number', v: 4 });
  formular(neu ? 'Neuer Teil' : 'Teil bearbeiten', felder, w => aendern(() => {
    p.typ = w.typ;
    // Leerer Name ist erlaubt; nur ein neuer, eigenständiger Teil bekommt automatisch den Namen seiner Art
    p.name = w.name.trim() || (neu && !w.fortsetzung ? (TEILTYPEN.find(x => x[0] === w.typ)[1]).toUpperCase() : '');
    p.hinweis = w.hinweis.trim(); p.hinweisRot = w.hinweisRot; p.wdh = w.wdh.trim(); p.klammer = w.klammer; p.fortsetzung = w.fortsetzung && !w.nurAblauf;
    if (w.nurAblauf) p.nurAblauf = true; else { delete p.nurAblauf; if (!neu && !p.takte.length) for (let i = 0; i < 4; i++) p.takte.push(neuerTakt()); }
    if (neu) { const n = p.nurAblauf ? 0 : Math.max(1, Math.min(64, +w.anzahl || 4)); for (let i = 0; i < n; i++) p.takte.push(neuerTakt()); s.teile.push(p); if (!p.fortsetzung) (s.ablauf || (s.ablauf = [])).push({ teil: p.id, wdh: '' }); }
    ablaufBereinigen(s);
  }));
}

/* ---------- Export / Import ---------- */
function dateiname(t) { return (t || 'Song').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '_') || 'Song'; }
async function exportieren(liste, pls, name) {
  const text = JSON.stringify({ app: 'BassSongMap', version: 1, songs: liste, playlists: pls || [] }, null, 1);
  const blob = new Blob([text], { type: 'application/json' });
  try {
    const f = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

$('#datei').addEventListener('change', async ev => {
  const dateien = [...ev.target.files]; ev.target.value = '';
  const summe = { neu: 0, npl: 0, zus: 0, fehler: 0 };
  for (const f of dateien) {
    try { const r = uebernehmen(ausJSON(await f.text())); summe.neu += r.neu; summe.npl += r.npl; summe.zus += r.zus; }
    catch (e) { console.error(e); summe.fehler++; }
  }
  speichern(); plSpeichern(); zeige();
  importMeldung(summe);
});
function importMeldung(r) {
  meldung(`${r.neu} Song(s)` + (r.npl ? ` und ${r.npl} Playlist(s)` : '') + ' übernommen'
    + (r.zus ? ` · ${r.zus} gleiche Teile zusammengefasst` : '') + (r.fehler ? ` · ${r.fehler} Datei(en) nicht lesbar` : ''));
}
function ausJSON(text) {
  const d = JSON.parse(text);
  const liste = Array.isArray(d) ? d : (d.songs || [d]);
  const pls = Array.isArray(d) ? [] : (d.playlists || []);
  return {
    songs: liste.filter(s => s && Array.isArray(s.teile)).map(s => Object.assign({ id: uid() }, s)),
    playlists: pls.filter(p => p && Array.isArray(p.songIds)).map(p => ({ id: p.id || uid(), name: p.name || 'Playlist', songIds: p.songIds.slice() }))
  };
}
/* Song aus der Leadsheet-App umwandeln: Teile mit gleichem Namen (ohne Nummer, z. B. „Chorus 1“, „Chorus 2“)
   werden zu einem Teil zusammengefasst – es bleibt die erste Fassung. Die Reihenfolge wird zum Ablauf.
   Eine Wiederholung (2x), die für den ganzen Teil gilt, wandert in den Ablauf. */
function umwandeln(alt) {
  if (Array.isArray(alt.ablauf)) { const s = kopie(alt); ablaufBereinigen(s); return { s, zus: 0 }; }
  const s = kopie(alt); delete s.playAnsicht;
  s.teile.forEach(p => { if (!p.id) p.id = uid(); });
  const basis = p => String(p.name || '').replace(/\s*\d+\s*$/, '').trim();
  const behalten = {}, teile = [], ablauf = []; let zus = 0;
  gruppenKoepfe(s).forEach((g, gi) => {
    const kp = g.kopf, name = basis(kp), key = name ? name.toUpperCase() : '#' + gi;
    const allein = g.idx.length === 1, wdh = allein ? (kp.wdh || '') : '';
    if (behalten[key]) { ablauf.push({ teil: behalten[key], wdh }); zus++; return; }
    g.idx.forEach(pi => teile.push(s.teile[pi]));
    if (allein && kp.wdh) { kp.wdh = ''; kp.klammer = false; }
    kp.name = name; kp.fortsetzung = false;
    behalten[key] = kp.id; ablauf.push({ teil: kp.id, wdh });
  });
  s.teile = teile; s.ablauf = ablauf;
  return { s, zus };
}
function uebernehmen(d) {
  const r = { neu: 0, npl: 0, zus: 0 }, umbenannt = {};
  d.songs.forEach(alt => {
    const u = umwandeln(alt), s = u.s; r.zus += u.zus;
    const vorh = songs.findIndex(x => x.id === s.id);
    if (vorh >= 0) {
      if (confirm(`„${s.titel}“ ist schon vorhanden. Ersetzen? (Abbrechen = als Kopie anlegen)`)) { songs[vorh] = s; r.neu++; return; }
      const a = s.id; s.id = uid(); umbenannt[a] = s.id;
    }
    songs.push(s); r.neu++;
  });
  d.playlists.forEach(p => {
    p.songIds = p.songIds.map(id => umbenannt[id] || id);
    const v = playlists.findIndex(x => x.id === p.id);
    if (v >= 0) playlists[v] = p; else playlists.push(p);
    r.npl++;
  });
  return r;
}
/* Direkt aus der Leadsheet-App holen (klappt, wenn beide Apps im selben Browser laufen) */
function ausLeadsheetApp() {
  const alt = ladeJSON(LEADSHEET_SPEICHER, []), pls = ladeJSON('bla.playlists.v1', []);
  if (!Array.isArray(alt) || !alt.length) {
    alert('Hier sind keine Songs der Leadsheet-App zu finden.\n\nAuf dem iPad hat jede Home-Bildschirm-App ihren eigenen Speicher. So geht es trotzdem:\n1. In der Leadsheet-App „Alles sichern“ tippen und die Datei sichern.\n2. Hier „Importieren“ tippen und die Datei auswählen.');
    return;
  }
  const neu = alt.filter(s => !songs.some(x => x.id === s.id));
  if (!neu.length) { meldung('Alle Songs der Leadsheet-App sind schon da'); return; }
  if (!confirm(`${neu.length} Song(s) aus der Leadsheet-App übernehmen?\nGleiche Teile (z. B. Chorus 1/2/3) werden dabei zu einem Teil zusammengefasst.`)) return;
  const r = uebernehmen({ songs: neu, playlists: Array.isArray(pls) ? pls.filter(p => p && Array.isArray(p.songIds)).map(p => ({ id: p.id, name: p.name, songIds: p.songIds.slice() })) : [] });
  speichern(); plSpeichern(); zeige(); importMeldung(r);
}
/* ---------- Ansicht wechseln ---------- */
function zeige() {
  zeichneLeiste();
  if (song()) zeichneBlatt(); else if (plAktiv) zeichnePlaylist(); else zeichneBibliothek();
  window.scrollTo(0, 0);
}
zeige();

/* ---------- Play-Ansicht ---------- */
let leisteTimer = null, wachLock = null;

function starte(ids, i, plId) {
  ids = (ids || []).filter(id => songs.some(s => s.id === id));
  if (!ids.length) return;
  if (auswahl) schliesseEditor();
  play = { ids, i: Math.max(0, Math.min(i || 0, ids.length - 1)), plId: plId || null, seite: 0, seiten: 1 };
  $('#play').classList.remove('hidden');
  document.documentElement.style.overflow = 'hidden';
  tastenFokus();                              // sofort, solange der Tipp als Nutzeraktion gilt
  // Vollbild nur am Computer: Auf dem iPad sperrt der Vollbildmodus Tastatur-Eingaben (Pedale);
  // die Home-Bildschirm-App läuft dort ohnehin randlos.
  const el = document.documentElement, tablet = navigator.maxTouchPoints > 1 || 'ontouchstart' in window;
  try {
    const r = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!tablet && r && !(document.fullscreenElement || document.webkitFullscreenElement)) { const pr = r.call(el); if (pr && pr.catch) pr.catch(() => {}); }
  } catch (e) {}
  wachHalten();
  zeichnePlay();
  zeigeLeiste();
  tastenFokus();
}
function starteAusSong() {
  const s = song(); if (!s) return;
  const pl = herkunft && playlists.find(x => x.id === herkunft);
  if (pl && pl.songIds.includes(s.id)) starte(pl.songIds, pl.songIds.indexOf(s.id), pl.id);
  else starte([s.id], 0, null);
}
function beendePlay() {
  if (!play) return;
  const id = play.ids[play.i];
  play = null;
  tastenFokusWeg();
  clearTimeout(leisteTimer);
  $('#play').classList.add('hidden'); $('#playLeiste').classList.add('hidden'); $('#playFlaeche').innerHTML = ''; $('#playHinweis').textContent = '';
  document.documentElement.style.overflow = '';
  try {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
  } catch (e) {}
  if (wachLock) { wachLock.release().catch(() => {}); wachLock = null; }
  if (aktId) { aktId = id; zeige(); }      // aus der Song-Ansicht gestartet: zuletzt gespielten Song zeigen
}
async function wachHalten() {
  try { if ('wakeLock' in navigator) wachLock = await navigator.wakeLock.request('screen'); } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (play && document.visibilityState === 'visible') wachHalten(); });

/* Play: der ganze Song auf einer Seite; Blättern = nächster/voriger Song der Playlist */
function zeichnePlay() {
  if (!play) return;
  const s = songs.find(x => x.id === play.ids[play.i]); if (!s) return;
  ablaufBereinigen(s);
  const F = $('#playFlaeche');
  F.style.padding = '0'; F.style.paddingTop = '';
  F.innerHTML = karteHTML(s, false, F.clientHeight);
  const K = F.querySelector('.karte'); K.classList.add('im-play');
  einpassen(K, s);
  const naechster = play.i + 1 < play.ids.length ? songs.find(x => x.id === play.ids[play.i + 1]) : null;
  $('#playHinweis').textContent = naechster ? `Nächster Song: ${naechster.titel || 'Ohne Titel'} ▸` : '';
}
function playWeiter() { playWechsel(1); }
function playZurueck() { playWechsel(-1); }

function zeigeLeiste() {
  if (!play) return;
  const L = $('#playLeiste'); const s = songs.find(x => x.id === play.ids[play.i]);
  L.innerHTML = `<button class="btn" data-p="ende">‹ Zurück</button>
    <button class="btn" data-p="vor" ${play.i ? '' : 'disabled'} title="Voriger Song">◀</button>
    <span class="titel">${play.ids.length > 1 ? (play.i + 1) + '/' + play.ids.length + ' · ' : ''}${esc(s.titel || 'Ohne Titel')}${play.plId ? ` <small style="font-weight:normal;color:#555">☰ ${esc(plName(play.plId))}</small>` : ''}</span>
    <button class="btn" data-p="nach" ${play.i < play.ids.length - 1 ? '' : 'disabled'} title="Nächster Song">▶</button>
    <button class="btn ${einst.toene ? 'an' : ''}" data-p="toene">♪ Töne</button>`;
  L.classList.remove('hidden');
  clearTimeout(leisteTimer); leisteTimer = setTimeout(() => L.classList.add('hidden'), 4000);
}
function leisteUmschalten() {
  const L = $('#playLeiste');
  if (L.classList.contains('hidden')) zeigeLeiste(); else { L.classList.add('hidden'); clearTimeout(leisteTimer); }
}
function playWechsel(d, aufLetzteSeite) {
  if (!play) return;
  const n = play.i + d;
  if (n < 0 || n >= play.ids.length) { meldung(play.ids.length < 2 ? (d > 0 ? 'Ende des Songs' : 'Anfang des Songs') : (d > 0 ? 'Letzter Song der Playlist' : 'Erster Song der Playlist')); return; }
  play.i = n; zeichnePlay();
  if (!$('#playLeiste').classList.contains('hidden')) zeigeLeiste();
  else meldung((play.i + 1) + '/' + play.ids.length + ' · ' + (songs.find(x => x.id === play.ids[play.i]).titel || ''));
}

$('#playLeiste').addEventListener('click', ev => {
  ev.stopPropagation();
  const b = ev.target.closest('[data-p]'); if (!b || b.disabled) return;
  const a = b.dataset.p;
  if (a === 'ende') return beendePlay();
  if (a === 'vor') playWechsel(-1);
  if (a === 'nach') playWechsel(1);
  if (a === 'toene') { einst.toene = !einst.toene; einstSpeichern(); zeichnePlay(); }
  zeigeLeiste();
  tastenFokus();
});
/* Eingaben im Play-Modus. Viele Bluetooth-Blätterer (z. B. Sky Turner) senden keine Tasten,
   sondern simulieren Wischgesten oder Mausklicks – deshalb werden alle Eingabearten ausgewertet:
   Tippen, Wischen in alle Richtungen (Finger, Stift, Maus), Mausrad und Tasten. */
let zuletzt = 0;
/* iPadOS gibt Tasten einer Bluetooth-Tastatur (Pedal im Tastaturmodus) nicht immer an die Seite weiter,
   solange nichts fokussiert ist. Deshalb hält ein unsichtbares Feld den Tastatur-Fokus. */
function tastenFokus() {
  if (!play && !pedalTest) return;
  const f = $('#tastenFang');
  try { if (document.activeElement !== f) f.focus({ preventScroll: true }); } catch (e) {}
}
function tastenFokusWeg() { const f = $('#tastenFang'); if (document.activeElement === f) f.blur(); }
function aktion(richtung, quelle) {
  const jetzt = Date.now();
  if (jetzt - zuletzt < 400) return;          // doppelte Signale eines Druckes zusammenfassen
  zuletzt = jetzt;
  if (pedalTest) return pedalLog(quelle + ' → ' + (richtung > 0 ? 'WEITER' : richtung < 0 ? 'ZURÜCK' : 'Leiste'));
  if (richtung > 0) playWeiter(); else if (richtung < 0) playZurueck(); else leisteUmschalten();
}
/* Wischen: nach links oder oben = weiter, nach rechts oder unten = zurück */
function gesteAuswerten(x0, y0, x1, y1, quelle) {
  const dx = x1 - x0, dy = y1 - y0, ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) >= 40) {
    if (ax >= ay) aktion(dx < 0 ? 1 : -1, quelle + ' wischen ' + (dx < 0 ? '←' : '→'));
    else aktion(dy < 0 ? 1 : -1, quelle + ' wischen ' + (dy < 0 ? '↑' : '↓'));
  } else if (ax < 15 && ay < 15) {
    const W = window.innerWidth, H = window.innerHeight;
    if (y1 < H * 0.12) aktion(0, quelle + ' tippen oben');
    else aktion(x1 < W * 0.25 ? -1 : 1, quelle + (x1 < W * 0.25 ? ' tippen links' : ' tippen'));
  }
}
function eingabeFlaeche(el, istAktiv) {
  let st = null;
  el.addEventListener('pointerdown', ev => {
    if (!istAktiv() || ev.target.closest('#playLeiste, .pt-knopf')) return;
    st = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, typ: ev.pointerType || '?' };
    try { el.setPointerCapture(ev.pointerId); } catch (e) {}
  });
  el.addEventListener('pointerup', ev => {
    if (!st || ev.pointerId !== st.id) return;
    const a = st; st = null;
    gesteAuswerten(a.x, a.y, ev.clientX, ev.clientY, a.typ);
    tastenFokus();
  });
  el.addEventListener('pointercancel', ev => {
    // iOS bricht simulierte Gesten manchmal ab – dann trotzdem nach der Strecke auswerten
    if (!st || ev.pointerId !== st.id) return;
    const a = st; st = null;
    if (pedalTest) pedalLog('pointercancel (' + a.typ + ')');
    gesteAuswerten(a.x, a.y, ev.clientX || a.x, ev.clientY || a.y, a.typ);
  });
  el.addEventListener('touchmove', ev => ev.preventDefault(), { passive: false });
  // Manche Blätterer (z. B. Sky Turner) bewegen nur den Mauszeiger, ohne zu klicken.
  // Eine schnelle, deutliche Bewegung (ohne gedrückte Taste) wird deshalb als Blättern gewertet.
  let mz = null;
  el.addEventListener('pointermove', ev => {
    if (!istAktiv() || ev.pointerType !== 'mouse' || ev.buttons) return;
    const t = performance.now();
    if (!mz || t - mz.t > 350) mz = { x: ev.clientX, y: ev.clientY, t };
    const dx = ev.clientX - mz.x, dy = ev.clientY - mz.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 60) {
      mz = null;
      if (Math.abs(dy) >= Math.abs(dx)) aktion(dy > 0 ? 1 : -1, 'Mauszeiger ' + (dy > 0 ? '↓' : '↑'));
      else aktion(dx > 0 ? 1 : -1, 'Mauszeiger ' + (dx > 0 ? '→' : '←'));
    }
  });
  el.addEventListener('wheel', ev => {
    if (!istAktiv()) return;
    ev.preventDefault();
    const d = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
    if (Math.abs(d) >= 4) aktion(d > 0 ? 1 : -1, 'Mausrad ' + (d > 0 ? '↓' : '↑'));
  }, { passive: false });
}
eingabeFlaeche($('#play'), () => !!play);
$('#play').addEventListener('click', () => tastenFokus());
$('#pedaltest').addEventListener('click', () => tastenFokus());

/* Tasten: Pfeile, Bild auf/ab, Leertaste, Enter, Medientasten (auch über keyCode für ältere Geräte) */
const TASTE_WEITER = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Spacebar', 'Enter', 'MediaTrackNext', 'MediaPlayPause', 'MediaFastForward'];
const TASTE_ZURUECK = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'MediaTrackPrevious', 'MediaRewind'];
const CODE_WEITER = [39, 40, 34, 32, 13, 176, 179];
const CODE_ZURUECK = [37, 38, 33, 8, 177];
window.addEventListener('keydown', ev => {
  if (pedalTest) { ev.preventDefault(); pedalLog(`Taste: key="${ev.key}" code="${ev.code}" keyCode=${ev.keyCode}`); }
  if (!play && !pedalTest) return;
  const k = ev.key, c = ev.keyCode;
  if (TASTE_WEITER.includes(k) || CODE_WEITER.includes(c)) { ev.preventDefault(); aktion(1, 'Taste ' + (k || c)); }
  else if (TASTE_ZURUECK.includes(k) || CODE_ZURUECK.includes(c)) { ev.preventDefault(); aktion(-1, 'Taste ' + (k || c)); }
  else if (k === 'Escape' && play) beendePlay();
}, true);
window.addEventListener('keyup', ev => { if (pedalTest) pedalLog(`(losgelassen: ${ev.key || ev.keyCode})`); }, true);
$('#tastenFang').addEventListener('blur', () => { if (play || pedalTest) setTimeout(tastenFokus, 50); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(tastenFokus, 100); });

/* ---------- Pedal-Test: zeigt an, was ein Blätterer an die App sendet ---------- */
let pedalTest = false;
function pedalLog(t) {
  const L = $('#ptLog'); if (!L) return;
  const z = document.createElement('div');
  z.textContent = new Date().toLocaleTimeString('de-DE') + '  ' + t;
  L.prepend(z); while (L.children.length > 40) L.lastChild.remove();
}
function starteTest() {
  pedalTest = true; zuletzt = 0;
  const T = $('#pedaltest'); T.classList.remove('hidden');
  T.innerHTML = `<div class="pt-kopf"><b>Pedal-Test</b><button class="btn pt-knopf" data-t="zu">Schließen</button></div>
    <p>Drücke nacheinander jede Taste des Blätterers – in jedem Modus. Hier erscheint, was ankommt und was die App daraus macht.
    Erscheint bei einem Druck <b>nichts</b>, sendet der Modus etwas, das eine Web-App nicht empfangen kann (z. B. Lautstärke-Tasten).</p>
    <div id="ptLog" class="pt-log"></div>`;
  document.documentElement.style.overflow = 'hidden';
  tastenFokus();
  pedalLog('bereit – Tastatur-Fokus ' + (document.activeElement === $('#tastenFang') ? 'aktiv' : 'NICHT aktiv (einmal auf den Bildschirm tippen)'));
}
$('#pedaltest').addEventListener('click', ev => {
  if (ev.target.closest('[data-t="zu"]')) { pedalTest = false; tastenFokusWeg(); $('#pedaltest').classList.add('hidden'); document.documentElement.style.overflow = ''; }
});
eingabeFlaeche($('#pedaltest'), () => pedalTest);

let groesseTimer = null;
window.addEventListener('resize', () => { clearTimeout(groesseTimer); groesseTimer = setTimeout(() => { if (play) zeichnePlay(); else if (song() && !bearbeiten) zeichneBlatt(); }, 150); });

/* ---------- Offline (Service Worker) ---------- */
/* Updates: Die Seite selbst wird beim Start zuerst online geholt (sw.js).
   Kommt während der Nutzung eine neue Version, lädt die Bibliothek sie automatisch neu;
   im Song, im Editor oder im Play-Modus wird nicht unterbrochen. */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hatteSW = !!navigator.serviceWorker.controller;
  let neuGeladen = false;
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hatteSW || neuGeladen) return;
    if (!play && !aktId && !document.querySelector('.dlg-hg')) { neuGeladen = true; location.reload(); }
    else meldung('Neue Version geladen – sie ist beim nächsten Öffnen der Bibliothek aktiv');
  });
}
