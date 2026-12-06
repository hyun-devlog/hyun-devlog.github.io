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

  // ---------- TIL 잔디 (최근 1년) ----------
  var grass = document.getElementById('til-grass');
  if (grass) {
    var counts = {};
    (grass.dataset.dates || '').split(',').forEach(function (d) {
      if (d) counts[d] = (counts[d] || 0) + 1;
    });
    var today = new Date();
    var start = new Date(today);
    start.setDate(start.getDate() - 364 - start.getDay()); // 일요일부터 시작
    var cells = '';
    for (var d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
      var key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
                String(d.getDate()).padStart(2, '0');
      var n = counts[key] || 0;
      cells += '<span class="' + (n >= 2 ? 'on on2' : n === 1 ? 'on' : '') +
               '" title="' + key + (n ? ' · ' + n + '개' : '') + '"></span>';
    }
    grass.innerHTML = cells;
  }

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
      .then(function (data) { renderCalendar(data); has.cal = true; settle(); })
      .catch(function () { /* 아직 데이터 없음 */ });
  }

  function renderCalendar(data) {
    var days = data.days || [];
    var cal = document.getElementById('gh-cal');
    var fmt = function (n) { return n.toLocaleString('ko-KR'); };

    // 통계: 최장/현재 연속, 하루 최다
    var longest = 0, run = 0, best = 0;
    days.forEach(function (d) {
      run = d.c > 0 ? run + 1 : 0;
      if (run > longest) longest = run;
      if (d.c > best) best = d.c;
    });
    var current = 0, i = days.length - 1;
    if (i >= 0 && days[i].c === 0) i--;              // 오늘 아직 기여 전이면 어제부터 셈
    for (; i >= 0 && days[i].c > 0; i--) current++;

    var set = function (k, v) { var el = gh.querySelector('[data-stat="' + k + '"]'); if (el) el.textContent = v; };
    set('total', fmt(data.total || 0) + '회');
    set('current', current + '일');
    set('longest', longest + '일');
    set('best', best + '회');
    if (data.updatedAt) {
      var u = new Date(data.updatedAt);
      set('updated', '· ' + (u.getMonth() + 1) + '월 ' + u.getDate() + '일 갱신');
    }

    // 주(열) 단위로 묶기 — 첫 주는 일요일 앞을 빈칸으로 채움
    var cells = [];
    if (days.length) {
      var first = new Date(days[0].d + 'T00:00:00');
      for (var p = 0; p < first.getDay(); p++) cells.push(null);
    }
    days.forEach(function (d) { cells.push(d); });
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
        var tip = c.d.replace(/-/g, '.') + ' · ' + (c.c ? c.c + '회 기여' : '기여 없음');
        html += '<i class="lv' + (c.l || 0) + '" title="' + tip + '"></i>';
      }
      html += '</div>';
    });
    cal.innerHTML = html + '</div></div>';

    // 모바일: 최근 날짜가 보이도록 오른쪽 끝으로 스크롤
    var wrap = cal.parentElement;
    requestAnimationFrame(function () { wrap.scrollLeft = wrap.scrollWidth; });
  }
})();
