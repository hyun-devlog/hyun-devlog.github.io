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
})();
