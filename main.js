// CENTREX Community : modeles d'IA locaux (llama.cpp embarque), facon LM Studio.
const {app, BrowserWindow, ipcMain, shell} = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), https = require('https'), http = require('http');
const {spawn, execFile} = require('child_process');

const HF = 'https://huggingface.co/';
const CATALOG = [
  {id: 'qwen3-4b', name: 'Qwen3 4B Instruct', org: 'Alibaba', params: '4 B', file: 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf', url: HF + 'unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/main/Qwen3-4B-Instruct-2507-Q4_K_M.gguf', size: 2497281120, license: 'Apache 2.0', ctx: 32768, desc: 'Le meilleur polyvalent de sa taille : rédaction, résumé, raisonnement, bon en français.', rec: true},
  {id: 'gemma3-4b', name: 'Gemma 3 4B', org: 'Google', params: '4 B', file: 'gemma-3-4b-it-Q4_K_M.gguf', url: HF + 'unsloth/gemma-3-4b-it-GGUF/resolve/main/gemma-3-4b-it-Q4_K_M.gguf', size: 2489894016, license: 'Gemma', ctx: 32768, desc: 'Style naturel, très bon multilingue, réponses soignées.'},
  {id: 'llama32-3b', name: 'Llama 3.2 3B Instruct', org: 'Meta', params: '3 B', file: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf', url: HF + 'bartowski/Llama-3.2-3B-Instruct-GGUF/resolve/main/Llama-3.2-3B-Instruct-Q4_K_M.gguf', size: 2019377696, license: 'Llama 3.2', ctx: 32768, desc: 'Léger et rapide, idéal pour les PC modestes.'},
  {id: 'smollm3-3b', name: 'SmolLM3 3B', org: 'Hugging Face', params: '3 B', file: 'SmolLM3-Q4_K_M.gguf', url: HF + 'ggml-org/SmolLM3-3B-GGUF/resolve/main/SmolLM3-Q4_K_M.gguf', size: 1915305312, license: 'Apache 2.0', ctx: 32768, desc: 'Entièrement ouvert, entraîné notamment en français, mode raisonnement.'},
  {id: 'phi4-mini', name: 'Phi-4 mini Instruct', org: 'Microsoft', params: '3,8 B', file: 'Phi-4-mini-instruct-Q4_K_M.gguf', url: HF + 'unsloth/Phi-4-mini-instruct-GGUF/resolve/main/Phi-4-mini-instruct-Q4_K_M.gguf', size: 2491874272, license: 'MIT', ctx: 16384, desc: 'Fort en logique, maths et code pour sa taille.'},
];

let win = null, server = null, srvState = {status: 'arrete', model: null, port: null, error: null}, logs = [];
const dls = new Map();
const userDir = () => app.getPath('userData');
const setFile = () => path.join(userDir(), 'reglages.json');
const defaults = {modelsDir: '', port: 1234, lan: false, apiKey: '', gpu: false, gpuLayers: 99, device: '', ctx: 8192, threads: Math.max(2, Math.floor(os.cpus().length * 0.75)), extra: []};
let settings = {...defaults};
try { settings = {...defaults, ...JSON.parse(fs.readFileSync(setFile(), 'utf8'))}; } catch (e) {}
const saveSettings = () => { fs.mkdirSync(userDir(), {recursive: true}); fs.writeFileSync(setFile(), JSON.stringify(settings, null, 2)); };
const modelsDir = () => { const d = settings.modelsDir || path.join(userDir(), 'modeles'); fs.mkdirSync(d, {recursive: true}); return d; };
const extraFile = () => path.join(userDir(), 'modeles-ajoutes.json');
const extras = () => { try { return JSON.parse(fs.readFileSync(extraFile(), 'utf8')); } catch (e) { return []; } };
const allCatalog = () => CATALOG.concat(extras());
const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
const log = s => { String(s).split(/\r?\n/).forEach(l => { if (l.trim()) { logs.push(l); if (logs.length > 300) logs.shift(); } }); send('logs', logs.slice(-300)); };

function backend(gpu) {
  if (process.platform === 'darwin') return 'metal';
  return gpu ? 'vulkan' : 'cpu';
}
function serverBin(gpu) {
  const base = app.isPackaged ? path.join(process.resourcesPath, 'llama') : path.join(__dirname, 'resources', 'llama');
  const dir = path.join(base, backend(gpu));
  return {dir, exe: path.join(dir, process.platform === 'win32' ? 'llama-server.exe' : 'llama-server')};
}

function localModels() {
  const d = modelsDir(), cat = allCatalog();
  return fs.readdirSync(d).filter(f => f.endsWith('.gguf')).map(f => {
    const st = fs.statSync(path.join(d, f)), c = cat.find(x => x.file === f);
    return {file: f, size: st.size, id: c ? c.id : f, name: c ? c.name : f.replace(/\.gguf$/, ''), ctx: c ? c.ctx : 8192};
  });
}

// Cartes graphiques vues par llama.cpp, avec leur memoire video :
// "Vulkan1: NVIDIA GeForce RTX 5070 Laptop GPU (7890 MiB, 7600 MiB free)".
let hwCache = null;
async function hardware() {
  if (hwCache) return {...hwCache, freeRam: os.freemem()};
  const hw = {ram: os.totalmem(), freeRam: os.freemem(), cpu: (os.cpus()[0] || {}).model || '', threads: os.cpus().length, platform: process.platform, arch: process.arch, gpus: [], devices: []};
  if (process.platform === 'darwin') { hw.gpus = [process.arch === 'arm64' ? 'Puce Apple (Metal)' : 'GPU Mac (Metal)']; return hw; }
  const {dir, exe} = serverBin(true);
  if (!fs.existsSync(exe)) return hw;
  await new Promise(res => execFile(exe, ['--list-devices'], {cwd: dir, timeout: 10000, env: {...process.env, LD_LIBRARY_PATH: dir}}, (e, out, err) => {
    String(out || '').concat(String(err || '')).split(/\r?\n/).forEach(l => {
      const m = l.match(/^\s*((?:Vulkan|CUDA|ROCm|SYCL)\d+)\s*:\s*(.+?)\s*\((\d+)\s*MiB/);
      if (m) { hw.gpus.push(m[2]); hw.devices.push({id: m[1], name: m[2], mib: +m[3]}); }
    });
    res();
  }));
  hwCache = hw;
  return hw;
}

// Carte choisie : celle des reglages si elle existe encore, sinon celle qui a
// le plus de memoire video (la carte dediee plutot que la puce integree).
async function pickDevice(wanted) {
  const devs = (await hardware()).devices || [];
  if (!devs.length) return null;
  const d = devs.find(x => x.id === wanted);
  return d || devs.slice().sort((a, b) => b.mib - a.mib)[0];
}

// Traduit les erreurs connues du moteur en phrase utile.
function explain(code) {
  const tail = logs.slice(-40).join('\n').toLowerCase();
  if (/address already in use|couldn't bind|failed to bind|bind failed/.test(tail)) return 'le port ' + settings.port + ' est déjà utilisé : changez-le dans Réglages';
  if (/out of memory|outofdevicememory|failed to allocate|cudamalloc failed|unable to allocate/.test(tail)) return 'mémoire insuffisante : réduisez la taille du contexte ou les couches confiées au GPU';
  if (/failed to load model|error loading model|invalid magic|gguf/.test(tail) && /error|failed/.test(tail)) return 'fichier du modèle illisible ou incompatible';
  return 'le moteur s\'est arrêté' + (code != null ? ' (code ' + code + ')' : '') + ', voir le journal du serveur';
}

function download(id) {
  const m = allCatalog().find(x => x.id === id);
  if (!m || dls.has(id)) return;
  const dest = path.join(modelsDir(), m.file), part = dest + '.part';
  const st = {id, done: fs.existsSync(part) ? fs.statSync(part).size : 0, total: m.size || 0, speed: 0, req: null, cancelled: false};
  dls.set(id, st);
  let last = Date.now(), lastBytes = st.done;
  const get = (url, hops) => {
    const req = https.get(url, {headers: {'User-Agent': 'CENTREX-Community', ...(st.done ? {Range: 'bytes=' + st.done + '-'} : {})}}, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 8) { res.resume(); return get(new URL(res.headers.location, url).toString(), hops + 1); }
      if (res.statusCode === 200 && st.done) st.done = 0;
      if (res.statusCode === 206) {
        // La reprise doit repartir exactement de la taille deja recue.
        const cr = /bytes (\d+)-/.exec(res.headers['content-range'] || '');
        if (!cr || +cr[1] !== st.done) { res.resume(); st.done = 0; try { fs.rmSync(part, {force: true}); } catch (e) {} return get(url, hops + 1); }
      }
      if (![200, 206].includes(res.statusCode)) { dls.delete(id); return send('dl', {id, error: 'HTTP ' + res.statusCode}); }
      if (res.headers['content-length']) st.total = st.done + Number(res.headers['content-length']);
      const out = fs.createWriteStream(part, {flags: st.done ? 'a' : 'w'});
      st.out = out;
      out.on('error', e => { res.destroy(); dls.delete(id); if (!st.cancelled) send('dl', {id, error: e.code === 'ENOSPC' ? 'disque plein' : e.message}); });
      res.on('error', e => { out.destroy(); dls.delete(id); if (!st.cancelled) send('dl', {id, error: 'connexion interrompue, relancez pour reprendre'}); });
      res.on('data', c => {
        st.done += c.length;
        const now = Date.now();
        if (now - last > 500) { st.speed = (st.done - lastBytes) / ((now - last) / 1000); last = now; lastBytes = st.done; send('dl', {id, done: st.done, total: st.total, speed: st.speed}); }
      });
      res.pipe(out);
      out.on('finish', () => {
        dls.delete(id);
        if (st.cancelled) return send('dl', {id, cancelled: true});
        if (st.total && st.done < st.total) return send('dl', {id, error: 'téléchargement interrompu, relancez pour reprendre'});
        fs.renameSync(part, dest); send('dl', {id, finished: true});
      });
    });
    req.on('error', e => { dls.delete(id); if (!st.cancelled) send('dl', {id, error: e.message}); });
    st.req = req;
  };
  get(m.url, 0);
  send('dl', {id, done: st.done, total: st.total, speed: 0});
}

function waitHealth(port, ms) {
  const t0 = Date.now();
  return new Promise(res => {
    const tick = () => {
      const r = http.get({host: '127.0.0.1', port, path: '/health', timeout: 2000}, x => { x.resume(); if (x.statusCode === 200) return res(true); retry(); });
      r.on('error', retry); r.on('timeout', () => { r.destroy(); retry(); });
    };
    const retry = () => { if (!server || Date.now() - t0 > ms) return res(false); setTimeout(tick, 500); };
    tick();
  });
}

async function loadModel(file, opts = {}) {
  await unload();
  const o = {...settings, ...opts};
  const {dir, exe} = serverBin(o.gpu);
  if (!fs.existsSync(exe)) throw new Error('moteur llama.cpp introuvable : ' + exe);
  const args = ['-m', path.join(modelsDir(), file), '--host', o.lan ? '0.0.0.0' : '127.0.0.1', '--port', String(o.port), '-c', String(o.ctx), '-t', String(o.threads), '--jinja', '--no-webui',
    '-ngl', String(o.gpu || process.platform === 'darwin' ? o.gpuLayers : 0)];
  let dev = null;
  if (o.gpu && process.platform !== 'darwin') {
    dev = await pickDevice(o.device);
    if (dev) args.push('--device', dev.id);
  }
  if (o.apiKey) args.push('--api-key', o.apiKey);
  logs = []; log('> llama-server ' + args.filter(a => a !== o.apiKey).join(' '));
  srvState = {status: 'chargement', model: file, port: o.port, error: null, gpu: !!o.gpu, device: dev ? dev.name : null, ctx: o.ctx};
  send('srv', srvState);
  const proc = spawn(exe, args, {cwd: dir, env: {...process.env, LD_LIBRARY_PATH: dir}, windowsHide: true});
  server = proc;
  proc.stdout.on('data', log); proc.stderr.on('data', log);
  proc.on('error', e => log('erreur : ' + e.message));
  proc.on('exit', code => {
    if (server !== proc) return;
    server = null;
    if (srvState.status !== 'arrete') { srvState = {...srvState, status: 'erreur', error: explain(code)}; send('srv', srvState); }
  });
  const ok = await waitHealth(o.port, 180000);
  if (srvState.status === 'arrete' || server !== proc && srvState.model !== file) return srvState; // chargement annulé
  if (ok && server === proc) srvState = {...srvState, status: 'pret'};
  else if (srvState.status !== 'erreur') srvState = {...srvState, status: 'erreur', error: explain(null)};
  send('srv', srvState);
  return srvState;
}

function unload() {
  return new Promise(res => {
    srvState = {status: 'arrete', model: null, port: null, error: null}; send('srv', srvState);
    if (!server) return res();
    const s = server; server = null;
    s.once('exit', () => res()); s.kill();
    setTimeout(() => { try { s.kill('SIGKILL'); } catch (e) {} res(); }, 4000);
  });
}

ipcMain.handle('init', async () => ({catalog: allCatalog(), local: localModels(), settings, hw: await hardware(), srv: srvState, logs, version: app.getVersion(), modelsDir: modelsDir()}));
ipcMain.handle('local', () => localModels());
ipcMain.handle('download', (e, id) => download(id));
ipcMain.handle('cancel', (e, id) => { const s = dls.get(id); if (s) { s.cancelled = true; s.req && s.req.destroy(); s.out && s.out.destroy(); dls.delete(id); send('dl', {id, cancelled: true}); } });
ipcMain.handle('delete', async (e, file) => { if (srvState.model === file) await unload(); fs.rmSync(path.join(modelsDir(), path.basename(file)), {force: true}); return localModels(); });
ipcMain.handle('add-url', (e, url) => {
  const m = String(url).trim().match(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/(?:resolve|blob)\/([^/]+)\/(.+\.gguf)(?:\?.*)?$/i);
  if (!m) throw new Error('lien Hugging Face vers un fichier .gguf attendu');
  const file = path.basename(m[3]), list = extras().filter(x => x.file !== file);
  const item = {id: 'hf-' + file.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: file.replace(/\.gguf$/i, ''), org: m[1].split('/')[0], params: '', file,
    url: HF + m[1] + '/resolve/' + m[2] + '/' + m[3], size: 0, license: 'voir la fiche du modèle', ctx: 8192, desc: 'Ajouté depuis ' + m[1], custom: true};
  list.push(item); fs.writeFileSync(extraFile(), JSON.stringify(list, null, 2));
  return allCatalog();
});
ipcMain.handle('load', (e, file, opts) => {
  file = path.basename(String(file || ''));
  if (!file.endsWith('.gguf') || !fs.existsSync(path.join(modelsDir(), file))) throw new Error('modèle introuvable dans le dossier des modèles');
  if (settings.lan && !settings.apiKey) throw new Error('accès réseau activé sans clé d\'API : définissez une clé dans Réglages');
  return loadModel(file, clean(opts || {}));
});
ipcMain.handle('unload', () => unload());
// Reglages recus de l'interface : seuls les champs connus, bornes.
function clean(s) {
  const o = {}, int = (v, lo, hi) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined; };
  if ('port' in s) o.port = int(s.port, 1024, 65535);
  if ('ctx' in s) o.ctx = int(s.ctx, 512, 262144);
  if ('threads' in s) o.threads = int(s.threads, 1, 512);
  if ('gpuLayers' in s) o.gpuLayers = int(s.gpuLayers, 0, 999);
  if ('gpu' in s) o.gpu = !!s.gpu;
  if ('lan' in s) o.lan = !!s.lan;
  if ('apiKey' in s) o.apiKey = String(s.apiKey || '').slice(0, 200);
  if ('device' in s) o.device = /^[A-Za-z]+\d+$/.test(String(s.device || '')) ? String(s.device) : '';
  Object.keys(o).forEach(k => o[k] === undefined && delete o[k]);
  return o;
}
ipcMain.handle('settings', (e, s) => { settings = {...settings, ...clean(s || {})}; saveSettings(); return settings; });
ipcMain.handle('open-models', () => shell.openPath(modelsDir()));
ipcMain.handle('open-url', (e, u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); });

// Une seule fenetre : un second lancement ramene la premiere au premier plan
// au lieu de demarrer un deuxieme moteur sur le meme port.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
}

app.whenReady().then(() => {
  win = new BrowserWindow({width: 1280, height: 820, minWidth: 960, minHeight: 600, backgroundColor: '#0d0e12', title: 'CENTREX Community', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon-512.png'), webPreferences: {preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true}});
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.setWindowOpenHandler(({url}) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return {action: 'deny'}; });
});
app.on('window-all-closed', async () => { await unload(); app.quit(); });
app.on('before-quit', () => { if (server) try { server.kill(); } catch (e) {} });
