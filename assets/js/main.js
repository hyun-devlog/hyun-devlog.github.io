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
        html += '<i class="lv' + (c.l || 0) + '" data-d="' + c.d + '" title="' + c.tip + '"></i>';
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
    var raw = box.querySelector('[data-study]');
    var posts = [];
    try { posts = JSON.parse(raw.textContent); } catch (e) { return; }

    // 날짜별로 묶기
    var byDay = {};
    posts.forEach(function (p) { (byDay[p.d] = byDay[p.d] || []).push(p); });

    // 오늘까지 최근 1년(+이번 주 앞부분)
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var start = new Date(today); start.setDate(start.getDate() - 364);
    var days = [], total = 0, til = 0, post = 0;
    for (var d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      var key = ymd(d), list = byDay[key] || [];
      var t = list.filter(function (x) { return x.k === 'til'; }).length;
      var n = list.length;
      total += n; til += t; post += n - t;
      days.push({
        d: key, c: n, l: Math.min(n, 4),
        tip: key.replace(/-/g, '.') + ' · ' + (n ? '기록 ' + n + '개' : '기록 없음')
      });
    }

    var st = streaks(days);
    var set = function (k, v) { var el = box.querySelector('[data-s="' + k + '"]'); if (el) el.textContent = v; };
    set('total', fmt(total) + '개');
    set('days', st.active + '일');
    set('current', st.current + '일');
    set('longest', st.longest + '일');
    set('til', til);
    set('post', post);

    var cal = box.querySelector('[data-cal]');
    drawCalendar(cal, days);

    // 날짜를 누르면 그날 쓴 글 목록
    var dayBox = box.querySelector('[data-day]');
    var dayTitle = box.querySelector('[data-day-title]');
    var dayList = box.querySelector('[data-day-list]');
    function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function showDay(key) {
      var list = byDay[key] || [];
      var dt = new Date(key + 'T00:00:00');
      cal.querySelectorAll('i.sel').forEach(function (x) { x.classList.remove('sel'); });
      var cell = cal.querySelector('i[data-d="' + key + '"]');
      if (cell) cell.classList.add('sel');
      dayTitle.textContent = (dt.getMonth() + 1) + '월 ' + dt.getDate() + '일 ' +
        ['일', '월', '화', '수', '목', '금', '토'][dt.getDay()] + '요일' +
        (list.length ? ' · ' + list.length + '개 기록' : ' · 기록 없음');
      dayList.innerHTML = list.map(function (p) {
        return '<li><span class="badge ' + p.k + '">' + (p.k === 'til' ? 'TIL' : '정리글') + '</span>' +
               '<a href="' + p.u + '">' + esc(p.t) + '</a></li>';
      }).join('');
      dayBox.hidden = false;
    }
    cal.addEventListener('click', function (e) {
      var c = e.target.closest('i[data-d]');
      if (c) showDay(c.dataset.d);
    });
    // 처음엔 가장 최근에 기록한 날을 보여줌
    for (var i = days.length - 1; i >= 0; i--) { if (days[i].c) { showDay(days[i].d); break; } }
  });

  // ---------- GitHub 실제 잔디 (캘린더 + 3D) ----------
  var gh = document.getElementById('gh-contrib');
  if (gh) {
    var tabs = gh.querySelectorAll('.seg-btn');
    var panels = gh.querySelectorAll('.gh-panel');
    var has = { cal: false, '3d': false };

    function show(view) {
      tabs.forEach(function (t) { t.classList.toggle('active', t.dataset.view === view); });
      panels.forEach(function (p) { p.hidden = p.dataset.panel !== view; });
    }
    function settle() {
      if (!has.cal && !has['3d']) return;            // 둘 다 없으면 계속 숨김
      gh.hidden = false;
      gh.querySelector('.seg').hidden = !(has.cal && has['3d']);
      show(has.cal ? 'cal' : '3d');
    }
    tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.dataset.view); }); });

    // 3D 이미지가 실제로 있는지 확인
    var imgs = gh.querySelectorAll('.contrib-frame img');
    var probe = new Image();
    probe.onload = function () {
      imgs[0].src = gh.dataset.svgLight; imgs[1].src = gh.dataset.svgDark;
      has['3d'] = true; settle();
    };
    probe.src = gh.dataset.svgLight;

    // 캘린더 데이터
    fetch(gh.dataset.json, { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) { renderGitHub(data); has.cal = true; settle(); })
      .catch(function () { /* 아직 데이터 없음 */ });
  }

  function renderGitHub(data) {
    var days = (data.days || []).map(function (x) {
      return { d: x.d, c: x.c, l: x.l, tip: x.d.replace(/-/g, '.') + ' · ' + (x.c ? x.c + '회 기여' : '기여 없음') };
    });
    var st = streaks(days);
    var set = function (k, v) { var el = gh.querySelector('[data-stat="' + k + '"]'); if (el) el.textContent = v; };
    set('total', fmt(data.total || 0) + '회');
    set('current', st.current + '일');
    set('longest', st.longest + '일');
    set('best', st.best + '회');
    if (data.updatedAt) {
      var u = new Date(data.updatedAt);
      set('updated', '· ' + (u.getMonth() + 1) + '월 ' + u.getDate() + '일 갱신');
    }
    drawCalendar(document.getElementById('gh-cal'), days);
  }
})();
