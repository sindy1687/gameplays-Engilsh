/* =====================================================================
   星語魔法學院連線（2026/12/25）
   - 英打世界的「星星」＝星語魔法學院的「金幣」（同一個餘額，以星語的雲端為準）
   - 學生在首頁左下角按「🔗 星語」，輸入星語帳號和密碼綁定一次（密碼只送給星語的雲端，不會存在這台裝置）
   - 綁定後：這台裝置的星星變動會記成「交易」（每筆有編號，重送也只算一次）送給星語的雲端；
     星語那邊的金幣有變動（在星語或數學世界花掉、賺到），回到這裡時星星也會跟著變
   - 星語的雲端每天最多接受從英打世界增加 5000 顆（超過的不算）；花費沒有上限
   - 只有老師（超級GM）可以解除綁定
   ===================================================================== */
(function () {
  'use strict';
  var URL = 'https://script.google.com/macros/s/AKfycbwHLQ4Fehg_ZfncftW52UHGmAPKC4tpR5IXRUmwAtgJvEJ04OGW8y3gND90jQQApfr1pg/exec';
  var KL = 'xyLink', KQ = 'xyLinkQ', KE = 'xyLinkEver', KS = 'totalStars', EVERY = 60000;
  var busy = null, timer = 0;

  function rd(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function wr(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function stars() { var v = Math.floor(Number(localStorage.getItem(KS))); return isFinite(v) && v >= 0 ? v : null; }
  function setStars(n) {
    n = Math.max(0, Math.floor(n));
    var old = localStorage.getItem(KS);
    localStorage.setItem(KS, String(n));
    try { if (typeof window.updateStarsDisplay === 'function') window.updateStarsDisplay(); } catch (e) {}
    try { window.dispatchEvent(new StorageEvent('storage', { key: KS, oldValue: old, newValue: String(n) })); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('xingyuStars', { detail: { stars: n } })); } catch (e) {}
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function link() { var L = rd(KL, null); return L && L.u && L.tok && L.wid ? L : null; }
  function wname() { return String(localStorage.getItem('playerName') || localStorage.getItem('currentUser') || '').slice(0, 30); }
  function opId() { return 'ty-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
  function post(body, keep) {
    return fetch(URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), keepalive: !!keep })
      .then(function (r) { return r.json(); });
  }

  /** 把「上次對過帳之後」的星星變動記成一筆交易（還沒送出的交易留在 xyLinkQ） */
  function queueLocal(L) {
    var cur = stars(); if (cur == null) return;
    var d = cur - (+L.base || 0); if (!d) return;
    var Q = rd(KQ, []); Q.push({ id: opId(), d: d }); wr(KQ, Q);
    L.base = cur; wr(KL, L);
  }

  /** 和星語的雲端對帳；回傳 Promise（同時只會有一個在跑） */
  function sync(opt) {
    opt = opt || {};
    var L = link(); if (!L) return Promise.resolve({ skip: true });
    if (busy) return busy;
    queueLocal(L);
    var Q = rd(KQ, []), send = Q.slice(0, 50);
    busy = post({ action: 'xwSync', world: 'type', username: L.u, token: L.tok, wid: L.wid, wname: wname(), ops: send }, opt.keep).then(function (j) {
      if (j && j.unlinked) { localStorage.removeItem(KL); localStorage.removeItem(KQ); paintChip(); toast('星語帳號的綁定已經失效（可能是老師解除了綁定），請重新綁定'); return j; }
      if (!j || !j.success) throw new Error((j && j.message) || '星語的雲端沒有回應');
      var L2 = link(); if (!L2 || L2.tok !== L.tok) return j; // 對帳途中換了綁定：這次的結果不用
      var done = {}; (j.done || []).forEach(function (id) { done[id] = 1; });
      var rest = rd(KQ, []).filter(function (o) { return !done[o.id]; }); wr(KQ, rest);
      var pend = rest.reduce(function (s, o) { return s + (+o.d || 0); }, 0);
      var cur = stars(), extra = cur == null ? 0 : cur - (+L2.base || 0); // 對帳途中又有的變動，下次再送
      L2.base = Math.max(0, (+j.coin || 0) + pend); L2.last = Date.now(); L2.coin = +j.coin || 0; wr(KL, L2);
      if (cur == null || L2.base + extra !== cur) setStars(L2.base + extra);
      if (j.cut) toast('今天從英打世界增加的星星已經到上限（' + fmt(j.cap) + ' 顆），超過的 ' + fmt(j.cut) + ' 顆沒有算進去，明天再繼續加油！');
      if (j.clamp) toast('星語的金幣不夠扣，已經扣到 0');
      paintChip();
      return j;
    }).catch(function (e) { if (opt.loud) toast('⚠️ 同步失敗：' + (e.message || '連不上星語的雲端') + '（星星會保留，下次再送）'); return { error: e }; })
      .then(function (r) { busy = null; return r; });
    return busy;
  }

  function bind(u, p) {
    var cur = stars() || 0, ever = !!rd(KE, false);
    return post({ action: 'xwLink', world: 'type', username: u, password: p, wname: wname(), leaves: ever ? 0 : cur }).then(function (j) {
      if (!j || !j.success) throw new Error((j && j.message) || '星語的雲端沒有回應');
      wr(KL, { u: j.name || u, tok: j.token, wid: j.wid, base: +j.coin || 0, coin: +j.coin || 0, at: Date.now(), last: Date.now() });
      wr(KE, true); localStorage.removeItem(KQ); // 以前留下、還沒送出的交易不要了：星星直接改成星語的金幣數量
      if (!timer) timer = setInterval(tick, EVERY);
      setStars(+j.coin || 0);
      paintChip();
      return j;
    });
  }

  /* ---------------- 畫面 ---------------- */
  function css() {
    if (document.getElementById('xyCss')) return;
    var s = document.createElement('style'); s.id = 'xyCss';
    s.textContent = '#xyChip{position:fixed;left:12px;bottom:12px;z-index:9990;border:0;border-radius:999px;padding:8px 14px;font-weight:800;font-size:14px;cursor:pointer;background:#6b45c8;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.35);font-family:inherit}' +
      '#xyChip.on{background:#1d7a4a}' +
      '.xy-ov{position:fixed;inset:0;z-index:9995;background:rgba(10,8,30,.65);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.xy-box{width:min(460px,100%);max-height:90vh;overflow:auto;background:#fbf7ff;color:#2c1a5a;border-radius:18px;padding:18px 20px;box-shadow:0 12px 40px rgba(0,0,0,.45);font-family:inherit;text-align:left}' +
      '.xy-box h3{margin:0 0 10px;font-size:20px;display:flex;align-items:center;gap:8px}.xy-box h3 span{flex:1}' +
      '.xy-box p{margin:6px 0;font-size:14px;line-height:1.55;color:#4a3a76}.xy-box b{color:#2c1a5a}' +
      '.xy-box label{display:block;margin:10px 0 4px;font-weight:700;font-size:14px}' +
      '.xy-box input{width:100%;box-sizing:border-box;padding:9px 11px;border:2px solid #d9cbf6;border-radius:10px;font-size:16px;background:#fff;color:#2c1a5a}' +
      '.xy-row{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}.xy-btn{flex:1;border:0;border-radius:999px;padding:10px 14px;font-weight:800;font-size:15px;cursor:pointer;background:#6b45c8;color:#fff}' +
      '.xy-btn.gh{background:#e6dcfb;color:#3a1f70}.xy-btn[disabled]{opacity:.6;cursor:default}' +
      '.xy-x{border:0;background:#e6dcfb;color:#3a1f70;border-radius:999px;width:32px;height:32px;font-size:16px;cursor:pointer}' +
      '.xy-msg{font-weight:700;font-size:14px;margin-top:10px}.xy-msg.err{color:#b3261e}.xy-msg.ok{color:#1d7a4a}' +
      '.xy-note{background:#fff6dc;border:1px solid #f1d98a;border-radius:10px;padding:8px 10px}' +
      '.xy-toast{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:9999;background:#2c1a5a;color:#fff;padding:10px 16px;border-radius:12px;font-size:14px;max-width:90vw;box-shadow:0 6px 20px rgba(0,0,0,.4)}';
    document.head.appendChild(s);
  }
  function toast(t) { css(); var d = document.createElement('div'); d.className = 'xy-toast'; d.textContent = t; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 5000); }
  function paintChip() {
    if (!document.body) return;
    css();
    var b = document.getElementById('xyChip');
    if (!b) { b = document.createElement('button'); b.id = 'xyChip'; b.type = 'button'; b.onclick = openBox; document.body.appendChild(b); }
    var L = link();
    b.className = L ? 'on' : '';
    b.textContent = L ? '🔗 星語：' + L.u : '🔗 綁定星語帳號';
    b.title = L ? '星星和星語金幣共用中' : '綁定後，英打世界的星星和星語魔法學院的金幣會共用';
  }
  function tstr(t) { var d = new Date(t); return t && !isNaN(d) ? (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : '—'; }
  function openBox() {
    css();
    var ov = document.createElement('div'); ov.className = 'xy-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', '星語魔法學院連線');
    document.body.appendChild(ov);
    var close = function () { ov.remove(); document.removeEventListener('keydown', key); }, key = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key); ov.onclick = function (e) { if (e.target === ov) close(); };
    var L = link(), cur = stars() || 0;
    if (L) {
      var pend = rd(KQ, []).length;
      ov.innerHTML = '<div class="xy-box"><h3><span>🔗 星語魔法學院連線</span><button type="button" class="xy-x" aria-label="關閉">✕</button></h3>' +
        '<p>已綁定星語帳號 <b>' + esc(L.u) + '</b></p>' +
        '<p>英打世界的星星 ⭐ <b>' + fmt(cur) + '</b> ＝ 星語的金幣（同一個錢包）</p>' +
        '<p>最後同步：' + tstr(L.last) + (pend ? '・還有 ' + pend + ' 筆等待送出' : '') + '</p>' +
        '<p class="xy-note">在星語或數學世界花掉、賺到的金幣，回到這裡時星星也會跟著變。每天最多從英打世界增加 5,000 顆。要解除綁定請找老師。</p>' +
        '<div class="xy-row"><button type="button" class="xy-btn xy-sync">🔄 立即同步</button><button type="button" class="xy-btn gh xy-cl">關閉</button></div><div class="xy-msg"></div></div>';
      ov.querySelector('.xy-sync').onclick = function () {
        var b = this, m = ov.querySelector('.xy-msg'); b.disabled = true; m.className = 'xy-msg'; m.textContent = '同步中…';
        sync({}).then(function (r) {
          b.disabled = false;
          if (r && r.error) { m.className = 'xy-msg err'; m.textContent = '⚠️ ' + (r.error.message || '連不上星語的雲端') + '（星星會保留，下次再送）'; }
          else if (r && r.unlinked) { close(); }
          else { close(); openBox(); }
        });
      };
    } else {
      ov.innerHTML = '<div class="xy-box"><h3><span>🔗 綁定星語帳號</span><button type="button" class="xy-x" aria-label="關閉">✕</button></h3>' +
        '<p>綁定後，英打世界的 <b>星星</b> 和星語魔法學院的 <b>金幣</b> 會變成同一個錢包，在哪裡賺、在哪裡花都可以。</p>' +
        '<p class="xy-note">第一次綁定時，這台裝置現在的 ⭐ <b>' + fmt(cur) + '</b> 顆星星會加進星語金幣。<br>如果這個星語帳號已經在別台裝置綁定過英打世界，這台裝置的星星就不會再加進去，會直接改成星語的金幣數量。</p>' +
        '<form class="xy-f"><label for="xyU">星語帳號</label><input id="xyU" autocomplete="username" maxlength="40" required>' +
        '<label for="xyP">星語密碼</label><input id="xyP" type="password" autocomplete="current-password" maxlength="64" required>' +
        '<p style="font-size:12px">密碼只會送到星語魔法學院的雲端確認，不會存在這台裝置。</p>' +
        '<div class="xy-row"><button type="submit" class="xy-btn">綁定</button><button type="button" class="xy-btn gh xy-cl">取消</button></div></form><div class="xy-msg"></div></div>';
      ov.querySelector('.xy-f').onsubmit = function (e) {
        e.preventDefault();
        var u = ov.querySelector('#xyU').value.trim(), p = ov.querySelector('#xyP').value, m = ov.querySelector('.xy-msg'), sb = ov.querySelector('[type=submit]');
        if (!u || !p) return;
        sb.disabled = true; m.className = 'xy-msg'; m.textContent = '連線中…';
        bind(u, p).then(function (j) {
          ov.querySelector('#xyP').value = '';
          m.className = 'xy-msg ok';
          m.textContent = '✅ 綁定成功！' + (j.first ? (j.imported ? '帶入了 ' + fmt(j.imported) + ' 顆星星。' : '') : '這個帳號之前就綁定過英打世界，') + '現在的星星 ⭐ ' + fmt(j.coin) + '（＝星語金幣）';
          ov.querySelector('.xy-f').remove();
          setTimeout(close, 4000);
        }).catch(function (er) { sb.disabled = false; m.className = 'xy-msg err'; m.textContent = '⚠️ ' + (er.message || '綁定失敗'); });
      };
    }
    ov.querySelector('.xy-x').onclick = close;
    ov.querySelectorAll('.xy-cl').forEach(function (b) { b.onclick = close; });
  }

  function tick() { if (document.visibilityState !== 'hidden' && link()) sync({}); }
  function boot() {
    paintChip();
    if (!link()) return;
    setTimeout(function () { sync({}); }, 1500);
    timer = setInterval(tick, EVERY);
  }
  document.addEventListener('visibilitychange', function () {
    if (!link()) return;
    if (document.visibilityState === 'hidden') sync({ keep: true }); else sync({});
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.XingyuLink = { sync: sync, open: openBox, linked: function () { return !!link(); } };
})();
