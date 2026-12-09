/* naim-live.js — يربط أي موقع من مواقع النعيم بلوحة التحكم.
   الاستخدام: ضع هذا السطر قبل </body> في index.html للموقع:
   <script src="https://ammar2525.github.io/naim-panel/naim-live.js" data-project="معرّف مشروع Firebase" data-site="رمز الموقع" defer></script>

   ما يفعله:
   1) النصوص: أي عنصر فيه data-naim-text="المفتاح" يأخذ نصه من «النصوص والعناوين» في اللوحة.
   2) المظهر: يضبط ألوان الموقع وحجم الخط عبر متغيرات CSS:
      --naim-primary و --naim-accent و --naim-bg و --naim-font-size
   3) المحتوى: أي عنصر فيه data-naim-list="اسم القسم" تُعرض فيه مواد ذلك القسم.
      (ضع data-naim-list="*" لعرض كل المواد)
   4) يطلق حدث naim:content على document ومعه كل البيانات، لمن يريد عرضاً خاصاً.
   القراءة فقط — لا يستطيع الزائر تعديل أي شيء. */
(function () {
  var me = document.currentScript;
  var PROJECT = me && me.dataset.project, SITE = me && me.dataset.site;
  if (!PROJECT || !SITE) { console.warn('naim-live: data-project و data-site مطلوبان'); return; }
  var BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents';

  function val(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('nullValue' in v) return null;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
    if ('mapValue' in v) return obj(v.mapValue.fields);
    return null;
  }
  function obj(f) { var o = {}; for (var k in (f || {})) o[k] = val(f[k]); return o; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }

  var settingsP = fetch(BASE + '/settings/' + encodeURIComponent(SITE)).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { return d ? obj(d.fields) : {}; });
  var itemsP = fetch(BASE + ':runQuery', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'items' }], where: { fieldFilter: { field: { fieldPath: 'site' }, op: 'EQUAL', value: { stringValue: SITE } } } } })
  }).then(function (r) { return r.ok ? r.json() : []; }).then(function (rows) {
    return rows.filter(function (r) { return r.document; }).map(function (r) {
      var o = obj(r.document.fields); o.id = r.document.name.split('/').pop(); return o;
    }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  });

  Promise.all([settingsP, itemsP]).then(function (res) {
    var s = res[0] || {}, items = res[1] || [];
    var root = document.documentElement.style;
    if (s.primary) root.setProperty('--naim-primary', s.primary);
    if (s.accent) root.setProperty('--naim-accent', s.accent);
    if (s.bg) root.setProperty('--naim-bg', s.bg);
    if (s.fontSize) root.setProperty('--naim-font-size', s.fontSize + 'px');
    var texts = s.texts || {};
    document.querySelectorAll('[data-naim-text]').forEach(function (el) {
      var k = el.getAttribute('data-naim-text'); if (k in texts) el.textContent = texts[k];
    });
    document.querySelectorAll('[data-naim-list]').forEach(function (el) {
      var sec = el.getAttribute('data-naim-list');
      var list = items.filter(function (i) { return sec === '*' || i.section === sec; });
      var tpl = el.querySelector('template');
      el.querySelectorAll('.naim-item').forEach(function (n) { n.remove(); });
      list.forEach(function (i) {
        var node;
        if (tpl) {
          node = tpl.content.firstElementChild.cloneNode(true);
          node.querySelectorAll('[data-f]').forEach(function (f) {
            var k = f.getAttribute('data-f');
            if (k === 'image') { if (safeUrl(i.image)) f.setAttribute('src', i.image); else f.remove(); }
            else if (k === 'link') { if (safeUrl(i.link)) f.setAttribute('href', i.link); else f.remove(); }
            else f.textContent = i[k] || '';
          });
        } else {
          node = document.createElement('article');
          node.innerHTML = (safeUrl(i.image) ? '<img src="' + esc(i.image) + '" alt="' + esc(i.title) + '" style="max-width:100%">' : '') +
            '<h3>' + esc(i.title) + '</h3><p style="white-space:pre-line">' + esc(i.body) + '</p>' +
            (safeUrl(i.link) ? '<a href="' + esc(i.link) + '">المزيد</a>' : '');
        }
        node.classList.add('naim-item');
        el.appendChild(node);
      });
    });
    document.dispatchEvent(new CustomEvent('naim:content', { detail: { settings: s, items: items } }));
  }).catch(function (e) { console.warn('naim-live: تعذر جلب المحتوى', e); });
})();
