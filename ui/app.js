(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const gb = b => (b / 1073741824).toFixed(1).replace('.', ',') + ' Go';
  let S = {catalog: [], local: [], settings: {}, hw: {}, srv: {status: 'arrete'}}, dl = {}, convs = [], cur = null, abort = null;

  /* ---------- messages et confirmations dans la page ----------
     alert() et confirm() font perdre le focus clavier à la fenêtre sous
     Windows (zone de saisie bloquée) : on ne les utilise pas. */
  function toast(text, kind) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = text;
    $('toasts').appendChild(t);
    setTimeout(() => t.classList.add('out'), 4500);
    setTimeout(() => t.remove(), 5000);
  }
  function ask(text, okLabel) {
    return new Promise(res => {
      const d = $('dialog');
      $('dlgText').textContent = text; $('dlgOk').textContent = okLabel || 'Confirmer';
      d.classList.add('on');
      const done = v => { d.classList.remove('on'); $('dlgOk').onclick = $('dlgCancel').onclick = null; document.removeEventListener('keydown', key); res(v); setTimeout(() => $('input').focus(), 0); };
      const key = e => { if (e.key === 'Escape') done(false); if (e.key === 'Enter') { e.preventDefault(); done(true); } };
      $('dlgOk').onclick = () => done(true); $('dlgCancel').onclick = () => done(false);
      document.addEventListener('keydown', key);
      $('dlgOk').focus();
    });
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a.ext, [data-href]');
    if (a) { e.preventDefault(); cx.openUrl(a.getAttribute('data-href') || a.getAttribute('href')); return; }
    const c = e.target.closest('button.copy');
    if (c) { const code = c.closest('.code').querySelector('code'); navigator.clipboard.writeText(code.innerText).then(() => { c.textContent = 'Copié'; setTimeout(() => c.textContent = 'Copier', 1500); }); }
  });

  /* ---------- navigation ---------- */
  document.querySelectorAll('#rail button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#rail button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + b.dataset.v));
  });

  /* ---------- etat du moteur ---------- */
  function renderSrv() {
    const s = S.srv, st = $('status');
    const name = s.model ? (S.local.find(m => m.file === s.model) || {name: s.model}).name : '';
    st.className = 'pill status ' + ({pret: 'ok', chargement: 'wait', erreur: 'err'}[s.status] || '');
    const where = s.gpu ? ' · GPU' + (s.device ? ' (' + s.device + ')' : '') : ' · CPU';
    st.textContent = {pret: '● ' + name + where, chargement: 'Chargement de ' + name + '…', erreur: s.error || 'Erreur'}[s.status] || 'Aucun modèle chargé';
    st.title = st.textContent;
    $('loadBtn').textContent = s.status === 'pret' ? 'Éjecter' : s.status === 'chargement' ? 'Annuler' : 'Charger';
    $('loadBtn').classList.toggle('ghost', s.status === 'chargement');
    $('modelSel').disabled = s.status === 'chargement';
    updateSend();
    const url = s.status === 'pret' ? 'http://' + (S.settings.lan ? '<adresse-de-ce-poste>' : '127.0.0.1') + ':' + s.port + '/v1' : '—';
    $('srvUrl').textContent = url; $('srvSt').textContent = st.textContent;
    $('curl').textContent = s.status === 'pret' ? 'curl ' + url + '/chat/completions \\\n  -H "Content-Type: application/json"' + (S.settings.apiKey ? ' \\\n  -H "Authorization: Bearer <votre clé>"' : '') + ' \\\n  -d \'{"model": "local", "messages": [{"role": "user", "content": "Bonjour"}]}\'' : 'Chargez un modèle pour démarrer le serveur.';
  }
  function fillSelect() {
    const sel = $('modelSel'), keep = sel.value;
    sel.innerHTML = S.local.length ? S.local.map(m => '<option value="' + esc(m.file) + '">' + esc(m.name) + ' · ' + gb(m.size) + '</option>').join('') : '<option value="">Aucun modèle : téléchargez-en un dans « Découvrir »</option>';
    if (keep && S.local.some(m => m.file === keep)) sel.value = keep;
    else if (S.srv.model) sel.value = S.srv.model;
  }
  $('loadBtn').onclick = async () => {
    if (S.srv.status === 'pret' || S.srv.status === 'chargement') return cx.unload();
    const f = $('modelSel').value; if (!f) return document.querySelector('[data-v="discover"]').click();
    const m = S.local.find(x => x.file === f);
    let r;
    try { r = await cx.load(f, {gpu: $('gpuSw').checked, ctx: Math.min(S.settings.ctx, (m && m.ctx) || S.settings.ctx)}); }
    catch (e) { return toast('Chargement impossible : ' + String(e.message || e).replace(/^.*Error: /, ''), 'err'); }
    if (r && r.status === 'pret') { toast((m ? m.name : f) + ' est prêt.', 'ok'); $('input').focus(); }
    else if (r && r.status === 'erreur') toast('Chargement impossible : ' + (r.error || 'voir le journal du serveur'), 'err');
  };
  $('gpuSw').onchange = () => cx.settings({gpu: $('gpuSw').checked}).then(s => S.settings = s);
  cx.on('srv', s => { S.srv = s; renderSrv(); renderLocal(); if (!cur || !cur.msgs.length) renderMsgs(); });
  cx.on('logs', l => { const el = $('logs'); el.textContent = l.join('\n'); el.scrollTop = el.scrollHeight; });

  /* ---------- catalogue ---------- */
  function fit(size) {
    const need = size * 1.25 + 1.5e9, ram = S.hw.ram || 0;
    if (!size) return ['', ''];
    if (ram > need * 1.6) return ['ok', 'Adapté à ce poste'];
    if (ram > need) return ['warn', 'Possible, fermez les autres logiciels'];
    return ['no', 'Mémoire probablement insuffisante'];
  }
  function renderCatalog() {
    $('catalog').innerHTML = S.catalog.map(m => {
      const have = S.local.some(l => l.file === m.file), d = dl[m.id], [fc, ft] = fit(m.size);
      const act = have ? '<span class="tag">Téléchargé</span><button class="btn sm ghost" data-use="' + esc(m.file) + '">Utiliser</button>'
        : d ? '<div class="bar"><i style="width:' + (d.total ? d.done / d.total * 100 : 0).toFixed(1) + '%"></i></div><span class="dim" style="font-size:12px">' + (d.total ? Math.floor(d.done / d.total * 100) + ' %' : '') + (d.speed ? ' · ' + (d.speed / 1048576).toFixed(1) + ' Mo/s' : '') + '</span><button class="btn sm ghost" data-cancel="' + m.id + '">Annuler</button>'
          : '<button class="btn sm" data-dl="' + m.id + '">Télécharger' + (m.size ? ' · ' + gb(m.size) : '') + '</button>';
      return '<div class="card"><h3>' + esc(m.name) + '</h3><div class="dim" style="font-size:12.5px">' + esc(m.org) + '</div><div class="tags">' + (m.rec ? '<span class="tag rec">Recommandé</span>' : '') + (m.params ? '<span class="tag">' + m.params + '</span>' : '') + '<span class="tag">Q4_K_M</span><span class="tag">Licence ' + esc(m.license) + '</span></div>'
        + '<div style="font-size:13px">' + esc(m.desc) + '</div><div class="fit ' + fc + '">' + ft + '</div><div class="act">' + act + '</div></div>';
    }).join('');
  }
  $('catalog').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dl) { dl[b.dataset.dl] = {done: 0, total: 0}; renderCatalog(); cx.download(b.dataset.dl); }
    if (b.dataset.cancel) cx.cancel(b.dataset.cancel);
    if (b.dataset.use) { $('modelSel').value = b.dataset.use; document.querySelector('[data-v="chat"]').click(); $('loadBtn').click(); }
  };
  cx.on('dl', async d => {
    if (d.finished || d.cancelled || d.error) { delete dl[d.id]; if (d.error) toast('Téléchargement : ' + d.error, 'err'); if (d.finished) toast('Téléchargement terminé.', 'ok'); S.local = await cx.local(); fillSelect(); renderLocal(); }
    else dl[d.id] = d;
    renderCatalog();
  });
  $('hfAdd').onclick = async () => { try { S.catalog = await cx.addUrl($('hfUrl').value); $('hfMsg').textContent = 'Modèle ajouté au catalogue.'; $('hfUrl').value = ''; renderCatalog(); } catch (e) { $('hfMsg').textContent = String(e.message || e).replace(/^.*Error: /, ''); } };

  /* ---------- modeles locaux ---------- */
  function renderLocal() {
    $('localList').innerHTML = S.local.length ? S.local.map(m => '<div class="lm"><div class="n"><b>' + esc(m.name) + '</b><div class="dim" style="font-size:12px">' + esc(m.file) + ' · ' + gb(m.size) + '</div></div>'
      + (S.srv.model === m.file ? '<span class="pill ok">Chargé</span>' : '<button class="btn sm" data-use="' + esc(m.file) + '">Charger</button>') + '<button class="btn sm ghost" data-del="' + esc(m.file) + '">Supprimer</button></div>').join('')
      : '<p class="dim">Aucun modèle. Rendez-vous dans « Découvrir ».</p>';
  }
  $('localList').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.del && await ask('Supprimer ' + b.dataset.del + ' de ce poste ?', 'Supprimer')) { S.local = await cx.remove(b.dataset.del); fillSelect(); renderLocal(); renderCatalog(); }
    if (b.dataset.use) { $('modelSel').value = b.dataset.use; document.querySelector('[data-v="chat"]').click(); $('loadBtn').click(); }
  };
  $('openDir').onclick = () => cx.openModels();

  /* ---------- reglages ---------- */
  function renderSettings() {
    const s = S.settings;
    const devs = (S.hw.devices || []);
    $('sDev').innerHTML = '<option value="">Automatique (la plus de mémoire vidéo)</option>' + devs.map(d => '<option value="' + esc(d.id) + '">' + esc(d.name) + (d.mib ? ' · ' + (d.mib / 1024).toFixed(1).replace('.', ',') + ' Go' : '') + '</option>').join('');
    $('sDev').value = s.device || '';
    $('sPort').value = s.port; $('sLan').checked = s.lan; $('sKey').value = s.apiKey; $('sCtx').value = s.ctx; $('sThreads').value = s.threads; $('sNgl').value = s.gpuLayers; $('gpuSw').checked = !!s.gpu;
  }
  $('sSave').onclick = async () => {
    S.settings = await cx.settings({port: +$('sPort').value, lan: $('sLan').checked, apiKey: $('sKey').value.trim(), ctx: +$('sCtx').value, threads: +$('sThreads').value, gpuLayers: +$('sNgl').value, device: $('sDev').value});
    $('sMsg').textContent = ' Enregistré.'; setTimeout(() => $('sMsg').textContent = '', 2500); renderSrv();
  };

  /* ---------- discussions ---------- */
  const load = () => { try { convs = JSON.parse(localStorage.getItem('convs') || '[]'); } catch (e) { convs = []; } };
  const save = () => { try { localStorage.setItem('convs', JSON.stringify(convs.slice(0, 200))); } catch (e) {} };
  const prefs = () => { try { return JSON.parse(localStorage.getItem('prefs') || '{}'); } catch (e) { return {}; } };
  function newConv() { cur = {id: Date.now().toString(36), title: 'Nouvelle discussion', msgs: []}; convs.unshift(cur); save(); renderConvs(); renderMsgs(); $('input').focus(); }
  function renderConvs() {
    $('convList').innerHTML = convs.map(c => '<div class="conv' + (c === cur ? ' on' : '') + '" data-c="' + c.id + '"><span>' + esc(c.title) + '</span><button class="x" data-x="' + c.id + '" title="Supprimer">✕</button></div>').join('');
  }
  $('convList').onclick = e => {
    const x = e.target.closest('[data-x]'); if (x) { convs = convs.filter(c => c.id !== x.dataset.x); if (cur && cur.id === x.dataset.x) cur = convs[0] || null; save(); renderConvs(); return renderMsgs(); }
    const c = e.target.closest('[data-c]'); if (c) { cur = convs.find(v => v.id === c.dataset.c); renderConvs(); renderMsgs(); }
  };
  $('newConv').onclick = newConv;

  const md = t => window.cxRender ? cxRender.markdown(t) : esc(t);
  function renderMsgs(streaming) {
    const el = $('msgs');
    if (!cur || !cur.msgs.length) { el.innerHTML = '<div class="empty"><div class="big">X</div><h2>CENTREX Community</h2><p>Votre IA locale. Rien ne sort de cet ordinateur.</p>' + (S.srv.status === 'chargement' ? '<p><span class="spin"></span> Chargement du modèle…</p>' : S.srv.status !== 'pret' ? '<p>Commencez par charger un modèle en haut de la fenêtre.</p>' : '') + '<p class="brand">Une solution <a href="#" data-href="https://intelligence-privee.com">Intelligence Privée</a></p></div>'; return; }
    el.innerHTML = cur.msgs.map((m, i) => '<div class="msg ' + m.role + '"><div class="av">' + (m.role === 'user' ? 'V' : 'X') + '</div><div class="body' + (streaming && i === cur.msgs.length - 1 ? ' cursor' : '') + '">' + md(m.content) + (m.meta ? '<div class="meta">' + esc(m.meta) + '</div>' : '') + '</div></div>').join('');
    const nearEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (!streaming || nearEnd) el.scrollTop = el.scrollHeight;
    if (!streaming && window.cxRender) cxRender.diagrams(el);
  }
  // Pendant le flux, un rendu par image affichée au plus.
  let frame = 0;
  const renderSoon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderLast(); }); };
  // Pendant le flux, seul le dernier message est recalculé ; les autres restent
  // tels quels dans la page.
  function renderLast() {
    const el = $('msgs'), bodies = el.querySelectorAll('.msg .body');
    const m = cur && cur.msgs[cur.msgs.length - 1];
    if (!m || bodies.length !== cur.msgs.length) return renderMsgs(true);
    const nearEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    bodies[bodies.length - 1].innerHTML = md(m.content);
    if (nearEnd) el.scrollTop = el.scrollHeight;
  }
  async function sendMsg() {
    const text = $('input').value.trim();
    if (abort || !text) return;
    if (S.srv.status !== 'pret') { toast(S.srv.status === 'chargement' ? 'Le modèle est en cours de chargement, patientez quelques secondes.' : 'Chargez d\'abord un modèle, en haut de la fenêtre.', 'warn'); return; }
    if (!cur) newConv();
    cur.msgs.push({role: 'user', content: text});
    if (cur.title === 'Nouvelle discussion') cur.title = text.slice(0, 48);
    const ans = {role: 'assistant', content: ''}; cur.msgs.push(ans);
    $('input').value = ''; autosize(); renderConvs(); renderMsgs(true);
    const p = prefs(), sys = $('sysPrompt').value.trim();
    // Historique tronqué pour tenir dans le contexte (environ 3,5 caractères par
    // jeton, et la place de la réponse réservée).
    const maxTok = Math.max(64, Math.min(32768, Math.round(+$('maxTok').value) || 2048));
    const temp = Math.max(0, Math.min(2, Number($('temp').value))), tempOk = Number.isFinite(temp) ? temp : 0.7;
    const budget = Math.max(512, ((S.srv.ctx || S.settings.ctx || 8192) - maxTok) * 3.5 - sys.length);
    const hist = cur.msgs.slice(0, -1).filter(m => m.content.trim()).map(m => ({role: m.role, content: m.content.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim()})).filter(m => m.content);
    let used = 0, keep = [];
    for (let i = hist.length - 1; i >= 0; i--) { used += hist[i].content.length; if (used > budget && keep.length) break; keep.unshift(hist[i]); }
    if (keep.length < hist.length) toast('Conversation longue : les messages les plus anciens ne sont plus envoyés au modèle.', 'warn');
    const messages = (sys ? [{role: 'system', content: sys}] : []).concat(keep);
    abort = new AbortController(); updateSend();
    const t0 = performance.now(); let n = 0, timings = null, think = '', body = '';
    try {
      const r = await fetch('http://127.0.0.1:' + S.srv.port + '/v1/chat/completions', {method: 'POST', signal: abort.signal,
        headers: {'Content-Type': 'application/json', ...(S.settings.apiKey ? {Authorization: 'Bearer ' + S.settings.apiKey} : {})},
        body: JSON.stringify({model: 'local', messages, stream: true, temperature: tempOk, max_tokens: maxTok, timings_per_token: false})});
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', end = false;
      while (!end) {
        const {done, value} = await rd.read();
        if (done) { buf += dec.decode() + '\n'; end = true; } else buf += dec.decode(value, {stream: true});
        let i; while ((i = buf.indexOf('\n')) > -1) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          if (line.slice(5).trim().startsWith('[DONE]')) continue;
          try {
            const j = JSON.parse(line.slice(5)), d = ((j.choices || [])[0] || {}).delta || {};
            if (d.reasoning_content) think += d.reasoning_content;
            if (d.content) { body += d.content; n++; }
            if (j.error) throw new Error(j.error.message || 'erreur du moteur');
            ans.content = (think ? '<think>' + think + '</think>' : '') + body;
            if (j.timings) timings = j.timings;
          } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
          renderSoon();
        }
      }
    } catch (e) { if (e.name !== 'AbortError') ans.content += (ans.content ? '\n\n' : '') + '⚠️ ' + e.message; }
    const sec = (performance.now() - t0) / 1000;
    ans.meta = timings ? timings.predicted_per_second.toFixed(1).replace('.', ',') + ' jetons/s · ' + timings.predicted_n + ' jetons · ' + sec.toFixed(1).replace('.', ',') + ' s' : n ? (n / sec).toFixed(1).replace('.', ',') + ' jetons/s' : '';
    abort = null; updateSend();
    if (!ans.content.trim()) { cur.msgs.pop(); ans.meta = 'Réponse interrompue.'; }
    save(); renderMsgs(); $('stats').textContent = ans.meta;
    $('input').focus();
  }
  function updateSend() {
    const busy = !!abort;
    $('send').disabled = busy || !$('input').value.trim();
    $('send').hidden = busy;
    $('stop').hidden = !busy;
  }
  $('stop').onclick = () => { if (abort) abort.abort(); };
  const autosize = () => { const t = $('input'); t.style.height = 'auto'; t.style.height = Math.min(200, t.scrollHeight) + 'px'; };
  $('input').addEventListener('input', () => { autosize(); updateSend(); });
  $('input').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMsg(); }
    if (e.key === 'Escape' && abort) abort.abort();
  });
  $('send').onclick = sendMsg;
  ['sysPrompt', 'temp', 'maxTok'].forEach(id => $(id).addEventListener('change', () => { localStorage.setItem('prefs', JSON.stringify({sys: $('sysPrompt').value, temp: $('temp').value, max: $('maxTok').value})); $('tempV').textContent = $('temp').value; }));

  /* ---------- demarrage ---------- */
  cx.init().then(d => {
    S = {...S, ...d};
    const p = prefs();
    $('sysPrompt').value = p.sys != null ? p.sys : 'Tu es un assistant utile. Réponds en français, de façon claire et concise.';
    $('temp').value = p.temp || 0.7; $('tempV').textContent = $('temp').value; $('maxTok').value = p.max || 2048;
    const best = (d.hw.devices || []).slice().sort((a, b) => b.mib - a.mib)[0];
    $('hwInfo').textContent = gb(d.hw.ram) + ' de mémoire · ' + d.hw.threads + ' threads' + (best ? ' · ' + best.name : d.hw.gpus.length ? ' · ' + d.hw.gpus[0] : ' · pas de GPU détecté');
    $('hwInfo').title = (d.hw.devices || []).map(x => x.id + ' : ' + x.name).join('\n');
    $('mdir').textContent = 'Dossier : ' + d.modelsDir;
    $('about').innerHTML = 'CENTREX Community ' + esc(d.version) + ' · moteur llama.cpp b13077 · logiciel libre (licence MIT) · une solution <a href="#" data-href="https://intelligence-privee.com">Intelligence Privée</a>';
    load(); cur = convs[0] || null;
    fillSelect(); renderSrv(); updateSend(); renderCatalog(); renderLocal(); renderSettings(); renderConvs(); renderMsgs();
    if (!d.local.length) document.querySelector('[data-v="discover"]').click();
  });
})();
