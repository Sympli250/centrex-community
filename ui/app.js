(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const gb = b => (b / 1073741824).toFixed(1).replace('.', ',') + ' Go';
  let S = {catalog: [], local: [], settings: {}, hw: {}, srv: {status: 'arrete'}}, dl = {}, convs = [], cur = null, abort = null;

  /* ---------- navigation ---------- */
  document.querySelectorAll('#rail button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#rail button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + b.dataset.v));
  });

  /* ---------- etat du moteur ---------- */
  function renderSrv() {
    const s = S.srv, st = $('status');
    const name = s.model ? (S.local.find(m => m.file === s.model) || {name: s.model}).name : '';
    st.className = 'pill ' + ({pret: 'ok', chargement: 'wait', erreur: 'err'}[s.status] || '');
    st.textContent = {pret: '● ' + name + (s.gpu ? ' · GPU' : ' · CPU'), chargement: 'Chargement de ' + name + '…', erreur: s.error || 'Erreur'}[s.status] || 'Aucun modèle chargé';
    $('loadBtn').textContent = s.status === 'pret' || s.status === 'chargement' ? 'Éjecter' : 'Charger';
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
    await cx.load(f, {gpu: $('gpuSw').checked, ctx: Math.min(S.settings.ctx, (m && m.ctx) || S.settings.ctx)});
  };
  $('gpuSw').onchange = () => cx.settings({gpu: $('gpuSw').checked}).then(s => S.settings = s);
  cx.on('srv', s => { S.srv = s; renderSrv(); });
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
    if (d.finished || d.cancelled || d.error) { delete dl[d.id]; if (d.error) alert('Téléchargement : ' + d.error); S.local = await cx.local(); fillSelect(); renderLocal(); }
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
    if (b.dataset.del && confirm('Supprimer ' + b.dataset.del + ' de ce poste ?')) { S.local = await cx.remove(b.dataset.del); fillSelect(); renderLocal(); renderCatalog(); }
    if (b.dataset.use) { $('modelSel').value = b.dataset.use; document.querySelector('[data-v="chat"]').click(); $('loadBtn').click(); }
  };
  $('openDir').onclick = () => cx.openModels();

  /* ---------- reglages ---------- */
  function renderSettings() {
    const s = S.settings;
    $('sPort').value = s.port; $('sLan').checked = s.lan; $('sKey').value = s.apiKey; $('sCtx').value = s.ctx; $('sThreads').value = s.threads; $('sNgl').value = s.gpuLayers; $('gpuSw').checked = !!s.gpu;
  }
  $('sSave').onclick = async () => {
    S.settings = await cx.settings({port: +$('sPort').value, lan: $('sLan').checked, apiKey: $('sKey').value.trim(), ctx: +$('sCtx').value, threads: +$('sThreads').value, gpuLayers: +$('sNgl').value});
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

  function md(t) {
    let think = '';
    t = t.replace(/<think>([\s\S]*?)(<\/think>|$)/, (m, a) => { think = a.trim(); return ''; });
    const parts = t.split(/```/);
    const html = parts.map((p, i) => {
      if (i % 2) { const nl = p.indexOf('\n'); return '<pre><code>' + esc(nl > -1 ? p.slice(nl + 1) : p) + '</code></pre>'; }
      return esc(p).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/^#{1,6} (.+)$/gm, '<b>$1</b>')
        .replace(/^\s*[-*] (.+)$/gm, '• $1').split(/\n{2,}/).map(x => x.trim() ? '<p>' + x.replace(/\n/g, '<br>') + '</p>' : '').join('');
    }).join('');
    return (think ? '<details class="think"><summary>Raisonnement</summary>' + esc(think).replace(/\n/g, '<br>') + '</details>' : '') + html;
  }
  function renderMsgs(streaming) {
    const el = $('msgs');
    if (!cur || !cur.msgs.length) { el.innerHTML = '<div class="empty"><div class="big">X</div><h2>CENTREX Community</h2><p>Votre IA locale. Rien ne sort de cet ordinateur.</p>' + (S.srv.status !== 'pret' ? '<p>Commencez par charger un modèle en haut de la fenêtre.</p>' : '') + '</div>'; return; }
    el.innerHTML = cur.msgs.map((m, i) => '<div class="msg ' + m.role + '"><div class="av">' + (m.role === 'user' ? 'V' : 'X') + '</div><div class="body' + (streaming && i === cur.msgs.length - 1 ? ' cursor' : '') + '">' + md(m.content) + (m.meta ? '<div class="meta">' + esc(m.meta) + '</div>' : '') + '</div></div>').join('');
    el.scrollTop = el.scrollHeight;
  }
  async function sendMsg() {
    const text = $('input').value.trim();
    if (abort) { abort.abort(); return; }
    if (!text) return;
    if (S.srv.status !== 'pret') { alert('Chargez d\'abord un modèle (en haut de la fenêtre).'); return; }
    if (!cur) newConv();
    cur.msgs.push({role: 'user', content: text});
    if (cur.title === 'Nouvelle discussion') cur.title = text.slice(0, 48);
    const ans = {role: 'assistant', content: ''}; cur.msgs.push(ans);
    $('input').value = ''; autosize(); renderConvs(); renderMsgs(true);
    const p = prefs(), sys = $('sysPrompt').value.trim();
    const messages = (sys ? [{role: 'system', content: sys}] : []).concat(cur.msgs.slice(0, -1).map(m => ({role: m.role, content: m.content.replace(/<think>[\s\S]*?<\/think>/g, '')})));
    abort = new AbortController(); $('send').textContent = 'Arrêter'; $('send').classList.add('red');
    const t0 = performance.now(); let n = 0, timings = null, think = '', body = '';
    try {
      const r = await fetch('http://127.0.0.1:' + S.srv.port + '/v1/chat/completions', {method: 'POST', signal: abort.signal,
        headers: {'Content-Type': 'application/json', ...(S.settings.apiKey ? {Authorization: 'Bearer ' + S.settings.apiKey} : {})},
        body: JSON.stringify({model: 'local', messages, stream: true, temperature: +$('temp').value, max_tokens: +$('maxTok').value, timings_per_token: false})});
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const {done, value} = await rd.read(); if (done) break;
        buf += dec.decode(value, {stream: true});
        let i; while ((i = buf.indexOf('\n')) > -1) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:') || line === 'data: [DONE]') continue;
          try {
            const j = JSON.parse(line.slice(5)), d = ((j.choices || [])[0] || {}).delta || {};
            if (d.reasoning_content) think += d.reasoning_content;
            if (d.content) { body += d.content; n++; }
            ans.content = (think ? '<think>' + think + '</think>' : '') + body;
            if (j.timings) timings = j.timings;
          } catch (e) {}
          renderMsgs(true);
        }
      }
    } catch (e) { if (e.name !== 'AbortError') ans.content += (ans.content ? '\n\n' : '') + '⚠️ ' + e.message; }
    const sec = (performance.now() - t0) / 1000;
    ans.meta = timings ? timings.predicted_per_second.toFixed(1).replace('.', ',') + ' jetons/s · ' + timings.predicted_n + ' jetons · ' + sec.toFixed(1).replace('.', ',') + ' s' : n ? (n / sec).toFixed(1).replace('.', ',') + ' jetons/s' : '';
    abort = null; $('send').textContent = 'Envoyer'; $('send').classList.remove('red');
    save(); renderMsgs(); $('stats').textContent = ans.meta;
  }
  const autosize = () => { const t = $('input'); t.style.height = 'auto'; t.style.height = Math.min(200, t.scrollHeight) + 'px'; };
  $('input').addEventListener('input', autosize);
  $('input').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); } });
  $('send').onclick = sendMsg;
  ['sysPrompt', 'temp', 'maxTok'].forEach(id => $(id).addEventListener('change', () => { localStorage.setItem('prefs', JSON.stringify({sys: $('sysPrompt').value, temp: $('temp').value, max: $('maxTok').value})); $('tempV').textContent = $('temp').value; }));

  /* ---------- demarrage ---------- */
  cx.init().then(d => {
    S = {...S, ...d};
    const p = prefs();
    $('sysPrompt').value = p.sys != null ? p.sys : 'Tu es un assistant utile. Réponds en français, de façon claire et concise.';
    $('temp').value = p.temp || 0.7; $('tempV').textContent = $('temp').value; $('maxTok').value = p.max || 2048;
    $('hwInfo').textContent = gb(d.hw.ram) + ' de mémoire · ' + d.hw.threads + ' threads' + (d.hw.gpus.length ? ' · ' + d.hw.gpus[0] : ' · pas de GPU détecté');
    $('mdir').textContent = 'Dossier : ' + d.modelsDir;
    $('about').textContent = 'CENTREX Community ' + d.version + ' · moteur llama.cpp b13077 · par INTELLIGENCE PRIVÉE';
    load(); cur = convs[0] || null;
    fillSelect(); renderSrv(); renderCatalog(); renderLocal(); renderSettings(); renderConvs(); renderMsgs();
    if (!d.local.length) document.querySelector('[data-v="discover"]').click();
  });
})();
