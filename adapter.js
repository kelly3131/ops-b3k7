/* 깃 운영판 Firestore 연결부 (2026-12-03 사용자 "쓰기기능 … 이것도해줘", Firestore 제안에 "응").
   board_sites_export.py가 config.json firebase.board_backend = "firestore"일 때 이 파일의 {"apiKey": "AIzaSyAWy023Ry4C6F1Jk9YnD1ModA2_amoV-0c", "authDomain": "ops-board-e72d4.firebaseapp.com", "projectId": "ops-board-e72d4", "storageBucket": "ops-board-e72d4.firebasestorage.app", "messagingSenderId": "128592559597", "appId": "1:128592559597:web:4b85d4160005ecf47afbe4"}를
   config.json firebase.web 값으로 바꿔 dist/adapter.js로 쓴다. 손으로 dist를 고치지 않는다.
   - 구글 로그인(팝업, 막히면 리다이렉트) → 보안 규칙이 허락한 한 계정만 읽기·쓰기.
   - app.js가 쓰는 db 모양 그대로: db.collection(n).onSnapshot/add/doc, db.doc(path).update/set/delete.
   - 맥이 올린 큰 문서는 {_json} 또는 {_chunks,_v}(+ _parts 컬렉션)로 들어 있다 → 여기서 풀어서 넘긴다.
     그 위에 화면에서 고친 필드(status·note 등)가 따로 있으면 덮어 얹는다.
   - 계정 이메일은 이 파일에 적지 않는다(공개 저장소). 막는 것은 Firestore 보안 규칙이 한다. */
(function () {
  const CFG = {"apiKey": "AIzaSyAWy023Ry4C6F1Jk9YnD1ModA2_amoV-0c", "authDomain": "ops-board-e72d4.firebaseapp.com", "projectId": "ops-board-e72d4", "storageBucket": "ops-board-e72d4.firebasestorage.app", "messagingSenderId": "128592559597", "appId": "1:128592559597:web:4b85d4160005ecf47afbe4"};
  const GID = "128592559597-76bfvshnvi0hp6pt4cuu1fhra2g3537f.apps.googleusercontent.com";   // 구글 로그인 웹 클라이언트 ID(공개 값). 비어 있으면 옛 팝업 로그인만
  const V = '10.14.1';
  const SDK = n => `https://www.gstatic.com/firebasejs/${V}/firebase-${n}-compat.js`;
  const HIDE = new Set(['_json', '_chunks', '_v']);

  window.claude = window.claude || { use: async () => null };   // 아티팩트 전용 기능(사진 올리기 등)은 없음

  function load(src) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => no(new Error('불러오기 실패 ' + src));
      document.head.appendChild(s);
    });
  }

  function gate(msg, btn) {
    return new Promise(resolve => {
      let g = document.getElementById('fbGate');
      if (!g) {
        g = document.createElement('div');
        g.id = 'fbGate';
        g.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(20,20,24,.55);font:15px/1.5 system-ui,sans-serif';
        document.body.appendChild(g);
      }
      g.innerHTML = '<div style="background:#fff;color:#222;padding:24px 28px;border-radius:14px;max-width:340px;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.25)">'
        + '<p style="margin:0 0 16px"></p>' + (btn ? '<button type="button" style="padding:10px 18px;border:0;border-radius:9px;background:#1a73e8;color:#fff;font-size:15px;cursor:pointer"></button>' : '') + '</div>';
      g.querySelector('p').textContent = msg;
      const b = g.querySelector('button');
      if (b) { b.textContent = btn; b.onclick = () => resolve(); }
    });
  }
  function ungate() { document.getElementById('fbGate')?.remove(); }

  /* 수정 요청(2026-12-03 사용자 "응 만들자"): 화면에서 고칠 곳을 찍고 메모를 남기면 Firestore fixreq에 쌓인다.
     Claude가 tasks/fix_request.md대로 읽어 고치고 status(done·ask)와 reply를 적는다. 앱 코드(board/src)와 따로 도는 위젯.
     글은 모두 textContent로만 넣는다(innerHTML에 사용자 글을 넣지 않는다). */
  function fixWidget(fs) {
    if (document.getElementById('fxBar')) return;
    const col = fs.collection('fixreq');
    const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const css = document.createElement('style');
    css.textContent = `
#fxBar{position:fixed;left:max(14px,env(safe-area-inset-left,0px));bottom:24px;z-index:900;display:flex;border-radius:999px;overflow:hidden;border:1px solid var(--edge,#e5e8eb);background:var(--solid,#fff);box-shadow:0 4px 14px rgba(0,0,0,.12);font:600 13px/1 system-ui,sans-serif;opacity:.92;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none;transition:transform .15s ease,box-shadow .15s ease}
#fxBar.fx-dragging{transform:scale(1.05);box-shadow:0 10px 28px rgba(0,0,0,.24);opacity:1;touch-action:none;cursor:grabbing}
#fxBar.fx-dragging button{pointer-events:none}
#fxBar button{border:0;background:none;color:var(--ink2,#333d4b);padding:0 13px;min-height:40px;cursor:pointer;font:inherit;-webkit-touch-callout:none}
#fxBar button+button{border-left:1px solid var(--edge,#e5e8eb);color:var(--muted,#4e5968);padding:0 12px}
#fxBar button:hover{background:var(--soft,#f2f4f6)}
#fxBar b{display:inline-block;min-width:18px;padding:3px 5px;margin-left:5px;border-radius:999px;background:var(--ink,#191f28);color:var(--solid,#fff);font-size:11px;text-align:center}
@media (max-width:700px){#fxBar{bottom:calc(72px + env(safe-area-inset-bottom,0px))}}
.fx-picking,.fx-picking *{cursor:crosshair !important}
#fxTip{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:1002;display:flex;gap:10px;align-items:center;padding:9px 14px;border-radius:999px;background:var(--ink,#191f28);color:var(--solid,#fff);font:600 13px/1.3 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25);max-width:calc(100vw - 20px)}
#fxTip button{border:1px solid currentColor;background:none;color:inherit;border-radius:999px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer;opacity:.85}
#fxBox{position:fixed;z-index:1001;pointer-events:none;border:2px solid #4f7cc4;background:rgba(79,124,196,.12);border-radius:6px;display:none}
#fxDlg,#fxList{position:fixed;z-index:1003;background:var(--solid,#fff);color:var(--ink,#191f28);border:1px solid var(--edge,#e5e8eb);border-radius:16px;box-shadow:0 12px 36px rgba(0,0,0,.22);font:14px/1.5 system-ui,sans-serif;display:grid;gap:10px;padding:16px}
#fxDlg{left:50%;top:50%;transform:translate(-50%,-50%);width:min(420px,calc(100vw - 24px))}
#fxList{left:max(14px,env(safe-area-inset-left,0px));bottom:74px;width:min(400px,calc(100vw - 28px));max-height:min(560px,calc(100vh - 120px));overflow:auto;align-content:start}
@media (max-width:700px){#fxList{bottom:calc(122px + env(safe-area-inset-bottom,0px))}}
#fxDlg h4,#fxList h4{margin:0;font-size:15px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.fx-where{font-size:12.5px;color:var(--muted,#4e5968);background:var(--soft,#f2f4f6);border-radius:10px;padding:8px 10px;max-height:92px;overflow:auto;white-space:pre-wrap}
#fxDlg textarea{width:100%;box-sizing:border-box;min-height:96px;resize:vertical;border:1px solid var(--edge,#e5e8eb);border-radius:10px;padding:9px 10px;background:var(--bg,#f9fafb);color:inherit;font:inherit}
.fx-row{display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap}
.fx-btn{border:1px solid var(--edge,#e5e8eb);background:var(--soft,#f2f4f6);color:var(--ink2,#333d4b);border-radius:10px;padding:8px 14px;font:600 13px/1 system-ui,sans-serif;cursor:pointer;min-height:36px}
.fx-btn.pri{background:var(--ink,#191f28);color:var(--solid,#fff);border-color:transparent}
.fx-btn.sm{padding:5px 9px;min-height:28px;font-size:12px}
.fx-item{border-top:1px solid var(--edge,#e5e8eb);padding-top:10px;display:grid;gap:5px}
.fx-meta{font-size:12px;color:var(--muted,#4e5968);display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.fx-chip{font-size:11px;font-weight:700;border-radius:999px;padding:2px 8px;border:1px solid var(--edge,#e5e8eb);background:var(--soft,#f2f4f6);color:var(--ink2,#333d4b)}
.fx-chip.done{opacity:.6}
.fx-chip.ask{border-color:#c9a45a;color:#9a6b12}
html.dark .fx-chip.ask{color:#e3c27d}
.fx-note{white-space:pre-wrap;overflow-wrap:anywhere}
.fx-reply{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;background:var(--soft,#f2f4f6);border-radius:10px;padding:7px 10px}
.fx-empty{color:var(--muted,#4e5968);font-size:13px}
#fxToast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:1004;background:var(--ink,#191f28);color:var(--solid,#fff);padding:9px 14px;border-radius:999px;font:600 13px/1.3 system-ui,sans-serif}`;
    document.head.appendChild(css);

    const bar = mk('div'); bar.id = 'fxBar';
    const bPick = mk('button', '', '✎ 수정 요청'); bPick.type = 'button'; bPick.title = '고칠 곳을 찍고 메모 남기기 (길게 눌러 위치 이동)';
    const bList = mk('button'); bList.type = 'button'; bList.title = '남긴 수정 요청 보기 (길게 눌러 위치 이동)';
    bar.append(bPick, bList);
    document.body.appendChild(bar);
    // 2026-12-19 모바일·터치에서 버튼이 다른 UI를 가릴 때 길게 눌러 원하는 자리로 이동 (위치 기억)
    const POS_KEY = 'board.fxbar.pos';
    let dragActive = false, dragMoved = false, suppressClick = false, holdTimer = null, dragPid = null, sx = 0, sy = 0, ox = 0, oy = 0;
    function clampBar(x, y) {
      const r = bar.getBoundingClientRect(), w = r.width || 160, h = r.height || 42, pad = 8;
      const nx = Math.max(pad, Math.min(window.innerWidth - w - pad, x));
      const ny = Math.max(pad, Math.min(window.innerHeight - h - pad, y));
      bar.style.left = nx + 'px';
      bar.style.top = ny + 'px';
      bar.style.bottom = 'auto';
      bar.style.right = 'auto';
      return { x: Math.round(nx), y: Math.round(ny) };
    }
    function restoreBar() {
      try {
        const raw = localStorage.getItem(POS_KEY);
        if (!raw) return;
        const p = JSON.parse(raw);
        if (typeof p.x === 'number' && typeof p.y === 'number') clampBar(p.x, p.y);
      } catch (e) {}
    }
    requestAnimationFrame(restoreBar);
    window.addEventListener('resize', () => {
      if (bar.style.top && bar.style.top !== 'auto') {
        const r = bar.getBoundingClientRect();
        clampBar(r.left, r.top);
      }
    });
    function cancelHold() { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } }
    bar.addEventListener('contextmenu', e => { if (dragActive || holdTimer) e.preventDefault(); });
    bar.addEventListener('pointerdown', e => {
      if (e.button && e.button !== 0) return;
      dragPid = e.pointerId;
      sx = e.clientX; sy = e.clientY;
      dragActive = false; dragMoved = false;
      const r = bar.getBoundingClientRect();
      ox = r.left; oy = r.top;
      cancelHold();
      holdTimer = setTimeout(() => {
        holdTimer = null;
        dragActive = true;
        bar.classList.add('fx-dragging');
        try { bar.setPointerCapture(dragPid); } catch (err) {}
        try { if (navigator.vibrate) navigator.vibrate(15); } catch (err) {}
        clampBar(ox, oy);
      }, 280);
    });
    bar.addEventListener('pointermove', e => {
      if (dragPid !== e.pointerId) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!dragActive) {
        if (Math.hypot(dx, dy) > 8) cancelHold();
        return;
      }
      e.preventDefault();
      if (Math.hypot(dx, dy) > 3) dragMoved = true;
      clampBar(ox + dx, oy + dy);
    }, { passive: false });
    function endDrag(e) {
      if (dragPid !== e.pointerId) return;
      cancelHold();
      if (dragActive) {
        dragActive = false;
        bar.classList.remove('fx-dragging');
        try { bar.releasePointerCapture(dragPid); } catch (err) {}
        const r = bar.getBoundingClientRect();
        const saved = clampBar(r.left, r.top);
        try { localStorage.setItem(POS_KEY, JSON.stringify(saved)); } catch (err) {}
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 350);
      }
      dragPid = null;
    }
    bar.addEventListener('pointerup', endDrag);
    bar.addEventListener('pointercancel', endDrag);
    bar.addEventListener('click', e => { if (suppressClick) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    const box = mk('div'); box.id = 'fxBox'; document.body.appendChild(box);

    let items = [], picking = false, tip = null, dlg = null, list = null;
    const mine = el => !!(el && el.closest && el.closest('#fxBar,#fxTip,#fxDlg,#fxList,#fxToast'));
    const clean = (s, n) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);
    // 시각은 보는 사람 시계 기준으로 적는다(예: 2026-12-03T10:29:43+09:00)
    function nowIso() {
      const d = new Date(), o = -d.getTimezoneOffset(), p = n => String(Math.abs(n)).padStart(2, '0');
      return new Date(d.getTime() + o * 60000).toISOString().slice(0, 19) + (o < 0 ? '-' : '+') + p(Math.trunc(o / 60)) + ':' + p(o % 60);
    }
    function toast(msg) {
      document.getElementById('fxToast')?.remove();
      const t = mk('div', '', msg); t.id = 'fxToast'; document.body.appendChild(t);
      setTimeout(() => t.remove(), 2600);
    }
    function label(el) { const c = el.cloneNode(true); c.querySelectorAll('.cnt').forEach(x => x.remove()); return clean(c.textContent, 30); }
    function tabName() {
      const out = [];
      document.querySelectorAll('[aria-current="page"],.tab[aria-selected="true"]').forEach(el => {
        if (!el.getClientRects().length || mine(el)) return;
        const t = label(el); if (t && !out.includes(t)) out.push(t);
      });
      return out.join(' > ');
    }
    function sectionOf(el) {
      const H = 'h1,h2,h3,h4,summary';
      const box = el.closest && el.closest('.cbox');
      const modal = box && clean(box.querySelector('h2')?.textContent || '', 40);
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        let h = n.matches(H) ? n : null;
        if (!h) for (const c of n.children) { if (c.matches(H)) { h = c; break; } const d = c.matches('header,.head,.hd') && c.querySelector(H); if (d) { h = d; break; } }
        if (!h && n.matches('.card,section,details,article,.cbox')) h = n.querySelector(H);
        const t = h && clean(h.textContent, 80);
        if (t) return modal && modal !== t ? clean(modal + ' · ' + t, 80) : t;
      }
      return modal || '';
    }
    function pathOf(el) {
      const parts = [];
      for (let n = el; n && n.nodeType === 1 && n !== document.body && parts.length < 7; n = n.parentElement) {
        let s = n.tagName.toLowerCase();
        if (n.id) { parts.unshift(s + '#' + n.id); break; }
        const cls = [...n.classList].filter(c => !c.startsWith('fx-')).slice(0, 3);
        if (cls.length) s += '.' + cls.join('.');
        for (const a of ['data-go', 'data-tab', 'data-k', 'data-id']) if (n.hasAttribute(a)) s += `[${a}="${n.getAttribute(a).slice(0, 40)}"]`;
        const sib = n.parentElement ? [...n.parentElement.children].filter(x => x.tagName === n.tagName) : [];
        if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(n) + 1})`;
        parts.unshift(s);
      }
      return parts.join(' > ').slice(0, 400);
    }
    function frame(el) {
      if (!el) { box.style.display = 'none'; return; }
      const r = el.getBoundingClientRect();
      box.style.cssText = `display:block;left:${r.left - 2}px;top:${r.top - 2}px;width:${r.width}px;height:${r.height}px`;
    }

    const onMove = e => { if (!mine(e.target)) frame(e.target); };
    const swallow = e => { if (!mine(e.target)) e.stopPropagation(); };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (dlg) closeDlg(); else stopPick(); } };
    const onClick = e => {
      if (mine(e.target)) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      const el = e.target;
      stopPick(true);
      frame(el);
      openDlg(el);
    };
    const DOWN = ['pointerdown', 'mousedown', 'mouseup', 'pointerup'];
    function startPick() {
      if (picking) return;
      closeList(); closeDlg();
      picking = true;
      document.documentElement.classList.add('fx-picking');
      tip = mk('div'); tip.id = 'fxTip';
      const x = mk('button', '', '취소'); x.type = 'button'; x.onclick = () => stopPick();
      tip.append(mk('span', '', '고칠 곳을 누르세요 · Esc 취소'), x);
      document.body.appendChild(tip);
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('click', onClick, true);
      DOWN.forEach(t => document.addEventListener(t, swallow, true));
      document.addEventListener('keydown', onKey, true);
    }
    function stopPick(keepKey) {
      picking = false;
      document.documentElement.classList.remove('fx-picking');
      tip?.remove(); tip = null;
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
      DOWN.forEach(t => document.removeEventListener(t, swallow, true));
      if (!keepKey) { document.removeEventListener('keydown', onKey, true); frame(null); }
    }
    function closeDlg() { dlg?.remove(); dlg = null; frame(null); document.removeEventListener('keydown', onKey, true); }
    function openDlg(el) {
      const info = {
        hash: location.hash || '', tab: tabName(), section: sectionOf(el), path: pathOf(el),
        text: clean(el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('alt') || '', 200),
        viewport: innerWidth + 'x' + innerHeight, dark: document.documentElement.classList.contains('dark'),
      };
      dlg = mk('div'); dlg.id = 'fxDlg';
      const ta = mk('textarea'); ta.placeholder = '어떻게 고칠까요? (예: 이 글씨 더 크게, 이 줄 빼기)';
      const save = mk('button', 'fx-btn pri', '저장'); save.type = 'button';
      const again = mk('button', 'fx-btn', '다시 찍기'); again.type = 'button'; again.onclick = () => { closeDlg(); startPick(); };
      const no = mk('button', 'fx-btn', '취소'); no.type = 'button'; no.onclick = closeDlg;
      const row = mk('div', 'fx-row'); row.append(no, again, save);
      dlg.append(mk('h4', '', '수정 요청'), mk('div', 'fx-where', [info.tab, info.section].filter(Boolean).join(' · ') + (info.text ? '\n“' + info.text.slice(0, 90) + (info.text.length > 90 ? '…' : '') + '”' : '')), ta, row);
      document.body.appendChild(dlg);
      ta.focus();
      save.onclick = async () => {
        const note = ta.value.trim();
        if (!note) { ta.focus(); return; }
        save.disabled = true; save.textContent = '저장 중…';
        try {
          await col.add({ at: nowIso(), ...info, note, status: 'open' });
          closeDlg(); toast('수정 요청을 저장했어요');
        } catch (e) { console.error('수정 요청 저장', e); save.disabled = false; save.textContent = '저장'; toast('저장 실패: ' + (e.code || e.message)); }
      };
    }

    const ST = { open: '열림', done: '고침', ask: '물음' };
    function closeList() { list?.remove(); list = null; }
    function drawList() {
      if (!list) return;
      list.textContent = '';
      const head = mk('h4', '', '수정 요청 ' + items.length + '개');
      const x = mk('button', 'fx-btn sm', '닫기'); x.type = 'button'; x.onclick = closeList;
      head.appendChild(x);
      list.appendChild(head);
      if (!items.length) list.appendChild(mk('div', 'fx-empty', '아직 없어요. ‘✎ 수정 요청’을 누르고 고칠 곳을 찍어 주세요.'));
      for (const it of items) {
        const d = it.data, st = ST[d.status] ? d.status : 'open';
        const row = mk('div', 'fx-item');
        const meta = mk('div', 'fx-meta');
        meta.append(mk('span', 'fx-chip ' + st, ST[st]), mk('span', '', (d.at || '').slice(5, 16).replace('T', ' ')), mk('span', '', [d.tab, d.section].filter(Boolean).join(' · ')));
        row.append(meta, mk('div', 'fx-note', d.note || ''));
        if (d.reply) row.appendChild(mk('div', 'fx-reply', 'Claude: ' + d.reply));
        const act = mk('div', 'fx-row');
        if (st === 'ask') {
          const a = mk('button', 'fx-btn sm', '답하기'); a.type = 'button';
          a.onclick = () => {
            const t = (window.prompt('Claude 물음에 답해 주세요', '') || '').trim();
            if (t) col.doc(it.id).update({ note: (d.note || '') + '\n↳ ' + t, status: 'open', answeredAt: nowIso() }).catch(e => toast('저장 실패: ' + (e.code || e.message)));
          };
          act.appendChild(a);
        }
        const del = mk('button', 'fx-btn sm', '지우기'); del.type = 'button';
        del.onclick = () => { if (window.confirm('이 수정 요청을 지울까요?')) col.doc(it.id).delete().catch(e => toast('지우기 실패: ' + (e.code || e.message))); };
        act.appendChild(del);
        row.appendChild(act);
        list.appendChild(row);
      }
    }
    function drawBar() {
      const n = items.filter(i => i.data.status !== 'done').length;
      bList.textContent = '목록';
      if (n) bList.appendChild(mk('b', '', String(n)));
    }
    bPick.onclick = () => (picking ? stopPick() : startPick());
    bList.onclick = () => {
      if (list) { closeList(); return; }
      if (picking) stopPick();
      list = mk('div'); list.id = 'fxList'; document.body.appendChild(list); drawList();
    };
    drawBar();
    col.onSnapshot(s => {
      items = s.docs.map(d => ({ id: d.id, data: d.data() || {} })).sort((a, b) => String(b.data.at || '').localeCompare(String(a.data.at || '')));
      drawBar(); drawList();
    }, e => console.error('운영판 fixreq', e));
  }

  window.createSitesBoardDb = async function () {
    if (!CFG || !CFG.apiKey) { gate('운영판 Firestore 설정(firebaseConfig)이 아직 없어요.'); return new Promise(() => {}); }
    await load(SDK('app'));
    await Promise.all([load(SDK('auth')), load(SDK('firestore'))]);
    firebase.initializeApp(CFG);
    const auth = firebase.auth();
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try { await auth.getRedirectResult(); } catch (e) { console.warn(e); }
    let user = await new Promise(r => { const off = auth.onAuthStateChanged(u => { off(); r(u); }); });
    // 로그인 두 길(2026-12-03 사용자: 회사에서 firebaseapp.com이 막혀 팝업이 안 열림)
    // ① 구글 버튼(accounts.google.com만 거침, GID가 있을 때) ② 옛 팝업(<프로젝트>.firebaseapp.com을 거침)
    let gis = false;
    if (GID) { try { await load('https://accounts.google.com/gsi/client'); gis = !!(window.google && google.accounts && google.accounts.id); } catch (e) { console.warn(e); } }
    while (!user) {
      const how = await new Promise(resolve => {
        const p = gate('운영판을 보려면 구글로 로그인해 주세요.', gis ? '버튼이 안 되면 여기(팝업 로그인)' : '구글로 로그인');
        p.then(() => resolve({ popup: true }));
        if (!gis) return;
        const box = document.getElementById('fbGate').querySelector('div');
        const slot = document.createElement('div');
        slot.style.cssText = 'display:flex;justify-content:center;margin:0 0 14px';
        box.insertBefore(slot, box.querySelector('button'));
        const b = box.querySelector('button');
        b.style.cssText = 'padding:6px 10px;border:0;background:none;color:#666;font-size:12px;text-decoration:underline;cursor:pointer';
        google.accounts.id.initialize({ client_id: GID, ux_mode: 'popup', auto_select: false, callback: r => resolve({ token: r.credential }) });
        google.accounts.id.renderButton(slot, { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'ko' });
      });
      try {
        if (how.token) user = (await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(how.token))).user;
        else user = (await auth.signInWithPopup(provider)).user;
      }
      catch (e) {
        if (!how.token && ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) { await auth.signInWithRedirect(provider); return new Promise(() => {}); }
        if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') { await gate('로그인 실패: ' + (e.code || e.message), '다시 해 보기'); }
      }
    }
    const fs = firebase.firestore();
    fs.settings({ ignoreUndefinedProperties: true, merge: true });
    try { await fs.doc('_meta/board').get(); }
    catch (e) {
      if (e.code === 'permission-denied') {
        await gate(`${user.email} 계정은 이 운영판을 볼 수 없어요.`, '다른 계정으로 로그인');
        await auth.signOut(); location.reload(); return new Promise(() => {});
      }
      throw e;
    }
    ungate();

    fs.doc('_meta/board').onSnapshot(s => {
      const el = document.getElementById('sitesUpdated');
      const u = s.data()?.updated;
      if (el && u) { el.textContent = ' · 자료 ' + u.slice(5, 16).replace('T', ' '); el.title = user.email + '로 로그인됨'; }
    }, () => {});

    try { fixWidget(fs); } catch (e) { console.error('수정 요청 위젯', e); }

    const cache = new Map();
    async function unpack(col, d) {
      const x = d.data() || {};
      let base = null;
      if (x._chunks) {
        const key = col + '/' + d.id;
        const c = cache.get(key);
        if (c && c.v === x._v) base = c.data;
        else {
          const ps = await Promise.all(Array.from({ length: x._chunks }, (_, i) => fs.doc(`_parts/${col}__${d.id}__${i}`).get()));
          base = JSON.parse(ps.map(p => (p.data() || {}).s || '').join(''));
          cache.set(key, { v: x._v, data: base });
        }
      } else if (typeof x._json === 'string') base = JSON.parse(x._json);
      if (!base) return x;
      const out = { ...base };
      for (const k in x) if (!HIDE.has(k)) out[k] = x[k];
      return out;
    }

    return {
      collection(name) {
        const ref = fs.collection(name);
        return {
          onSnapshot(cb) {
            let seq = 0;
            return ref.onSnapshot(async s => {
              const my = ++seq;
              const docs = await Promise.all(s.docs.map(async d => { const data = await unpack(name, d); return { id: d.id, data: () => data }; }));
              if (my === seq) cb({ docs, size: docs.length, empty: !docs.length });
            }, e => console.error('운영판 ' + name, e));
          },
          add: data => ref.add(data),
          doc: id => ref.doc(id),
        };
      },
      doc: path => fs.doc(path),
      // 2026-12-05 '유튜브' 메뉴: 로그인 뒤에만 읽는 페이지(pages/<id> = {title, html, updated})
      page: async id => { const d = await fs.doc('pages/' + id).get(); return d.exists ? unpack('pages', d) : null; },
    };
  };
})();
