// AmbulanceCare - Cloudflare Worker + D1 (SQLite). Halaman statis disajikan dari folder public/.
// Rahasia (jangan ditulis di kode): OPERATOR_KEY dan DEVICE_KEY, diatur lewat `wrangler secret put`.
const H = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: H });
const E = (m, s) => J({ error: m }, s);
const rad = Math.PI / 180;
const hav = (a, b) => { const p = (b.lat - a.lat) * rad, l = (b.lng - a.lng) * rad,
  x = Math.sin(p / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(l / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const num = (v, a, b) => typeof v == 'number' && isFinite(v) && v >= a && v <= b;
const str = (v, n) => typeof v == 'string' ? v.trim().slice(0, n) : '';
const same = (a, b) => { if (!a || !b || a.length != b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const rid = () => 'AC-' + [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
const pub = r => ({ ...r, cancel: !!r.cancel, photo: !!r.photo });
const unitOut = u => ({ ...u, live: Date.now() - u.seen < 10000 });
const lg = (db, x) => db.prepare('INSERT INTO log(t,x) VALUES(?,?)').bind(new Date().toISOString(), x);
const COLS = 'id,name,phone,cat,src,device,lat,lng,st,cancel,unit,(photo IS NOT NULL) AS photo,time';

export default {
  async fetch(q, env) {
    const u = new URL(q.url);
    if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(q);
    try { return await route(q, env, u); }
    catch (e) { console.error(e); return e.message == '413' ? E('Data terlalu besar', 413) : E('Kesalahan server', 500); }
  }
};

async function route(q, env, u) {
  const db = env.DB, p = u.pathname, m = q.method, hk = q.headers.get('x-key') || '';
  const isOp = same(hk || u.searchParams.get('k') || '', env.OPERATOR_KEY);
  const isDev = isOp || same(hk, env.DEVICE_KEY);
  const body = async () => { const t = await q.text(); if (t.length > 1e6) throw new Error('413'); try { return JSON.parse(t) || {}; } catch { return {}; } };
  let mt;

  if (p == '/api/health') return J({ ok: true, time: new Date().toISOString() });

  // Dashboard Pusat: semua data (khusus operator)
  if (p == '/api/state' && m == 'GET') {
    if (!isOp) return E('Kunci operator salah', 401);
    await tick(env);
    const [a, b, c] = await db.batch([
      db.prepare(`SELECT ${COLS} FROM requests ORDER BY time DESC LIMIT 100`),
      db.prepare('SELECT * FROM units ORDER BY id'),
      db.prepare('SELECT t,x FROM log ORDER BY n DESC LIMIT 30')]);
    return J({ reqs: a.results.map(pub), units: b.results.map(unitOut), log: c.results });
  }

  // Kirim atau perbarui SOS (web warga atau ESP32)
  if (p == '/api/requests' && m == 'POST') {
    const b = await body(), esp = b.src == 'ESP32';
    if (esp && !isDev) return E('Kunci perangkat salah', 401);
    if (!num(b.lat, -90, 90) || !num(b.lng, -180, 180)) return E('Koordinat tidak valid', 400);
    const dv = str(b.device, 40);
    if (esp && dv) { // perangkat yang sama masih aktif: perbarui lokasi, jangan buat duplikat
      const e = await db.prepare(`SELECT ${COLS} FROM requests WHERE device=? AND cancel=0 AND st<4 LIMIT 1`).bind(dv).first();
      if (e) { await db.prepare('UPDATE requests SET lat=?,lng=? WHERE id=?').bind(b.lat, b.lng, e.id).run();
        return J({ req: pub({ ...e, lat: b.lat, lng: b.lng }), updated: true }); }
    }
    const photo = typeof b.photo == 'string' && b.photo.length < 400000 && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(b.photo) ? b.photo : null;
    const r = { id: rid(), name: str(b.name, 60) || 'Pelapor', phone: str(b.phone, 20), cat: str(b.cat, 30) || 'Lainnya',
      src: esp ? 'ESP32' : 'Web', device: dv, lat: b.lat, lng: b.lng, st: 0, cancel: 0, unit: null, time: new Date().toISOString() };
    await db.batch([
      db.prepare('INSERT INTO requests(id,name,phone,cat,src,device,lat,lng,photo,time) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .bind(r.id, r.name, r.phone, r.cat, r.src, r.device, r.lat, r.lng, photo, r.time),
      lg(db, `${r.id} masuk dari ${esp ? 'perangkat ' + r.name : 'web'}: ${r.cat}`)]);
    return J({ req: pub({ ...r, photo }) }, 201);
  }

  if ((mt = p.match(/^\/api\/requests\/(AC-[0-9A-F]{10})(?:\/(cancel|status))?$/))) {
    const id = mt[1], act = mt[2];
    if (!act && m == 'GET') await tick(env);
    const r = await db.prepare(`SELECT ${COLS} FROM requests WHERE id=?`).bind(id).first();
    if (!r) return E('Permintaan tidak ditemukan', 404);

    if (!act && m == 'GET') { // warga memantau permintaannya sendiri (ID acak sebagai penanda)
      const un = r.unit && await db.prepare('SELECT * FROM units WHERE id=?').bind(r.unit).first();
      return J({ req: pub(r), unit: un ? unitOut(un) : null });
    }
    if (act == 'cancel' && m == 'POST') {
      if (r.cancel || r.st == 4) return E('Permintaan sudah selesai atau dibatalkan', 409);
      const st = [db.prepare('UPDATE requests SET cancel=1 WHERE id=?').bind(id), lg(db, id + ' dibatalkan')];
      if (r.unit) st.push(db.prepare("UPDATE units SET st='Siaga' WHERE id=?").bind(r.unit));
      await db.batch(st);
      return J({ req: pub({ ...r, cancel: 1 }) });
    }
    if (act == 'status' && m == 'PATCH') { // 1 Diterima, 2 Dalam perjalanan, 3 Tiba, 4 Selesai
      if (!isOp) return E('Kunci operator salah', 401);
      const s = (await body()).status;
      if (r.cancel) return E('Permintaan sudah dibatalkan', 409);
      if (s !== r.st + 1 || s > 4) return E('Status harus berurutan', 400);
      let unit = r.unit; const st = [];
      if (s == 1) { // pilih unit siaga terdekat (Haversine)
        const us = (await db.prepare("SELECT * FROM units WHERE st='Siaga'").all()).results.sort((a, c) => hav(a, r) - hav(c, r));
        if (!us.length) return E('Tidak ada unit siaga', 409);
        const c = await db.prepare("UPDATE units SET st='Bertugas' WHERE id=? AND st='Siaga'").bind(us[0].id).run();
        if (!c.meta.changes) return E('Unit baru saja dipakai, coba lagi', 409);
        unit = us[0].id;
      }
      st.push(db.prepare('UPDATE requests SET st=?,unit=? WHERE id=? AND st=?').bind(s, unit, id, r.st));
      st.push(lg(db, s == 1 ? `${id} diterima, ${unit} ditugaskan` : `${id}: ${{ 2: 'ambulans berangkat', 3: 'petugas tiba di lokasi', 4: 'layanan selesai' }[s]}`));
      if (s == 4 && unit) st.push(db.prepare("UPDATE units SET st='Siaga' WHERE id=?").bind(unit));
      if (s == 2) st.push(db.prepare("INSERT OR REPLACE INTO meta VALUES('tick',?)").bind(String(Date.now())));
      await db.batch(st);
      return J({ req: pub({ ...r, st: s, unit }) });
    }
    return E('Metode tidak didukung', 405);
  }

  if ((mt = p.match(/^\/api\/photo\/(AC-[0-9A-F]{10})$/)) && m == 'GET') {
    if (!isOp) return E('Kunci operator salah', 401);
    const r = await db.prepare('SELECT photo FROM requests WHERE id=?').bind(mt[1]).first();
    if (!r || !r.photo) return E('Tidak ada foto', 404);
    const bin = Uint8Array.from(atob(r.photo.split(',')[1]), c => c.charCodeAt(0));
    return new Response(bin, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } });
  }

  // ESP32 di ambulans mengirim posisi GPS
  if ((mt = p.match(/^\/api\/units\/([\w-]{1,20})\/telemetry$/)) && m == 'POST') {
    if (!isDev) return E('Kunci perangkat salah', 401);
    const b = await body();
    if (!num(b.lat, -90, 90) || !num(b.lng, -180, 180)) return E('Koordinat tidak valid', 400);
    const c = await db.prepare('UPDATE units SET lat=?,lng=?,sat=?,rssi=?,spd=?,seen=? WHERE id=?')
      .bind(b.lat, b.lng, b.sat | 0, b.rssi | 0, Math.round(+b.spd) || 0, Date.now(), mt[1]).run();
    return c.meta.changes ? J({ ok: true }) : E('Unit tidak ditemukan', 404);
  }
  return E('Tidak ditemukan', 404);
}

// Worker tidak punya timer, jadi simulasi dijalankan "menyusul" saat ada yang membuka data.
// Unit tanpa telemetri ESP32 bergerak simulasi; unit dengan telemetri nyata tidak disentuh posisinya.
async function tick(env) {
  const db = env.DB, now = Date.now();
  const rs = (await db.prepare('SELECT id,lat,lng,unit FROM requests WHERE st=2 AND cancel=0').all()).results;
  if (!rs.length) return;
  const mm = await db.prepare("SELECT v FROM meta WHERE k='tick'").first(), last = mm ? +mm.v : now - 2000, raw = Math.floor((now - last) / 2000);
  if (raw < 1) return;
  const n = Math.min(raw, 10), us = (await db.prepare('SELECT * FROM units').all()).results;
  const live = u => now - u.seen < 10000, st = [], moved = new Set(), done = new Set();
  for (let i = 0; i < n; i++) for (const r of rs) {
    if (done.has(r.id)) continue;
    const u = us.find(x => x.id == r.unit); if (!u) continue;
    if (hav(u, r) < 0.15) { done.add(r.id); st.push(db.prepare('UPDATE requests SET st=3 WHERE id=? AND st=2').bind(r.id), lg(db, `${u.id} tiba di lokasi ${r.id}`)); continue; }
    if (!live(u)) { u.lat += (r.lat - u.lat) * 0.2; u.lng += (r.lng - u.lng) * 0.2; u.spd = 35 + Math.floor(Math.random() * 15); moved.add(u.id); }
  }
  for (const u of us) if (moved.has(u.id)) st.push(db.prepare('UPDATE units SET lat=?,lng=?,spd=? WHERE id=?').bind(u.lat, u.lng, u.spd, u.id));
  for (const r of rs) if (done.has(r.id)) { const u = us.find(x => x.id == r.unit); if (u && !live(u)) st.push(db.prepare('UPDATE units SET spd=0 WHERE id=?').bind(u.id)); }
  st.push(db.prepare("INSERT OR REPLACE INTO meta VALUES('tick',?)").bind(String(raw > 10 ? now : last + n * 2000)));
  await db.batch(st);
}
