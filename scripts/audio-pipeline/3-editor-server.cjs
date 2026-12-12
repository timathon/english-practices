#!/usr/bin/env node
/**
 * 3-editor-server.cjs
 * Start a local web server with a WaveSurfer.js waveform editor to inspect and adjust timestamps.
 *
 * Usage:
 *   node scripts/audio-pipeline/3-editor-server.cjs <work_dir> [port]
 */

const fs = require('fs');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');

const workDir = process.argv[2];
const port = parseInt(process.argv[3] || '4173', 10);

if (!workDir) {
  console.error('Usage: node scripts/audio-pipeline/3-editor-server.cjs <work_dir> [port]');
  process.exit(1);
}

const tsPath = path.join(workDir, 'timestamps.json');
const audioPath = ['full_audio.mp3', 'full_audio.wav', 'full_audio.m4a']
  .map((f) => path.join(workDir, f))
  .find((p) => fs.existsSync(p));

if (!audioPath) {
  console.error(`No full_audio.(mp3|wav|m4a) found in ${workDir}`);
  process.exit(1);
}

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Audio Timestamp Editor</title>
  <script src="https://unpkg.com/wavesurfer.js@7"></script>
  <script src="https://unpkg.com/wavesurfer.js@7/dist/plugins/regions.min.js"></script>
  <script src="https://unpkg.com/wavesurfer.js@7/dist/plugins/minimap.min.js"></script>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #0f172a; color: #e2e8f0; }
    h1 { margin: 0 0 12px; font-size: 20px; }
    .toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
    button { background: #0284c7; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; }
    button:hover { background: #0369a1; }
    button.secondary { background: #334155; }
    button.save { background: #16a34a; }
    #waveform { background: #1e293b; border-radius: 8px; padding: 10px; margin-bottom: 16px; }
    .list { display: flex; flex-direction: column; gap: 8px; max-height: 55vh; overflow-y: auto; }
    .row { display: grid; grid-template-columns: 90px 1fr 290px 140px; gap: 10px; align-items: center; background: #1e293b; padding: 10px 12px; border-radius: 8px; border: 1px solid #334155; }
    .row.active { border-color: #38bdf8; background: #0c4a6e33; }
    .id { font-family: monospace; color: #38bdf8; font-size: 13px; }
    .times { display: flex; gap: 6px; align-items: center; font-family: monospace; font-size: 13px; }
    .times input { width: 68px; background: #0f172a; color: #e2e8f0; border: 1px solid #475569; border-radius: 4px; padding: 4px 6px; }
    .actions { display: flex; gap: 6px; }
    #status { font-size: 13px; color: #94a3b8; margin-left: auto; }
    #overlay { display: none; position: fixed; inset: 0; background: rgba(15, 23, 42, 0.8); z-index: 9999; align-items: center; justify-content: center; flex-direction: column; gap: 12px; font-size: 18px; font-weight: 600; color: #f8fafc; }
    #overlay.show { display: flex; }
  </style>
</head>
<body>
  <h1>Audio Timestamp Editor</h1>
  <div class="toolbar">
    <button id="playPause">Play / Pause</button>
    <button id="playSelected" class="secondary">Play Selected</button>
    <label style="font-size:13px;display:flex;align-items:center;gap:6px;">Zoom: <input id="zoomSlider" type="range" min="10" max="300" value="50" /></label>
    <button id="saveBtn" class="save">Save</button>
    <button id="cutBtn" class="save" style="background:#0284c7;">Cut</button>
    <button id="uploadBtn" class="save" style="background:#7c3aed;">Upload to R2</button>
    <span id="status">Loading...</span>
  </div>
  <div id="waveform"></div>
  <div class="list" id="list"></div>
  <div id="overlay"><div id="overlayText">Working...</div></div>

  <script>
    let items = [];
    let activeIdx = 0;
    let regionMap = new Map();
    let stopAt = null;
    let existingClips = new Set();
    let hasSavedJson = false;
    let clipAudio = null;

    function setBusy(msg) {
      document.getElementById('overlayText').textContent = msg;
      document.getElementById('overlay').classList.add('show');
    }
    function clearBusy() {
      document.getElementById('overlay').classList.remove('show');
    }

    function updateToolbarButtons() {
      const cutBtn = document.getElementById('cutBtn');
      const uploadBtn = document.getElementById('uploadBtn');
      cutBtn.disabled = !hasSavedJson;
      cutBtn.style.opacity = hasSavedJson ? '1' : '0.4';
      cutBtn.style.cursor = hasSavedJson ? 'pointer' : 'not-allowed';
      const allClipsReady = items.length > 0 && items.every((it) => existingClips.has(it.hash));
      uploadBtn.disabled = !allClipsReady;
      uploadBtn.style.opacity = allClipsReady ? '1' : '0.4';
      uploadBtn.style.cursor = allClipsReady ? 'pointer' : 'not-allowed';
    }

    const regions = WaveSurfer.Regions.create();
    const minimap = WaveSurfer.Minimap.create({
      height: 28,
      waveColor: '#475569',
      progressColor: '#0284c7',
    });
    const ws = WaveSurfer.create({
      container: '#waveform',
      backend: 'WebAudio',
      waveColor: '#64748b',
      progressColor: '#38bdf8',
      cursorColor: '#facc15',
      height: 120,
      minPxPerSec: 50,
      plugins: [regions, minimap],
    });

    ws.load('/audio');

    async function init() {
      const [tsRes, clipsRes] = await Promise.all([fetch('/timestamps'), fetch('/clips-status')]);
      items = await tsRes.json();
      hasSavedJson = items.length > 0;
      existingClips = new Set(await clipsRes.json());
      renderList();
      updateToolbarButtons();
      document.getElementById('status').textContent = items.length + ' sentences loaded (' + existingClips.size + ' clips)';
    }

    ws.on('ready', () => {
      regions.clearRegions();
      regionMap.clear();
      items.forEach((item, idx) => {
        const r = regions.addRegion({
          id: String(idx),
          start: item.start,
          end: item.end,
          color: idx === activeIdx ? 'rgba(56, 189, 248, 0.35)' : 'rgba(148, 163, 184, 0.2)',
          drag: true,
          resize: true,
        });
        regionMap.set(idx, r);
      });
    });

    regions.on('region-updated', (region) => {
      const idx = Number(region.id);
      items[idx].start = Number(region.start.toFixed(3));
      items[idx].end = Number(region.end.toFixed(3));
      renderList();
    });

    regions.on('region-clicked', (region, e) => {
      e.stopPropagation();
      selectRow(Number(region.id));
      region.play();
    });

    ws.on('audioprocess', (t) => {
      if (stopAt !== null && t >= stopAt) {
        ws.pause();
        stopAt = null;
      }
    });

    function playClip(hash) {
      if (clipAudio) { clipAudio.pause(); }
      clipAudio = new Audio('/clip/' + hash + '?t=' + Date.now());
      clipAudio.play();
    }

    function playSegment(idx) {
      const item = items[idx];
      if (!item) return;
      selectRow(idx);
      stopAt = item.end;
      ws.setTime(item.start);
      ws.play();
    }

    function selectRow(idx) {
      activeIdx = idx;
      regionMap.forEach((r, i) => {
        r.setOptions({ color: i === idx ? 'rgba(56, 189, 248, 0.35)' : 'rgba(148, 163, 184, 0.2)' });
      });
      renderList();
    }

    function updateTime(idx, field, val) {
      const num = Math.max(0, Number(val));
      items[idx][field] = Number(num.toFixed(3));
      const r = regionMap.get(idx);
      if (r) r.setOptions({ [field]: items[idx][field] });
    }

    function setToCurrent(idx, field) {
      updateTime(idx, field, ws.getCurrentTime());
      renderList();
    }

    function renderList() {
      const list = document.getElementById('list');
      list.innerHTML = '';
      items.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'row' + (idx === activeIdx ? ' active' : '');
        row.onclick = () => selectRow(idx);
        row.innerHTML = \`
          <div class="id">\${item.id}</div>
          <div>\${item.text}</div>
          <div class="times">
            <button class="secondary" style="padding:4px 8px;font-size:12px;" title="Set start to current cursor" onclick="event.stopPropagation(); setToCurrent(\${idx}, 'start')">Set</button>
            <input type="number" step="0.05" value="\${item.start}" onchange="updateTime(\${idx}, 'start', this.value)" />
            <span>-</span>
            <input type="number" step="0.05" value="\${item.end}" onchange="updateTime(\${idx}, 'end', this.value)" />
            <button class="secondary" style="padding:4px 8px;font-size:12px;" title="Set end to current cursor" onclick="event.stopPropagation(); setToCurrent(\${idx}, 'end')">Set</button>
          </div>
          <div class="actions">
            <button class="secondary" onclick="event.stopPropagation(); playSegment(\${idx});">play-1</button>
            <button class="secondary" \${existingClips.has(item.hash) ? '' : 'disabled'} style="\${existingClips.has(item.hash) ? '' : 'opacity:0.4;cursor:not-allowed;'}" onclick="event.stopPropagation(); playClip('\${item.hash}');">play-2</button>
          </div>
        \`;
        list.appendChild(row);
      });
    }

    document.getElementById('playPause').onclick = () => { stopAt = null; ws.playPause(); };
    document.getElementById('playSelected').onclick = () => playSegment(activeIdx);
    document.getElementById('zoomSlider').oninput = (e) => ws.zoom(Number(e.target.value));
    document.getElementById('waveform').addEventListener('wheel', (e) => {
      e.preventDefault();
      const slider = document.getElementById('zoomSlider');
      const next = Math.min(300, Math.max(10, Number(slider.value) + (e.deltaY < 0 ? 15 : -15)));
      slider.value = next;
      ws.zoom(next);
    }, { passive: false });
    document.getElementById('saveBtn').onclick = async () => {
      document.getElementById('status').textContent = 'Saving...';
      const res = await fetch('/timestamps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(items, null, 2),
      });
      if (res.ok) {
        hasSavedJson = true;
        updateToolbarButtons();
        document.getElementById('status').textContent = 'Saved timestamps.json!';
      } else {
        document.getElementById('status').textContent = 'Save failed';
      }
    };
    document.getElementById('cutBtn').onclick = async () => {
      setBusy('Cutting ' + items.length + ' clips...');
      try {
        const res = await fetch('/cut', { method: 'POST' });
        if (res.ok) {
          const clipsRes = await fetch('/clips-status');
          existingClips = new Set(await clipsRes.json());
          renderList();
          updateToolbarButtons();
          document.getElementById('status').textContent = 'Cut complete (' + existingClips.size + ' clips)!';
        } else {
          document.getElementById('status').textContent = 'Cut failed';
        }
      } finally {
        clearBusy();
      }
    };
    document.getElementById('uploadBtn').onclick = async () => {
      const missing = items.filter((it) => !existingClips.has(it.hash));
      if (missing.length > 0) {
        document.getElementById('status').textContent = 'Missing ' + missing.length + ' clip(s). Run Cut first!';
        return;
      }
      setBusy('Uploading ' + items.length + ' clips to R2...');
      try {
        const res = await fetch('/upload', { method: 'POST' });
        const data = await res.json();
        document.getElementById('status').textContent = res.ok ? 'Uploaded ' + data.uploaded + ' clips to R2!' : ('Upload failed: ' + (data.error || 'unknown'));
      } finally {
        clearBusy();
      }
    };

    init();
  </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(HTML);
  }
  if (req.method === 'GET' && req.url === '/timestamps') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(fs.existsSync(tsPath) ? fs.readFileSync(tsPath) : '[]');
  }
  if (req.method === 'POST' && req.url === '/timestamps') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      fs.writeFileSync(tsPath, body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/cut') {
    try {
      execFileSync('node', [path.join(__dirname, '4-cut.cjs'), workDir], { stdio: 'inherit' });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end('{"ok":true,"cut":true}');
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: err.message }));
    }
  }
  if (req.method === 'GET' && req.url === '/clips-status') {
    const clipsDir = path.join(workDir, 'clips');
    const hashes = fs.existsSync(clipsDir)
      ? fs.readdirSync(clipsDir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4))
      : [];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(hashes));
  }
  if (req.method === 'POST' && req.url === '/upload') {
    try {
      const items = JSON.parse(fs.readFileSync(tsPath, 'utf8'));
      const clipsDir = path.join(workDir, 'clips');
      const missing = items.filter((it) => !fs.existsSync(path.join(clipsDir, `${it.hash}.mp3`)));
      if (missing.length > 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: `Missing ${missing.length} clips` }));
      }
      execFileSync('node', [path.join(__dirname, '5-upload-r2.cjs'), workDir], { stdio: 'inherit' });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, uploaded: items.length }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: err.message }));
    }
  }
  if (req.method === 'GET' && req.url.startsWith('/clip/')) {
    const hash = req.url.slice(6).split('?')[0];
    const clipPath = path.join(workDir, 'clips', `${hash}.mp3`);
    if (!fs.existsSync(clipPath)) {
      res.writeHead(404);
      return res.end('Clip not found');
    }
    const stat = fs.statSync(clipPath);
    res.writeHead(200, { 'Content-Length': stat.size, 'Content-Type': 'audio/mpeg' });
    return fs.createReadStream(clipPath).pipe(res);
  }
  if (req.method === 'GET' && req.url === '/audio') {
    const stat = fs.statSync(audioPath);
    const range = req.headers.range;
    const ext = path.extname(audioPath).toLowerCase();
    const mime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';
    if (range) {
      const [s, e] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(s, 10);
      const end = e ? parseInt(e, 10) : stat.size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': mime,
      });
      return fs.createReadStream(audioPath, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Length': stat.size, 'Content-Type': mime });
    return fs.createReadStream(audioPath).pipe(res);
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(port, () => {
  console.log(`Timestamp Editor running at http://localhost:${port}`);
});
