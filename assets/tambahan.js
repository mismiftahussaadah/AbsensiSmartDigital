/* =========================================================================
   tambahan.js — ABSEN SMART v2.0 (file tambahan, TIDAK mengubah app.js)
   Dimuat SETELAH assets/app.js. Isi:
   1. Laporan format mesin absen: Laporan Harian (matriks), Detail Harian, Rekapitulasi
      -> untuk Guru dan Siswa (tombol disisipkan di halaman laporan masing-masing)
   2. Impor guru + akun login secara massal (template CSV)
   ========================================================================= */
(function (global) {
  'use strict';

  var OLEH = 'Supervisor';   // tulisan "Oleh:" pada kaki halaman laporan
  var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  /* ------------------------------ util dasar ------------------------------ */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDow(iso) { var d = new Date(iso + 'T00:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
  function listDates(a, b) {
    var out = [], d = new Date(a + 'T00:00:00Z'), e = new Date(b + 'T00:00:00Z');
    while (d <= e) { out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 86400000); }
    return out;
  }
  function tglID(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); }
  function tglStrip(iso) { return iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4); }
  function tglPanjang(iso) { return parseInt(iso.slice(8, 10), 10) + ' ' + BULAN[parseInt(iso.slice(5, 7), 10) - 1] + ' ' + iso.slice(0, 4); }
  function hariIni() { var d = new Date(); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); }
  function toMin(t) { if (!t) return null; var p = String(t).split(':'); return parseInt(p[0], 10) * 60 + parseInt(p[1] || '0', 10); }
  function hm(min) { if (min == null || min <= 0) return ''; return pad(Math.floor(min / 60)) + '.' + pad(min % 60); }
  function clock(t) { return t ? String(t).slice(0, 5).replace(':', '.') : ''; }
  function jam(min) { if (!min) return ''; var j = Math.round(min / 6) / 10; return String(j).replace('.', ','); }
  function z(n) { return n ? n : ''; }
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }

  /* ------------------------------ koneksi Supabase ------------------------------ */
  function getDb() {
    if (global.__tbhDb) return global.__tbhDb;
    var names = ['supabaseClient', 'supabase_client', 'sb', 'db', 'supa', 'supabaseDb', 'client'];
    for (var i = 0; i < names.length; i++) {
      try {
        var c = (new Function('return typeof ' + names[i] + '!=="undefined"?' + names[i] + ':null'))();
        if (c && typeof c.from === 'function' && typeof c.rpc === 'function') { global.__tbhDb = c; return c; }
      } catch (e) { }
    }
    var cfg = global.APP_CONFIG || {}, url = cfg.SUPABASE_URL, key = cfg.SUPABASE_ANON_KEY;
    if (!url || /GANTI/.test(url) || !key || /GANTI/.test(key)) {
      try {
        for (var k = 0; k < localStorage.length; k++) {
          var v = localStorage.getItem(localStorage.key(k)) || '';
          var mu = v.match(/https:\/\/[a-z0-9-]+\.supabase\.co/), mk = v.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/);
          if (mu && !url) url = mu[0];
          if (mk && !key) key = mk[0];
        }
      } catch (e) { }
    }
    if (!url || !key) throw new Error('Koneksi Supabase tidak ditemukan. Periksa config.js.');
    global.__tbhDb = global.supabase.createClient(url, key);
    return global.__tbhDb;
  }

  async function fetchAll(makeQuery) {
    var out = [], from = 0, step = 1000;
    for (; ;) {
      var r = await makeQuery().range(from, from + step - 1);
      if (r.error) throw r.error;
      out = out.concat(r.data || []);
      if (!r.data || r.data.length < step) break;
      from += step;
    }
    return out;
  }

  /* ------------------------------ jadwal & perhitungan ------------------------------ */
  var LB = null; // batas lembur (menit setelah jam pulang); null = lembur tidak dihitung

  function jadHari(jad, iso) {
    var n = isoDow(iso), d = null;
    if (jad && jad.detail_hari) {
      var dh = jad.detail_hari;
      if (typeof dh === 'string') { try { dh = JSON.parse(dh); } catch (e) { dh = null; } }
      d = dh ? dh[String(n)] : null;
    }
    var masuk, pulang, aktif;
    if (d) {
      aktif = d.aktif !== false;
      masuk = d.masuk || (jad.jam_masuk || '07:30').slice(0, 5);
      pulang = d.pulang || (jad.jam_pulang || '14:00').slice(0, 5);
    } else if (jad) {
      aktif = n !== 7; masuk = (jad.jam_masuk || '07:30').slice(0, 5);
      pulang = (n === 5 && jad.jam_pulang_jumat ? jad.jam_pulang_jumat : jad.jam_pulang || '14:00').slice(0, 5);
    } else { aktif = n !== 7; masuk = '07:30'; pulang = '14:00'; }
    return { aktif: aktif, masuk: masuk, pulang: pulang, tol: jad ? (jad.toleransi_menit || 0) : 0 };
  }

  function hitung(byDate, jad, dates, libur) {
    var r = { hari: [], normal: 0, riil: 0, absen: 0, telat: 0, pc: 0, lembur: 0, lemburHari: 0, ijin: 0, dluar: 0, nin: 0, nout: 0, scan: 0, jamKerja: 0, sakitJam: 0, ijinJam: 0 };
    dates.forEach(function (iso) {
      var h = jadHari(jad, iso), row = byDate[iso] || null, isLibur = libur.indexOf(iso) >= 0;
      var planned = Math.max(0, (toMin(h.pulang) || 0) - (toMin(h.masuk) || 0));
      var e = { iso: iso, kode: '', row: row, h: h, planned: planned, normal: false };
      if (!row) {
        if (!h.aktif) e.kode = 'Mg';
        else if (isLibur) e.kode = 'Lb';
        else { e.kode = 'A'; e.normal = true; e.absen = true; r.normal++; r.absen++; }
        r.hari.push(e); return;
      }
      e.normal = h.aktif && !isLibur; if (e.normal) r.normal++;
      var st = row.status;
      if (st === 'Sakit') { e.kode = 'B'; e.ket = 'Sakit'; r.sakitJam += planned; }
      else if (st === 'Izin') { e.kode = 'T'; e.ket = 'Izin'; r.ijin++; r.ijinJam += planned; }
      else if (st === 'Alpa') { e.kode = 'A'; e.ket = 'Alpa'; e.absen = true; r.absen++; }
      else {
        r.riil++; r.jamKerja += planned;
        var wm = toMin(row.waktu_masuk), wp = toMin(row.waktu_pulang);
        if (st === 'Dinas Luar') { e.kode = '}'; r.dluar++; }
        if (wm != null) {
          r.scan++;
          var jm = toMin(h.masuk);
          if (st !== 'Dinas Luar' && (st === 'Terlambat' || wm > jm + h.tol) && wm > jm) { e.telat = wm - jm; r.telat += e.telat; e.kode += '>'; }
        } else r.nin++;
        if (wp != null) {
          r.scan++;
          var jp = toMin(h.pulang);
          if (st !== 'Dinas Luar' && wp < jp) { e.pc = jp - wp; r.pc += e.pc; e.kode += '<'; }
          if (st !== 'Dinas Luar' && LB != null && wp - (jp + LB) > 0) { e.lem = wp - (jp + LB); r.lembur += e.lem; r.lemburHari++; e.kode += '+'; }
        } else r.nout++;
        e.hadir = (wm != null && wp != null && wp >= wm) ? wp - wm : 0;
      }
      r.hari.push(e);
    });
    return r;
  }

  /* ------------------------------ pengambilan data ------------------------------ */
  async function muat(tipe, dari, sampai, filter) {
    var db = getDb();
    var set = (await db.from('pengaturan_sekolah').select('*').limit(1)).data;
    set = (set && set[0]) || {};
    var jadwal = await fetchAll(function () { return db.from('jadwal').select('*').order('id'); });
    var jadMap = {}; jadwal.forEach(function (j) { jadMap[j.id] = j; });
    var firstJad = jadwal[0] || null;
    var people = [], wali = null;

    if (tipe === 'guru') {
      var gq = function () { var q = db.from('guru').select('*').order('id'); if (filter) q = q.eq('id', filter); return q; };
      var gurus = await fetchAll(gq);
      var abs = await fetchAll(function () {
        var q = db.from('absensi_guru').select('*').gte('tanggal', dari).lte('tanggal', sampai).order('id');
        if (filter) q = q.eq('guru_id', filter); return q;
      });
      var by = {}; abs.forEach(function (a) { (by[a.guru_id] = by[a.guru_id] || {})[a.tanggal] = a; });
      gurus.forEach(function (g) {
        var jid = g.jadwal_id || set.default_jadwal_guru_id;
        people.push({ id: g.id, nama: g.nama, extra: g.nip, group: set.nama_sekolah || 'Sekolah', byDate: by[g.id] || {}, jad: jadMap[jid] || firstJad });
      });
    } else {
      var siswa = await fetchAll(function () {
        var q = db.from('siswa').select('*').order('kelas').order('nama'); if (filter) q = q.eq('kelas', filter); return q;
      });
      var kj = await fetchAll(function () { return db.from('kelas_jadwal').select('*').order('id'); });
      var kjMap = {}; kj.forEach(function (k) { kjMap[k.kelas] = k; });
      var absS = await fetchAll(function () { return db.from('absensi_siswa').select('*').gte('tanggal', dari).lte('tanggal', sampai).order('id'); });
      var byS = {}; absS.forEach(function (a) { (byS[a.siswa_id] = byS[a.siswa_id] || {})[a.tanggal] = a; });
      siswa.forEach(function (s) {
        var k = kjMap[s.kelas];
        people.push({ id: s.id, nama: s.nama, extra: s.nisn, group: 'Kelas ' + s.kelas, byDate: byS[s.id] || {}, jad: (k && jadMap[k.jadwal_id]) || firstJad });
      });
      if (filter && kjMap[filter] && kjMap[filter].wali_kelas) wali = { nama: kjMap[filter].wali_kelas, nip: kjMap[filter].nip_wali || '' };
    }
    return { set: set, people: people, wali: wali };
  }

  /* ------------------------------ render laporan ------------------------------ */
  var CSS = 'body{font-family:Arial,Helvetica,sans-serif;font-size:10px;color:#000;margin:0}' +
    '.pg{page-break-after:always;position:relative}.pg:last-child{page-break-after:auto}' +
    'h1{font-size:15px;text-align:center;margin:0 0 2px}.sub{text-align:center;font-size:11px;margin-bottom:8px}' +
    'table{border-collapse:collapse;width:100%}th,td{border:1px solid #444;padding:2px 3px;text-align:center}' +
    'td.l{text-align:left}th{background:#eee}.grp td{background:#f5f5f5;font-weight:bold;text-align:left}.tot td{font-weight:bold;background:#f5f5f5}' +
    '.mg{background:#ddd}.ft{margin-top:8px;font-size:9px;display:flex;justify-content:space-between}.leg{margin-top:6px;font-size:8px}' +
    '.sign{display:flex;justify-content:space-between;margin-top:26px;font-size:11px}.sign div{width:40%;text-align:center}.sp{height:60px}' +
    '.hd{display:flex;justify-content:space-between;font-size:11px;margin-bottom:6px}';

  function dokumen(judulTab, orient, body) {
    return '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>' + esc(judulTab) + '</title><style>@page{size:A4 ' + orient + ';margin:10mm}' + CSS + '</style></head><body>' + body + '</body></html>';
  }
  function kaki(n) { return '<div class="ft"><span>Oleh: ' + esc(OLEH) + ' &nbsp;&nbsp; ' + hariIni() + '</span><span>Hal. ' + n + '</span></div>'; }
  function chunk(arr, n) { var o = []; for (var i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; }
  function namaId(p) { return esc(p.nama) + '(' + p.id + ')'; }

  function renderHarian(d, dari, sampai, libur) {
    var dates = listDates(dari, sampai), rows = [], lastG = null;
    d.people.forEach(function (p) {
      if (p.group !== lastG) { rows.push({ g: p.group }); lastG = p.group; }
      rows.push({ p: p, r: hitung(p.byDate, p.jad, dates, libur) });
    });
    var judul = d.set.nama_sekolah || 'Sekolah';
    var head1 = '<th rowspan="2" style="min-width:150px">Nama (No. ID)</th>' + dates.map(function (iso) { return '<th style="min-width:15px">' + parseInt(iso.slice(8, 10), 10) + '</th>'; }).join('') +
      ['Normal', 'Riil', 'Absen', 'Trlmbt', 'Plg.Cpt', 'Lmbr', 'Jml.', 'Ijin', 'D.Luar'].map(function (t) { return '<th rowspan="2">' + t + '</th>'; }).join('');
    var head2 = dates.map(function (iso) { return '<th>' + HARI[isoDow(iso) % 7] + '</th>'; }).join('');
    var sub2 = '<tr><th></th>' + '</tr>'; // placeholder tidak dipakai
    var legend = 'Normal=" ", N/In="[", N/Out="]", Absent="A", Late="&gt;", Early="&lt;", OT="+", Dinas Luar="}", Sakit="B", Izin="T", Libur="Lb", Hari tidak aktif="Mg"';
    var span = dates.length + 10;
    var pages = chunk(rows, 20).map(function (pg, i) {
      var tr = pg.map(function (x) {
        if (x.g) return '<tr class="grp"><td colspan="' + span + '">' + esc(x.g) + '</td></tr>';
        var r = x.r;
        var cells = r.hari.map(function (e) { return '<td class="' + (e.kode === 'Mg' ? 'mg' : '') + '">' + esc(e.kode) + '</td>'; }).join('');
        return '<tr><td class="l">' + namaId(x.p) + '</td>' + cells + '<td>' + z(r.normal) + '</td><td>' + z(r.riil) + '</td><td>' + z(r.absen) + '</td><td>' + z(r.telat) + '</td><td>' + z(r.pc) + '</td><td>' + z(r.lemburHari) + '</td><td>' + jam(r.lembur) + '</td><td>' + z(r.ijin) + '</td><td>' + z(r.dluar) + '</td></tr>';
      }).join('');
      return '<div class="pg"><h1>Laporan Harian (' + esc(judul) + ')</h1><div class="sub">Dari ' + tglStrip(dari) + ' s/d ' + tglStrip(sampai) + '</div>' +
        '<table style="font-size:9px"><thead><tr>' + head1 + '</tr><tr>' + head2 + '</tr></thead><tbody>' + tr + '</tbody></table><div class="leg">' + legend + '</div>' + kaki(i + 1) + '</div>';
    });
    return dokumen('Laporan Harian', 'landscape', pages.join(''));
  }

  function renderDetail(d, dari, sampai, libur) {
    var dates = listDates(dari, sampai), n = 0;
    var pages = d.people.map(function (p) {
      var r = hitung(p.byDate, p.jad, dates, libur);
      var tr = r.hari.filter(function (e) { return e.normal || e.row; }).map(function (e) {
        var row = e.row, h = e.h;
        if (!row) return '<tr><td>' + tglID(e.iso) + '</td><td>' + clock(h.masuk) + '</td><td>' + clock(h.pulang) + '</td><td></td><td></td><td></td><td></td><td></td><td>' + hm(e.planned) + '</td><td><i>Absen</i></td></tr>';
        var jh = e.ket ? '<i>' + e.ket + '</i>' : hm(e.hadir);
        return '<tr><td>' + tglID(e.iso) + '</td><td>' + clock(h.masuk) + '</td><td>' + clock(h.pulang) + '</td><td>' + clock(row.waktu_masuk) + '</td><td>' + clock(row.waktu_pulang) + '</td><td>' + z(e.telat) + '</td><td>' + z(e.pc) + '</td><td>' + hm(e.lem) + '</td><td>' + hm(e.planned) + '</td><td>' + jh + '</td></tr>';
      }).join('');
      n++;
      return '<div class="pg"><h1>Laporan Detail Harian</h1>' +
        '<div class="hd"><div>Nama<br><b>' + esc(p.nama) + '</b></div><div>No. ID<br><b>' + p.id + '</b></div><div>Periode Waktu<br>Dari ' + tglStrip(dari) + ' s/d ' + tglStrip(sampai) + '</div></div>' +
        '<table><thead><tr><th rowspan="2">Tanggal</th><th colspan="2">Jadwal</th><th colspan="2">Scan</th><th rowspan="2">Terlambat<br>(menit)</th><th rowspan="2">Plg Cpt<br>(menit)</th><th rowspan="2">Lembur</th><th rowspan="2">Jam Kerja</th><th rowspan="2">Jml Hadir</th></tr>' +
        '<tr><th>Jam Masuk</th><th>Jam Pulang</th><th>Scan Masuk</th><th>Scan Keluar</th></tr></thead><tbody>' + tr + '</tbody></table>' + kaki(n) + '</div>';
    });
    return dokumen('Laporan Detail Harian', 'portrait', pages.join(''));
  }

  function renderRekap(d, dari, sampai, libur, ttd) {
    var dates = listDates(dari, sampai), groups = [], map = {};
    d.people.forEach(function (p) {
      if (!map[p.group]) { map[p.group] = { nama: p.group, list: [] }; groups.push(map[p.group]); }
      map[p.group].list.push({ p: p, r: hitung(p.byDate, p.jad, dates, libur) });
    });
    var keys = ['normal', 'riil', 'absen', 'telat', 'pc', 'lembur', 'ijin', 'dluar', 'nin', 'nout', 'scan', 'jamKerja', 'sakitJam', 'ijinJam'];
    function kolom(r, namaCell, idCell) {
      var pct = r.normal ? Math.min(100, Math.round(r.riil / r.normal * 100)) : 0;
      return '<td class="l">' + namaCell + '</td><td>' + idCell + '</td><td>' + z(r.normal) + '</td><td>' + z(r.riil) + '</td><td>' + z(r.absen) + '</td><td>' + z(r.telat) + '</td><td>' + z(r.pc) + '</td><td>' + jam(r.lembur) + '</td><td>' + z(r.ijin) + '</td><td>' + z(r.dluar) + '</td><td>' + z(r.nin) + '</td><td>' + z(r.nout) + '</td><td>' + z(r.scan) + '</td><td>' + jam(r.jamKerja) + '</td><td>' + jam(r.sakitJam) + '</td><td></td><td>' + jam(r.ijinJam) + '</td><td>' + pct + '</td>';
    }
    function jumlah(list) { var t = {}; keys.forEach(function (k) { t[k] = 0; }); list.forEach(function (x) { keys.forEach(function (k) { t[k] += x.r[k]; }); }); return t; }
    var rows = [];
    groups.forEach(function (g) {
      rows.push('<tr class="grp"><td colspan="18">' + esc(g.nama) + '</td></tr>');
      g.list.forEach(function (x) { rows.push('<tr>' + kolom(x.r, esc(x.p.nama), x.p.id) + '</tr>'); });
      rows.push('<tr class="tot">' + kolom(jumlah(g.list), 'Total:', g.list.length) + '</tr>');
    });
    var all = []; groups.forEach(function (g) { all = all.concat(g.list); });
    rows.push('<tr class="tot">' + kolom(jumlah(all), 'Grand Total:', all.length) + '</tr>');
    var judul = d.set.nama_sekolah || 'Sekolah';
    var head = '<tr><th rowspan="2">Nama</th><th rowspan="2">No. ID</th><th>Normal</th><th>Riil</th><th>Absen</th><th>Trlmbt</th><th>Plg.Cpt</th><th>Lmbr</th><th>Jml.Ijin</th><th>D.Luar</th><th>N/In</th><th>N/Out</th><th>Scan</th><th>Jam Kerja</th><th>Sakit</th><th>Cuti</th><th>Ijin</th><th>%</th></tr>' +
      '<tr><th>Hari</th><th>Hari</th><th>Hari</th><th>Menit</th><th>Menit</th><th>Jam</th><th>Hari</th><th>Hari</th><th></th><th></th><th></th><th>Jam</th><th>Jam</th><th>Jam</th><th>Jam</th><th>Hari</th></tr>';
    var pages = chunk(rows, 22), last = pages.length - 1;
    var sign = '<div class="sign"><div>&nbsp;<br>' + esc(ttd.label) + '<div class="sp"></div><b><u>' + esc(ttd.nama || '( .............................. )') + '</u></b><br>' + (ttd.nip ? 'NIP. ' + esc(ttd.nip) : '') + '</div>' +
      '<div>' + esc(d.set.kota_ttd || '') + ', ' + tglPanjang(sampai) + '<br>Kepala Madrasah<br>' + esc(judul) + '<div class="sp" style="height:44px"></div><b><u>' + esc(d.set.nama_kepsek || '') + '</u></b><br>' + (d.set.nip_kepsek && d.set.nip_kepsek !== '-' ? 'NIP. ' + esc(d.set.nip_kepsek) : '') + '</div></div>';
    var html = pages.map(function (pg, i) {
      return '<div class="pg"><h1>Laporan Rekapitulasi (' + esc(judul) + ')</h1><div class="sub">Dari ' + tglStrip(dari) + ' s/d ' + tglStrip(sampai) + '</div>' +
        '<table style="font-size:9px"><thead>' + head + '</thead><tbody>' + pg.join('') + '</tbody></table>' + (i === last ? sign : '') + kaki(i + 1) + '</div>';
    }).join('');
    return dokumen('Laporan Rekapitulasi', 'landscape', html);
  }

  /* ------------------------------ aksi tombol laporan ------------------------------ */
  async function cetak(tipe, jenis) {
    var dari = ($(tipe === 'guru' ? 'lapGuruDari' : 'lapSiswaDari') || {}).value;
    var sampai = ($(tipe === 'guru' ? 'lapGuruSampai' : 'lapSiswaSampai') || {}).value;
    var filter = ($(tipe === 'guru' ? 'lapGuruFilterId' : 'lapSiswaKelas') || {}).value || '';
    if (tipe === 'guru' && filter) filter = parseInt(filter, 10);
    if (!dari || !sampai) { alert('Isi dulu "Dari Tanggal" dan "Sampai Tanggal".'); return; }
    if (dari > sampai) { alert('Tanggal awal tidak boleh melebihi tanggal akhir.'); return; }
    if (jenis === 'harian' && listDates(dari, sampai).length > 31) { alert('Laporan Harian (matriks) maksimal 31 hari. Gunakan Rekapitulasi atau perkecil rentang tanggal.'); return; }

    var lib = ($('tbhLibur_' + tipe) || {}).value || '', ats = ($('tbhAtasan_' + tipe) || {}).value || '', nip = ($('tbhNip_' + tipe) || {}).value || '';
    var lb = (($('tbhLembur_' + tipe) || {}).value || '').trim(); lsSet('tbh_lembur', lb); LB = /^\d+$/.test(lb) ? parseInt(lb, 10) : null;
    lsSet('tbh_libur_' + tipe, lib); lsSet('tbh_atasan', ats); lsSet('tbh_nip_atasan', nip);
    var libur = lib.split(/[\s,;]+/).filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); });

    var w = window.open('', '_blank');
    if (!w) { alert('Izinkan pop-up untuk mencetak laporan.'); return; }
    w.document.write('<p style="font-family:Arial;padding:20px">Memuat laporan...</p>');
    try {
      var d = await muat(tipe, dari, sampai, filter);
      if (!d.people.length) { w.document.body.innerHTML = '<p style="font-family:Arial;padding:20px">Tidak ada data untuk dicetak.</p>'; return; }
      var html;
      if (jenis === 'harian') html = renderHarian(d, dari, sampai, libur);
      else if (jenis === 'detail') html = renderDetail(d, dari, sampai, libur);
      else {
        var ttd = (tipe === 'siswa' && d.wali) ? { label: 'Wali Kelas', nama: d.wali.nama, nip: d.wali.nip } : { label: 'Atasan Langsung', nama: ats, nip: nip };
        html = renderRekap(d, dari, sampai, libur, ttd);
      }
      w.document.open(); w.document.write(html); w.document.close();
      setTimeout(function () { w.focus(); w.print(); }, 500);
    } catch (e) {
      w.document.body.innerHTML = '<p style="font-family:Arial;padding:20px;color:#b00">Gagal memuat laporan: ' + esc(e.message || e) + '</p>';
    }
  }

  /* ------------------------------ CSV ------------------------------ */
  function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    var first = text.split(/\r?\n/)[0] || '';
    var c = first.split(',').length, s = first.split(';').length, t = first.split('\t').length;
    var delim = (s > c && s >= t) ? ';' : (t > c ? '\t' : ',');
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }
  function unduh(nama, isi) {
    var blob = new Blob(['\uFEFF' + isi], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function templat() {
    unduh('template_guru.csv', 'NIP,Nama,Jabatan,Password,Jadwal\r\n198501012010011001,"Ahmad Fauzi, S.Pd",Guru IPA,guru123,\r\n199005122015022002,"Rina Marlina, S.Pd",Guru Matematika,guru123,Reguler Pagi\r\n');
  }
  function kolomIdx(header, alias) {
    for (var i = 0; i < header.length; i++) { var h = String(header[i]).toLowerCase().replace(/[^a-z]/g, ''); if (alias.indexOf(h) >= 0) return i; }
    return -1;
  }
  function bersihId(v) { return String(v == null ? '' : v).trim().replace(/^'/, ''); }
  function notasiIlmiah(v) { return /^\d+([.,]\d+)?e\+?\d+$/i.test(v); }

  /* ------------------------------ impor guru + akun massal ------------------------------ */
  function bukaModalGuru() {
    if (!$('modalImportGuru')) {
      var m = document.createElement('div');
      m.id = 'modalImportGuru'; m.className = 'modal-backdrop no-print';
      m.setAttribute('onclick', "if(event.target.id==='modalImportGuru') closeModal('modalImportGuru')");
      m.innerHTML = '<div class="modal-dialog"><div class="modal-head"><div class="modal-head-title">📥 Impor Massal Guru + Akun Login (CSV)</div>' +
        '<button type="button" class="modal-close-btn" onclick="closeModal(\'modalImportGuru\')" aria-label="Tutup">&times;</button></div>' +
        '<div class="modal-body"><p style="font-size:13.5px;color:var(--text-muted);margin-bottom:10px">Kolom: <code>NIP,Nama,Jabatan,Password,Jadwal</code>. NIP menjadi username login. Password kosong = <code>guru123</code>. Jadwal (nama jadwal) boleh kosong = ikut jadwal default.</p>' +
        '<p style="font-size:12.5px;color:var(--text-muted);margin-bottom:10px">Tips Excel: format kolom NIP sebagai <b>Text</b> agar angka nol di depan dan digit panjang tidak berubah.</p>' +
        '<button type="button" class="btn btn-outline btn-sm" onclick="TBH.templat()">⬇️ Unduh Template CSV</button>' +
        '<div class="form-group" style="margin-top:12px"><label for="fileCsvGuru">Pilih File CSV</label><input type="file" id="fileCsvGuru" accept=".csv" class="form-control"></div>' +
        '<div id="tbhHasilGuru" style="margin-top:12px;font-size:12.5px;max-height:220px;overflow:auto"></div></div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-outline" onclick="closeModal(\'modalImportGuru\')">Tutup</button>' +
        '<button type="button" id="btnImportGuru" class="btn btn-supa" onclick="TBH.imporGuru()">⬆️ Unggah & Impor</button></div></div>';
      document.body.appendChild(m);
    }
    if (typeof global.openModal === 'function') global.openModal('modalImportGuru'); else $('modalImportGuru').classList.add('open');
  }

  async function imporGuru() {
    var f = $('fileCsvGuru'), box = $('tbhHasilGuru'), btn = $('btnImportGuru');
    if (!f.files || !f.files[0]) { box.innerHTML = '<b style="color:#b00">Pilih file CSV terlebih dahulu.</b>'; return; }
    btn.disabled = true; btn.textContent = 'Memproses...';
    try {
      var db = getDb(), rows = parseCsv(await f.files[0].text());
      var iN = 0, iNa = 1, iJb = 2, iP = 3, iJd = 4, start = 0;
      if (rows.length && kolomIdx(rows[0], ['nip', 'username']) >= 0) {
        start = 1; var h = rows[0];
        iN = kolomIdx(h, ['nip', 'username']); iNa = kolomIdx(h, ['nama', 'namaguru']); iJb = kolomIdx(h, ['jabatan', 'mapel', 'jabatanmapel']); iP = kolomIdx(h, ['password', 'katasandi']); iJd = kolomIdx(h, ['jadwal', 'namajadwal']);
        if (iNa < 0) throw new Error('Header harus memuat kolom NIP dan Nama.');
      }
      var jd = (await db.from('jadwal').select('id,nama_jadwal')).data || [], jdMap = {};
      jd.forEach(function (j) { jdMap[String(j.nama_jadwal).trim().toLowerCase()] = j.id; });
      var ok = 0, gagal = [], seen = {};
      for (var i = start; i < rows.length; i++) {
        var r = rows[i], no = i + 1;
        var nip = bersihId(r[iN]), nama = bersihId(r[iNa]), jab = iJb >= 0 ? bersihId(r[iJb]) : '', pw = iP >= 0 ? bersihId(r[iP]) : '', jn = iJd >= 0 ? bersihId(r[iJd]).toLowerCase() : '';
        if (!nip || !nama) { gagal.push('Baris ' + no + ': NIP/Nama kosong'); continue; }
        if (notasiIlmiah(nip)) { gagal.push('Baris ' + no + ': NIP terbaca notasi ilmiah (format kolom sebagai Text)'); continue; }
        if (seen[nip]) { gagal.push('Baris ' + no + ': NIP ganda di file (' + nip + ')'); continue; }
        seen[nip] = 1;
        var jid = null; if (jn) { jid = jdMap[jn]; if (!jid) { gagal.push('Baris ' + no + ': jadwal "' + jn + '" tidak ditemukan'); continue; } }
        var res = await db.rpc('rpc_add_guru', { p_nip: nip, p_nama: nama, p_jabatan: jab || 'Guru', p_password: pw || 'guru123', p_jadwal_id: jid });
        if (res.error) gagal.push('Baris ' + no + ' (' + nip + '): ' + res.error.message);
        else if (res.data && res.data.status === 'error') gagal.push('Baris ' + no + ' (' + nip + '): ' + res.data.message);
        else ok++;
        box.innerHTML = 'Memproses... ' + (i - start + 1) + ' / ' + (rows.length - start);
      }
      box.innerHTML = '<b style="color:#0a7a3d">Selesai.</b> Guru + akun berhasil dibuat: <b>' + ok + '</b>. Gagal: <b>' + gagal.length + '</b>.' +
        (gagal.length ? '<ul style="margin:6px 0 0 16px">' + gagal.slice(0, 50).map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul>' : '') +
        '<div style="margin-top:8px"><button type="button" class="btn btn-primary btn-sm" onclick="location.reload()">Muat Ulang Daftar</button></div>';
    } catch (e) { box.innerHTML = '<b style="color:#b00">Gagal impor:</b> ' + esc(e.message || e); }
    finally { btn.disabled = false; btn.textContent = '⬆️ Unggah & Impor'; }
  }

  /* ------------------------------ sisipan tampilan ------------------------------ */
  function panel(tipe) {
    var btn = function (j, t) { return '<button type="button" class="btn btn-outline" onclick="TBH.cetak(\'' + tipe + '\',\'' + j + '\')">' + t + '</button>'; };
    return '<div class="tbh-panel" style="margin-top:14px;border-top:1px dashed var(--border);padding-top:12px">' +
      '<div style="font-size:12.5px;font-weight:700;margin-bottom:8px">📑 Cetak Format Mesin Absen (Harian / Detail Harian / Rekapitulasi)</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:10px">' +
      '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Tanggal Libur (YYYY-MM-DD, pisah koma)</label><input type="text" id="tbhLibur_' + tipe + '" class="form-control" style="min-width:260px" placeholder="2026-12-25, 2026-12-31" value="' + esc(lsGet('tbh_libur_' + tipe)) + '"></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Lembur mulai (menit setelah jam pulang)</label><input type="number" min="0" id="tbhLembur_' + tipe + '" class="form-control" style="width:150px" placeholder="kosong = tanpa lembur" value="' + esc(lsGet('tbh_lembur')) + '"></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">Atasan Langsung (TTD Rekapitulasi)</label><input type="text" id="tbhAtasan_' + tipe + '" class="form-control" value="' + esc(lsGet('tbh_atasan')) + '"></div>' +
      '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px">NIP Atasan</label><input type="text" id="tbhNip_' + tipe + '" class="form-control" value="' + esc(lsGet('tbh_nip_atasan')) + '"></div></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px">' + btn('harian', '🖨️ Laporan Harian') + btn('detail', '🖨️ Detail Harian') + btn('rekap', '🖨️ Rekapitulasi') + '</div></div>';
  }

  function injeksi() {
    [['guru', 'view-laporan-guru'], ['siswa', 'view-laporan-siswa']].forEach(function (p) {
      var sec = $(p[1]); if (!sec || sec.querySelector('.tbh-panel')) return;
      var card = sec.querySelector('.card.no-print'); if (!card) return;
      card.insertAdjacentHTML('beforeend', panel(p[0]));
    });
    var tg = $('admin-tab-guru');
    if (tg && !$('btnTbhImporGuru')) {
      var b0 = tg.querySelector('.card-header button');
      if (b0) b0.insertAdjacentHTML('afterend', '<button type="button" id="btnTbhImporGuru" class="btn btn-outline" onclick="TBH.bukaImporGuru()">📥 Impor Guru + Akun (CSV)</button>');
    }
  }

  global.TBH = { cetak: cetak, templat: templat, bukaImporGuru: bukaModalGuru, imporGuru: imporGuru, _t: { setLB: function (v) { LB = v; }, hitung: hitung, parseCsv: parseCsv, jadHari: jadHari, renderHarian: renderHarian, renderDetail: renderDetail, renderRekap: renderRekap } };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injeksi); else injeksi();
  }
})(typeof window !== 'undefined' ? window : globalThis);
