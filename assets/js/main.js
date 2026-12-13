(function () {
  // ---------- 다크모드 토글 ----------
  var toggle = document.getElementById('theme-toggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
    });
  }

  // ---------- 목차(TOC) 자동 생성 ----------
  var toc = document.getElementById('toc');
  var content = document.querySelector('.post-content');
  if (toc && content) {
    var heads = content.querySelectorAll('h2, h3');
    if (heads.length >= 2) {
      toc.innerHTML = '<strong>목차</strong>';
      var ul = document.createElement('ul');
      heads.forEach(function (h, i) {
        if (!h.id) h.id = 'section-' + i;
        var li = document.createElement('li');
        li.className = 'toc-' + h.tagName.toLowerCase();
        var a = document.createElement('a');
        a.href = '#' + h.id;
        a.textContent = h.textContent;
        li.appendChild(a);
        ul.appendChild(li);
      });
      toc.appendChild(ul);

      // 현재 읽는 위치 강조
      var links = toc.querySelectorAll('a');
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            links.forEach(function (a) {
              a.classList.toggle('active', decodeURIComponent(a.hash.slice(1)) === e.target.id);
            });
          }
        });
      }, { rootMargin: '-70px 0px -70% 0px' });
      heads.forEach(function (h) { observer.observe(h); });
    }
  }

  // ---------- 코드 복사 버튼 ----------
  document.querySelectorAll('div.highlighter-rouge').forEach(function (block) {
    var btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.textContent = '복사';
    btn.addEventListener('click', function () {
      var code = block.querySelector('code');
      navigator.clipboard.writeText(code ? code.innerText : '').then(function () {
        btn.textContent = '복사됨!';
        setTimeout(function () { btn.textContent = '복사'; }, 1500);
      });
    });
    block.appendChild(btn);
  });

  // ---------- 검색 ----------
  var input = document.getElementById('search-input');
  if (input && window.SEARCH_JSON) {
    var resultsEl = document.getElementById('search-results');
    var countEl = document.getElementById('search-count');
    var posts = [];

    function esc(s) {
      return s.replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }
    function highlight(text, q) {
      var safe = esc(text);
      var re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
      return safe.replace(re, '<mark>$1</mark>');
    }
    function render(q) {
      q = q.trim();
      if (!q) { resultsEl.innerHTML = ''; countEl.textContent = ''; return; }
      var lower = q.toLowerCase();
      var hits = posts.filter(function (p) {
        return (p.title + ' ' + p.tags + ' ' + p.categories + ' ' + p.content).toLowerCase().indexOf(lower) !== -1;
      });
      countEl.textContent = hits.length + '개의 글';
      resultsEl.innerHTML = hits.map(function (p) {
        var idx = p.content.toLowerCase().indexOf(lower);
        var snippet = idx >= 0 ? '…' + p.content.substring(Math.max(0, idx - 40), idx + 80) + '…' : '';
        return '<li><span class="post-date">' + p.date + '</span>' +
               '<a class="post-link" href="' + p.url + '">' + highlight(p.title, q) + '</a>' +
               '<span class="post-cat">' + esc(p.categories) + '</span>' +
               (snippet ? '<div class="muted" style="width:100%;font-size:.85rem">' + highlight(snippet, q) + '</div>' : '') +
               '</li>';
      }).join('');
      history.replaceState(null, '', '?q=' + encodeURIComponent(q));
    }

    fetch(window.SEARCH_JSON).then(function (r) { return r.json(); }).then(function (data) {
      posts = data;
      var initial = new URLSearchParams(location.search).get('q');
      if (initial) { input.value = initial; render(initial); }
    });
    input.addEventListener('input', function () { render(input.value); });
  }

  // ---------- 잔디 캘린더 공통 함수 ----------
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(dt) { return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate()); }
  function fmt(n) { return n.toLocaleString('ko-KR'); }

  // days: [{d:'YYYY-MM-DD', c:개수}] (날짜 오름차순, 빠진 날 없이)
  function streaks(days) {
    var longest = 0, run = 0, best = 0, active = 0;
    days.forEach(function (x) {
      run = x.c > 0 ? run + 1 : 0;
      if (run > longest) longest = run;
      if (x.c > best) best = x.c;
      if (x.c > 0) active++;
    });
    var current = 0, i = days.length - 1;
    if (i >= 0 && days[i].c === 0) i--;              // 오늘 아직 기록 전이면 어제부터 셈
    for (; i >= 0 && days[i].c > 0; i--) current++;
    return { longest: longest, current: current, best: best, active: active };
  }

  // days: [{d, c, l(0~4), tip}] → 월 라벨 + 요일 + 주 단위 격자
  function drawCalendar(el, days) {
    var cells = [];
    if (days.length) {
      var first = new Date(days[0].d + 'T00:00:00');
      for (var p = 0; p < first.getDay(); p++) cells.push(null);
    }
    days.forEach(function (x) { cells.push(x); });
    var weeks = [];
    for (var w = 0; w < cells.length; w += 7) weeks.push(cells.slice(w, w + 7));

    var html = '<div class="gh-months">';
    var lastMonth = -1;
    weeks.forEach(function (wk, wi) {
      var firstDay = wk.find(function (c) { return c; });
      var m = firstDay ? new Date(firstDay.d + 'T00:00:00').getMonth() : -1;
      var label = '';
      if (m !== lastMonth && m !== -1 && wi < weeks.length - 1) { label = (m + 1) + '월'; lastMonth = m; }
      html += '<span>' + label + '</span>';
    });
    html += '</div><div class="gh-body"><div class="gh-days"><span></span><span>월</span><span></span><span>수</span><span></span><span>금</span><span></span></div><div class="gh-grid">';
    weeks.forEach(function (wk) {
      html += '<div class="gh-week">';
      for (var k = 0; k < 7; k++) {
        var c = wk[k];
        if (!c) { html += '<i class="empty"></i>'; continue; }
        html += '<i class="lv' + (c.l || 0) + (c.pre ? ' pre' : '') + '"' +
                (c.pre ? '' : ' data-d="' + c.d + '"') + ' title="' + c.tip + '"></i>';
      }
      html += '</div>';
    });
    el.innerHTML = html + '</div></div>';

    // 모바일: 최근 날짜가 보이도록 오른쪽 끝으로 스크롤
    var wrap = el.parentElement;
    requestAnimationFrame(function () { wrap.scrollLeft = wrap.scrollWidth; });
  }

  // ---------- 공부 기록 잔디 (TIL + 정리글) ----------
  document.querySelectorAll('.study-cal').forEach(function (box) {
    var posts = [];
    try { posts = JSON.parse(box.querySelector('[data-study]').textContent); } catch (e) { return; }
    if (!posts.length) { box.hidden = true; return; }

    var byDay = {};
    posts.forEach(function (p) { (byDay[p.d] = byDay[p.d] || []).push(p); });
    var levelOf = function (n) { return Math.min(n, 4); };
    var WD = ['일', '월', '화', '수', '목', '금', '토'];

    // 기간: 시작일(설정값 또는 첫 글) ~ 오늘
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var firstPost = posts.reduce(function (m, p) { return p.d < m ? p.d : m; }, posts[0].d);
    var startKey = /^\d{4}-\d{2}-\d{2}$/.test(box.dataset.start || '') ? box.dataset.start : firstPost;
    if (firstPost < startKey) startKey = firstPost;
    var start = new Date(startKey + 'T00:00:00');

    // 시작일부터 오늘까지 통계
    var span = [], total = 0, til = 0;
    for (var d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      var list = byDay[ymd(d)] || [];
      span.push({ d: ymd(d), c: list.length });
      total += list.length;
      til += list.filter(function (x) { return x.k === 'til'; }).length;
    }
    var st = streaks(span);
    var set = function (k, v) { var el = box.querySelector('[data-s="' + k + '"]'); if (el) el.textContent = v; };
    set('since', startKey.replace(/-/g, '.') + '부터 · ' + span.length + '일째 기록 중');
    set('total', fmt(total) + '개');
    set('rate', Math.round(st.active / Math.max(span.length, 1) * 100) + '%');
    set('current', st.current + '일');
    set('longest', st.longest + '일');
    set('til', til);
    set('post', total - til);

    var tipOf = function (key, n) { return key.replace(/-/g, '.') + ' · ' + (n ? '기록 ' + n + '개' : '기록 없음'); };

    // ① 월별 보기: 시작한 달 ~ 이번 달 (최근 3개월)
    var monthWrap = box.querySelector('[data-view-panel="month"]');
    function drawMonths() {
      var html = '';
      var m = new Date(today.getFullYear(), today.getMonth() - 2, 1);
      var startMonth = new Date(start.getFullYear(), start.getMonth(), 1);
      if (m < startMonth) m = startMonth;
      for (; m <= today; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
        html += '<div class="month"><p class="month-title">' + m.getFullYear() + '년 ' + (m.getMonth() + 1) + '월</p><div class="month-grid">';
        WD.forEach(function (w) { html += '<span class="wd">' + w + '</span>'; });
        for (var b = 0; b < m.getDay(); b++) html += '<span></span>';
        var last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
        for (var day = 1; day <= last; day++) {
          var dt = new Date(m.getFullYear(), m.getMonth(), day), key = ymd(dt);
          var n = (byDay[key] || []).length;
          if (dt > today) { html += '<i class="future">' + day + '</i>'; continue; }
          if (dt < start) { html += '<i class="pre" title="시작 전">' + day + '</i>'; continue; }
          html += '<i class="lv' + levelOf(n) + (key === ymd(today) ? ' today' : '') +
                  '" data-d="' + key + '" title="' + tipOf(key, n) + '">' + day + '</i>';
        }
        html += '</div></div>';
      }
      monthWrap.innerHTML = html;
      requestAnimationFrame(function () { monthWrap.scrollLeft = monthWrap.scrollWidth; });
    }

    // ② 1년 보기: 최근 1년, 시작 전 날짜는 흐리게
    var yearCal = box.querySelector('[data-cal]');
    function drawYear() {
      var days = [];
      var from = new Date(today); from.setDate(from.getDate() - 364);
      for (var d = new Date(from); d <= today; d.setDate(d.getDate() + 1)) {
        var key = ymd(d), n = (byDay[key] || []).length, pre = d < start;
        days.push({ d: key, c: n, l: levelOf(n), pre: pre, tip: pre ? key.replace(/-/g, '.') + ' · 시작 전' : tipOf(key, n) });
      }
      drawCalendar(yearCal, days);
    }

    // 날짜를 누르면 그날 쓴 글 목록
    var dayBox = box.querySelector('[data-day]');
    var dayTitle = box.querySelector('[data-day-title]');
    var dayList = box.querySelector('[data-day-list]');
    var selected = null;
    function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function showDay(key) {
      selected = key;
      var list = byDay[key] || [];
      var dt = new Date(key + 'T00:00:00');
      box.querySelectorAll('i.sel').forEach(function (x) { x.classList.remove('sel'); });
      box.querySelectorAll('i[data-d="' + key + '"]').forEach(function (x) { x.classList.add('sel'); });
      dayTitle.textContent = (dt.getMonth() + 1) + '월 ' + dt.getDate() + '일 ' + WD[dt.getDay()] + '요일' +
        (list.length ? ' · ' + list.length + '개 기록' : ' · 기록 없음');
      dayList.innerHTML = list.length ? list.map(function (p) {
        return '<li><span class="badge ' + p.k + '">' + (p.k === 'til' ? 'TIL' : '정리글') + '</span>' +
               '<a href="' + p.u + '">' + esc(p.t) + '</a></li>';
      }).join('') : '<li class="muted">이날은 쉬어갔어요 🌙</li>';
      dayBox.hidden = false;
    }
    box.addEventListener('click', function (e) {
      var c = e.target.closest('i[data-d]');
      if (c) showDay(c.dataset.d);
    });

    // 보기 전환 (auto: 시작 후 6개월 전까지는 월별)
    var tabs = box.querySelectorAll('.seg-btn[data-mode]');
    function setMode(mode) {
      tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.mode === mode); });
      box.querySelectorAll('[data-view-panel]').forEach(function (p) { p.hidden = p.dataset.viewPanel !== mode; });
      box.classList.toggle('is-month', mode === 'month');
      if (mode === 'month') drawMonths(); else drawYear();
      if (selected) showDay(selected);
    }
    tabs.forEach(function (t) { t.addEventListener('click', function () { setMode(t.dataset.mode); }); });
    var mode = box.dataset.view;
    if (mode !== 'month' && mode !== 'year') mode = span.length < 183 ? 'month' : 'year';
    setMode(mode);

    // 처음엔 가장 최근에 기록한 날을 보여줌
    for (var i = span.length - 1; i >= 0; i--) { if (span[i].c) { showDay(span[i].d); break; } }
  });

  // ---------- 활동 기록: 공부 기록 / GitHub / 3D 탭 ----------
  var act = document.getElementById('activity');
  if (act) {
    var tabBtns = act.querySelectorAll('[data-tab]');
    var tabPanels = act.querySelectorAll('[data-tab-panel]');
    var tabBar = act.querySelector('[data-tabs]');
    var available = { study: !act.querySelector('.study-cal[hidden]'), github: false, '3d': false };
    var saved = null;
    try { saved = localStorage.getItem('activity-tab'); } catch (e) {}

    function showTab(name, remember) {
      tabBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
      tabPanels.forEach(function (p) {
        p.hidden = p.dataset.tabPanel !== name;
        // 숨겨진 채로 그려진 잔디는 보일 때 최근 날짜(오른쪽 끝)로 스크롤
        if (!p.hidden) p.querySelectorAll('.gh-cal-wrap').forEach(function (w) { w.scrollLeft = w.scrollWidth; });
      });
      if (remember) { try { localStorage.setItem('activity-tab', name); } catch (e) {} }
    }
    function refreshTabs() {
      var visible = [];
      tabBtns.forEach(function (b) { b.hidden = !available[b.dataset.tab]; if (!b.hidden) visible.push(b.dataset.tab); });
      tabBar.hidden = visible.length < 2;                // 탭이 하나뿐이면 버튼 숨김
      act.hidden = visible.length === 0;
      var current = act.querySelector('[data-tab].active');
      var want = (saved && available[saved]) ? saved : (current && available[current.dataset.tab] ? current.dataset.tab : visible[0]);
      if (want) showTab(want, false);
    }
    tabBtns.forEach(function (b) { b.addEventListener('click', function () { showTab(b.dataset.tab, true); }); });
    refreshTabs();

    // 3D 이미지가 실제로 있는지 확인
    var imgs = act.querySelectorAll('.contrib-frame img');
    var probe = new Image();
    probe.onload = function () {
      imgs[0].src = act.dataset.svgLight; imgs[1].src = act.dataset.svgDark;
      available['3d'] = true; refreshTabs();
    };
    probe.src = act.dataset.svgLight;

    // GitHub 데이터
    fetch(act.dataset.json, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) { renderGitHub(data); available.github = true; refreshTabs(); })
      .catch(function () { /* 아직 데이터 없음 */ });
  }

  function renderGitHub(data) {
    var WDK = ['일', '월', '화', '수', '목', '금', '토'];
    var repos = data.repos || {};
    var days = (data.days || []).map(function (x) {
      return { d: x.d, c: x.c, l: x.l, tip: x.d.replace(/-/g, '.') + ' · ' + (x.c ? x.c + '회 기여' : '기여 없음') };
    });
    var st = streaks(days);
    var set = function (k, v) { var el = act.querySelector('[data-stat="' + k + '"]'); if (el) el.textContent = v; };
    set('total', fmt(data.total || 0) + '회');
    set('current', st.current + '일');
    set('longest', st.longest + '일');
    set('best', st.best + '회');
    if (data.updatedAt) {
      var u = new Date(data.updatedAt);
      set('updated', '· ' + (u.getMonth() + 1) + '월 ' + u.getDate() + '일 갱신');
    }

    // 사용 언어 비율 막대 (상위 5개 + 기타)
    var langs = data.languages || [];
    if (langs.length) {
      var top = langs.slice(0, 5), rest = langs.slice(5);
      var restPct = Math.round(rest.reduce(function (a, l) { return a + l.pct; }, 0) * 10) / 10;
      if (restPct > 0) top.push({ name: '기타', color: null, pct: restPct });
      var bar = act.querySelector('[data-lang-bar]');
      var legend = act.querySelector('[data-lang-legend]');
      bar.innerHTML = top.map(function (l) {
        return '<span style="width:' + l.pct + '%;background:' + safeColor(l.color) + '" title="' + escHtml(l.name) + ' ' + l.pct + '%"></span>';
      }).join('');
      legend.innerHTML = top.map(function (l) {
        return '<li><i style="background:' + safeColor(l.color) + '"></i><b>' + escHtml(l.name) + '</b> ' + l.pct + '%</li>';
      }).join('');
      act.querySelector('[data-lang]').hidden = false;
    }

    var cal = document.getElementById('gh-cal');
    drawCalendar(cal, days);

    // 날짜를 누르면 그날 커밋한 저장소
    var box = act.querySelector('[data-gh-day]');
    var title = act.querySelector('[data-gh-day-title]');
    var list = act.querySelector('[data-gh-day-list]');
    var byDate = {};
    days.forEach(function (x) { byDate[x.d] = x.c; });
    function showDay(key) {
      cal.querySelectorAll('.sel').forEach(function (x) { x.classList.remove('sel'); });
      var cell = cal.querySelector('[data-d="' + key + '"]');
      if (cell) cell.classList.add('sel');
      var dt = new Date(key + 'T00:00:00');
      var total = byDate[key] || 0;
      var rs = repos[key] || [];
      var commits = rs.reduce(function (a, r) { return a + r.c; }, 0);
      title.textContent = (dt.getMonth() + 1) + '월 ' + dt.getDate() + '일 ' + WDK[dt.getDay()] + '요일' +
        (total ? ' · ' + total + '회 기여' : ' · 기여 없음');
      var html = rs.map(function (r) {
        return '<li><span class="badge repo">커밋 ' + r.c + '</span><a href="' + escHtml(r.u) + '">' + escHtml(r.n) + '</a></li>';
      }).join('');
      if (total > commits) {
        html += '<li class="muted"><span class="badge etc">기타 ' + (total - commits) + '</span>' +
                (rs.length ? '이슈 · PR · 비공개 저장소 활동 등' : '저장소별 정보가 아직 없어요 (다음 갱신 때 반영)') + '</li>';
      }
      if (!total) html = '<li class="muted">이날은 쉬어갔어요 🌙</li>';
      list.innerHTML = html;
      box.hidden = false;
    }
    cal.addEventListener('click', function (e) {
      var c = e.target.closest('[data-d]');
      if (c) showDay(c.dataset.d);
    });
    for (var i = days.length - 1; i >= 0; i--) { if (days[i].c) { showDay(days[i].d); break; } }
  }

  function safeColor(c) { return /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : 'var(--muted)'; }

  function escHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
})();
