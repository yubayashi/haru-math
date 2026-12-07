/* ゲームふうの見た目と演出。ページの record() と showResult() を包むだけで、問題の中身・採点・送信は変えない */
(function () {
  if (typeof record !== 'function' || typeof tracking === 'undefined') return;
  document.body.classList.add('g');

  const lessonId = typeof LESSON_ID !== 'undefined' ? LESSON_ID : location.pathname.split('/').pop();
  const total = () => (typeof TOTAL_Q !== 'undefined' ? TOTAL_Q : Object.keys(tracking).length);
  const solved = () => Object.values(tracking).filter(t => t.correct);
  const coinsNow = () => solved().length * 10;   // まちがえても へらさない（1問 10まい）
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  /* ---- 音 ---- */
  let soundOn = store.get('g-sound', true), ac = null;
  function tone(freqs, dur, type, vol) {
    if (!soundOn) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = ac.currentTime;
      freqs.forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), t = t0 + i * dur;
        o.type = type || 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
      });
    } catch (e) {}
  }
  const sfx = {
    ok: () => tone([784, 1175], 0.09),
    ng: () => tone([220, 175], 0.11, 'square', 0.035),
    stage: () => tone([523, 659, 784, 1047], 0.09),
    clear: () => tone([523, 659, 784, 1047, 784, 1047, 1319], 0.12),
  };

  /* ---- 上のバー ---- */
  const hud = document.createElement('div');
  hud.className = 'g-hud';
  hud.innerHTML = '<div class="g-hud-in">' +
    '<span class="g-coinbox" id="g-coinbox">🪙 <b id="g-coins">0</b></span>' +
    '<div class="g-road"><div class="g-fill" id="g-fill"></div><span class="g-runner" id="g-runner">🏃</span><span class="g-goal">🏁</span></div>' +
    '<span>⭐ <b id="g-done">0</b>/' + total() + '</span>' +
    '<button class="g-snd" id="g-snd" title="おと">' + (soundOn ? '🔊' : '🔇') + '</button></div>';
  document.body.prepend(hud);
  document.getElementById('g-snd').onclick = function () {
    soundOn = !soundOn; store.set('g-sound', soundOn); this.textContent = soundOn ? '🔊' : '🔇';
  };
  function updateHud() {
    const n = solved().length, p = Math.min(100, Math.round(n / Math.max(1, total()) * 100));
    document.getElementById('g-coins').textContent = coinsNow();
    document.getElementById('g-done').textContent = n;
    document.getElementById('g-fill').style.width = p + '%';
    document.getElementById('g-runner').style.left = p + '%';
    const cb = document.getElementById('g-coinbox');
    cb.classList.remove('g-bump'); void cb.offsetWidth; cb.classList.add('g-bump');
  }

  /* ---- ステージの札 ---- */
  let stageNo = 0;
  document.querySelectorAll('.page > .card').forEach(card => {
    const tag = document.createElement('span');
    if (card.querySelector('.result-box')) { tag.className = 'g-stage goal'; tag.textContent = 'GOAL 🏁'; }
    else if (card.querySelector('.practice-q')) { tag.className = 'g-stage'; tag.textContent = 'STAGE ' + (++stageNo); }
    else { tag.className = 'g-stage hint'; tag.textContent = 'HINT 💡'; }
    card.prepend(tag);
    const title = card.querySelector('.card-title');
    if (title && title.textContent.indexOf('📚 ことば') === 0) title.textContent = title.textContent.replace('📚 ことば', '🎒 ことばアイテム');
  });
  const badge = document.querySelector('.header .badge');
  if (badge) badge.textContent = 'QUEST ・ ' + badge.textContent;

  /* ---- どの問題に答えたか ---- */
  let lastQ = null;
  ['click', 'keydown', 'input'].forEach(ev => document.addEventListener(ev, e => {
    const q = e.target.closest && e.target.closest('.practice-q');
    if (q) lastQ = q;
  }, true));
  function qOf(id) {
    const fb = document.getElementById(id + '-fb');
    return (fb && fb.closest('.practice-q')) || lastQ;
  }

  let lastSfx = 0;
  function play(fn) { const now = Date.now(); if (now - lastSfx > 150) { lastSfx = now; fn(); } }

  function onSolved(q, first) {
    if (!q) return;
    const f = document.createElement('span');
    f.className = 'g-float'; f.textContent = '+10🪙';
    f.style.right = (14 + q.querySelectorAll('.g-float').length * 54) + 'px';
    q.appendChild(f); setTimeout(() => f.remove(), 950);
    play(sfx.ok);
    setTimeout(() => settle(q), 0);   // 1問に 入力が いくつも ある ときは、ぜんぶ 終わってから 判定
  }
  function settle(q) {
    if (q.classList.contains('g-cleared')) return;
    const ins = [...q.querySelectorAll('input[id]')].filter(i => tracking[i.id]);
    if (!ins.every(i => tracking[i.id].correct)) return;
    q.classList.add('g-cleared');
    const num = q.querySelector('.q-num'); if (num) num.textContent = '★';
    const card = q.closest('.card');
    if (card && !card.classList.contains('g-stage-clear')) {
      const qs = card.querySelectorAll('.practice-q');
      if (qs.length && [...qs].every(x => x.classList.contains('g-cleared'))) {
        card.classList.add('g-stage-clear'); if (!restoring) setTimeout(sfx.stage, 200);
      }
    }
  }
  function onMissed(q) {
    if (!q) return;
    q.classList.remove('g-shake'); void q.offsetWidth; q.classList.add('g-shake');
    play(sfx.ng);
  }

  const origRecord = record;
  window.record = function (id, ok, detail) {
    if (resumeBar) { resumeBar.remove(); resumeBar = null; }   // つづきを 選ばずに 答えたら「さいしょから」
    const already = tracking[id] && tracking[id].correct;
    const r = origRecord(id, ok, detail);
    if (!already) {
      const t = tracking[id], q = qOf(id);
      if (ok && t && t.correct) onSolved(q, t.attempts === 1); else if (!ok) onMissed(q);
      updateHud();
    }
    if (isDone()) store.del(PKEY); else saveProg();
    return r;
  };

  /* ---- とちゅうの 記録 ----
     答えた 分を この 端末に 残す。開き直したら「つづきから」を 選べる。
     ぜんぶ 終わる 前に 閉じたら、そこまでの 答えを シートへ 送る（answers の _status に「とちゅう」）。
     ぜんぶ 終わった ときの 送信は、ページの sendToSheet の まま。 */
  const PKEY = 'g-prog:' + lessonId;
  let resumeBar = null, restoring = false;
  function isDone() { return typeof submitted !== 'undefined' && submitted; }
  function almostNow() { return typeof ALMOST !== 'undefined' ? ALMOST : null; }
  function sigOf(tr) { return Object.keys(tr).sort().map(k => k + ':' + tr[k].attempts + (tr[k].correct ? '+' : '')).join('|'); }
  function nCorrect(tr) { return Object.values(tr).filter(t => t.correct).length; }
  function onPage(id) { return !!(document.getElementById(id + '-fb') || document.getElementById(id)); }
  function saveProg() {
    if (isDone() || !Object.keys(tracking).length) return;
    const old = store.get(PKEY, null);
    store.set(PKEY, { ts: Date.now(), tracking: tracking, almost: almostNow(), sent: (old && old.sent) || '' });
  }
  function sendPartial(tr, almost, ts) {
    if (typeof GAS_URL === 'undefined' || !Object.keys(tr).length) return false;
    const answers = { _status: 'とちゅう（⭐ ' + nCorrect(tr) + '/' + total() + '）' };
    Object.keys(tr).forEach(id => {
      const t = tr[id];
      answers[id] = { answer: t.answer, target: t.target, attempts: t.attempts, result: t.result, wrong_answers: t.wrong_answers };
      if (almost) answers[id].almost = almost[id] || [];
    });
    const body = JSON.stringify({ lesson: lessonId.replace(/\.html?$/, ''), timestamp: new Date(ts || Date.now()).toISOString(), answers: answers });
    try { fetch(GAS_URL, { method: 'POST', mode: 'no-cors', keepalive: true, body: body }).catch(() => {}); return true; }
    catch (e) { try { return navigator.sendBeacon(GAS_URL, body); } catch (e2) { return false; } }
  }
  window.addEventListener('pagehide', () => {
    if (isDone() || !Object.keys(tracking).length) return;
    saveProg();
    const p = store.get(PKEY, null), sig = sigOf(tracking);
    if (!p || p.sent === sig) return;
    if (sendPartial(tracking, almostNow())) { p.sent = sig; store.set(PKEY, p); }
  });

  function restore(prev, ids) {
    restoring = true;
    const d = new Date(prev.ts), day = (d.getMonth() + 1) + '/' + d.getDate();
    const qs = new Set();
    ids.forEach(id => {
      const t = JSON.parse(JSON.stringify(prev.tracking[id]));
      tracking[id] = t;
      if (!t.correct) return;   // まちがえた だけの 問題は、回数だけ 引きつぐ
      const fb = document.getElementById(id + '-fb'), el = document.getElementById(id);
      const host = (fb || el) && (fb || el).closest('.practice-q');
      // この 問題の 入れる 欄（id そのもの か「id-○○」）に 前の 答えを 入れて、とじる
      const ins = [el].concat(host ? [...host.querySelectorAll('input[id^="' + id + '-"]')] : [])
        .filter(x => x && x.tagName === 'INPUT' && !x.classList.contains('given'));
      const fr = String(t.answer).match(/^(?:(\d+) )?(\d+)\/(\d+)$/), parts = String(t.answer).split(' / ');
      ins.forEach((x, i) => {
        if (!x.value) {
          if (x === el) x.value = t.answer;
          else if (fr && /-[wnd]$/.test(x.id)) x.value = { w: fr[1] || '', n: fr[2], d: fr[3] }[x.id.slice(-1)];
          else if (/^\d+$/.test(t.answer) && /-w$/.test(x.id)) x.value = t.answer;
          else if (parts.length === ins.length) x.value = parts[i];
        }
        x.disabled = true; x.classList.remove('wrong'); x.classList.add('correct');
      });
      const btns = document.getElementById(id + '-btns');
      if (btns) btns.querySelectorAll('button').forEach(b => {
        b.disabled = true;
        if (b.innerHTML === t.answer || b.textContent === t.answer) b.classList.add('correct');
      });
      const row = document.getElementById(id + '-row'); if (row) row.classList.add('correct');
      if (fb) { fb.className = 'feedback correct'; fb.textContent = '✅ ' + day + ' に できた'; }
      if (host) qs.add(host);
    });
    const al = almostNow();
    if (al && prev.almost) ids.forEach(id => { if (prev.almost[id]) al[id] = prev.almost[id]; });
    qs.forEach(settle);
    updateHud();
    restoring = false;
    saveProg();
    const next = [...document.querySelectorAll('.practice-q')].find(q => !q.classList.contains('g-cleared'));
    if (next) next.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  (function offerResume() {
    const prev = store.get(PKEY, null);
    if (!prev || !prev.tracking || isDone()) return;
    const psig = sigOf(prev.tracking);   // 前に 閉じた とき 送れて いなければ、ここで 送る
    if (prev.sent !== psig && sendPartial(prev.tracking, prev.almost, prev.ts)) { prev.sent = psig; store.set(PKEY, prev); }
    const ids = Object.keys(prev.tracking).filter(onPage);
    const n = ids.filter(id => prev.tracking[id].correct).length;
    if (!n || n >= total()) return;
    const d = new Date(prev.ts);
    const bar = document.createElement('div');
    bar.className = 'g-resume';
    bar.innerHTML = '<div>📌 <b>' + (d.getMonth() + 1) + '/' + d.getDate() + '</b> の つづきが あるよ（⭐ ' + n + '/' + total() + '）</div>' +
      '<div class="g-resume-btns"><button class="g-resume-go">▶ つづきから</button><button class="g-resume-new">さいしょから</button></div>';
    const head = document.querySelector('.page > .header');
    if (head) head.after(bar); else document.body.prepend(bar);
    bar.querySelector('.g-resume-go').onclick = () => { bar.remove(); resumeBar = null; restore(prev, ids); };
    bar.querySelector('.g-resume-new').onclick = () => { bar.remove(); resumeBar = null; store.del(PKEY); };
    resumeBar = bar;
  })();

  /* ---- 合図のことばを ゲームふうに ---- */
  const YAY = ['ナイス！', 'Boa!', 'いいね！', 'やるね！', 'Fixe!'];
  new MutationObserver(ms => ms.forEach(m => {
    const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    if (!el || !el.classList || !el.classList.contains('feedback')) return;
    const s = el.textContent;
    if (s.indexOf('⭕ 正解！') === 0) el.textContent = '⭕ ' + YAY[Math.floor(Math.random() * YAY.length)] + s.slice(5);
    else if (s.indexOf('❌') === 0) el.textContent = '💥 おしい！ ' + s.slice(1).trim();
  })).observe(document.body, { subtree: true, childList: true, characterData: true });

  /* ---- ゴール ---- */
  if (typeof showResult === 'function') {
    const origShow = showResult;
    window.showResult = function () {
      origShow();
      store.del(PKEY);
      const box = document.getElementById('result-box');
      if (!box) return;
      const n = total(), coins = coinsNow();
      const best = store.get('g-best', {});
      if (!best[lessonId] || best[lessonId] < coins) { best[lessonId] = coins; store.set('g-best', best); }
      const bank = Object.values(best).reduce((s, v) => s + v, 0);
      box.innerHTML = '<div class="g-clear-t">QUEST CLEAR!</div>' +
        '<div class="g-rank S">★</div>' +
        '<div class="g-earn">🪙 ' + coins + ' ゲット ／ ⭐ ' + n + '/' + n + ' クリア</div>' +
        '<div class="msg">さいごまで やりきった！ まちがえても、なおせば ちゃんと 力に なる。</div>' +
        '<div class="g-total">これまでに ためた コイン：🪙 ' + bank + '</div>';
      box.style.display = 'block';
      sfx.clear(); confetti();
    };
  }
  function confetti() {
    const colors = ['#ffcd3c', '#ff5c8a', '#5b8def', '#2ecc71', '#a06cd5', '#ff8a3d'];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('div');
      c.className = 'g-conf';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
      c.style.animationDelay = (Math.random() * 0.4) + 's';
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 4000);
    }
  }

  updateHud();
})();
