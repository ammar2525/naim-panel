/* محرك ربط الصفحات بلوحة تحكم مواقع النعيم (نسخة Firebase)
   - في الوضع العادي: يقرأ التعديلات المعتمدة للصفحة من قاعدة بيانات Firebase ويطبقها.
   - داخل معاينة لوحة التحكم: يستقبل المسودة من اللوحة ويعرضها، ويرسل قائمة العناصر والألوان.
   الاستخدام: <script src="https://ammar2525.github.io/naim-panel/naim-cms.js" data-site="رمز الصفحة"></script> */
(function(){
  var PROJECT='naim-panel';
  var S=document.currentScript;
  var SITE=(S&&S.getAttribute('data-site'))||'unknown';
  // صفحة واحدة تعرض عدة سجلات (مثل صفحة العائلة ?f=): لكل سجل تعديلاته الخاصة
  var PARAM=S&&S.getAttribute('data-site-param');
  if(PARAM){var pv=new URLSearchParams(location.search).get(PARAM)||'';SITE=SITE+'-'+hid(pv)}
  function hid(x){var h=5381;for(var i=0;i<x.length;i++)h=((h*33)^x.charCodeAt(i))>>>0;return h.toString(36)}
  var EDIT=window.name==='cms-preview';
  var SEL='h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,dt,dd,th,td,summary,a,button';
  var ready=false,queued=null,byTag={},keyOf=new Map(),vars=[],touched=new Map(),addNodes={},missing=[],pick=true,selKey=null;

  var st=document.createElement('style');
  st.textContent='.cms-del{opacity:.35!important;outline:2px dashed #c0392b!important;outline-offset:2px}'+
    '.cms-sel{outline:3px solid #2563eb!important;outline-offset:3px!important}'+
    '.cms-hov{outline:2px dashed rgba(37,99,235,.6)!important;outline-offset:2px;cursor:pointer!important}'+
    'html.cms-edit .cms-add{outline:2px dashed #16a34a;outline-offset:2px}';
  document.head.appendChild(st);

  function fp(el){if(el.tagName==='IMG')return ('صورة: '+(el.getAttribute('alt')||(el.getAttribute('src')||'').split('/').pop()||'')).slice(0,60);return (el.textContent||'').replace(/\s+/g,' ').trim().slice(0,60)}
  // الصور المرفوعة من اللوحة محفوظة في قاعدة البيانات (images/رقم)
  var IMG={};
  function loadImg(id){if(!IMG[id])IMG[id]=fetch('https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/images/'+encodeURIComponent(id)).then(function(r){return r.ok?r.json():null}).then(function(d){return d&&d.fields&&d.fields.data?d.fields.data.stringValue:''}).catch(function(){return ''});return IMG[id]}
  function putImg(el,id,alt){loadImg(id).then(function(u){if(!u)return;if(el.tagName==='IMG'){el.src=u;el.removeAttribute('srcset')}else{if(el.tagName==='FIGURE'){var old=el.querySelector('img');if(old)old.remove()}else el.textContent='';var im=document.createElement('img');im.src=u;im.alt=alt||'';im.style.cssText='display:block;max-width:100%;height:auto;margin:0 auto';if(el.tagName==='FIGURE')el.insertBefore(im,el.firstChild);else el.appendChild(im)}})}
  function isColor(v){v=(v||'').trim();if(!v)return false;if(/light-dark\(/.test(v))return true;try{return CSS.supports('color',v)}catch(e){return false}}
  function toHex(rgb){var m=(rgb||'').match(/\d+(\.\d+)?/g);if(!m||m.length<3)return null;return '#'+m.slice(0,3).map(function(n){return ('0'+Math.round(+n).toString(16)).slice(-2)}).join('')}

  function buildIndex(){
    byTag={};keyOf=new Map();
    var all=[].slice.call(document.body.querySelectorAll(SEL)).filter(function(el){
      if(el.closest('#cms-fab,script,style,noscript,template'))return false;
      if(!fp(el))return false;
      return !el.querySelector(SEL); // العناصر النهائية فقط
    });
    all.forEach(function(el){var t=el.tagName.toLowerCase();(byTag[t]=byTag[t]||[]).push(el);keyOf.set(el,t+':'+(byTag[t].length-1))});
    // نصوص داخل div و span و b و small وغيرها لا تغطيها العناصر السابقة: نضيف حاويتها المباشرة
    var extra=[],seen=new Set(),tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),tn;
    while((tn=tw.nextNode())){
      if(tn.textContent.replace(/\s+/g,'').length<2)continue;
      var pe=tn.parentElement;if(!pe||pe===document.body||seen.has(pe))continue;
      if(pe.closest('#cms-fab,script,style,noscript,template,svg'))continue;
      var q=pe,inside=false;while(q){if(keyOf.has(q)){inside=true;break}q=q.parentElement}
      if(inside)continue;seen.add(pe);extra.push(pe);
    }
    extra.forEach(function(el){var t=el.tagName.toLowerCase();(byTag[t]=byTag[t]||[]).push(el);keyOf.set(el,t+':'+(byTag[t].length-1))});
    var imgs=[].slice.call(document.body.querySelectorAll('img')).filter(function(el){return !el.closest('#cms-fab,noscript,template')&&!el.closest('[data-cms-key]')});
    imgs.forEach(function(el){(byTag.img=byTag.img||[]).push(el);keyOf.set(el,'img:'+(byTag.img.length-1))});
    all=all.concat(extra,imgs).sort(function(a,b){return a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1});
    // ألوان الموقع من متغيرات CSS
    var names={};
    [].forEach.call(document.styleSheets,function(sh){var rules;try{rules=sh.cssRules}catch(e){return}
      (function walk(rs){[].forEach.call(rs||[],function(r){
        if(r.cssRules&&!r.style){walk(r.cssRules);return}
        if(!r.style||!r.selectorText||!/:root|html|body/.test(r.selectorText))return;
        for(var i=0;i<r.style.length;i++){var n=r.style[i];if(n.indexOf('--')===0&&isColor(r.style.getPropertyValue(n)))names[n]=1}
      })})(rules)});
    var probe=document.createElement('span');probe.style.display='none';document.body.appendChild(probe);
    var rootCS=getComputedStyle(document.documentElement);
    vars=Object.keys(names).filter(function(n){return rootCS.getPropertyValue(n).trim()}).slice(0,30).map(function(n){probe.style.color='var('+n+')';return {n:n,hex:toHex(getComputedStyle(probe).color)}}).filter(function(v){return v.hex});
    probe.remove();
    return all;
  }
  function find(key,o){
    var p=key.split(':'),list=byTag[p[0]]||[],el=list[+p[1]];
    if(el&&(!o||fp(el)===o))return el;
    if(o){for(var i=0;i<list.length;i++){if(fp(list[i])===o)return list[i]}}
    return null;
  }
  function remember(el){if(!touched.has(el))touched.set(el,{html:el.innerHTML,css:el.style.cssText,src:el.tagName==='IMG'?el.getAttribute('src'):null,srcset:el.tagName==='IMG'?el.getAttribute('srcset'):null})}
  function reset(){
    touched.forEach(function(v,el){if(el.tagName==='IMG'){if(v.src!==null)el.setAttribute('src',v.src);if(v.srcset!==null)el.setAttribute('srcset',v.srcset)}else el.innerHTML=v.html;el.style.cssText=v.css;el.classList.remove('cms-del')});
    touched.clear();
    Object.keys(addNodes).forEach(function(k){addNodes[k].remove()});addNodes={};
    vars.forEach(function(v){document.documentElement.style.removeProperty(v.n)});
    document.body.style.zoom='';missing=[];
  }
  function styleIt(el,e){if(e.fs)el.style.fontSize=(+e.fs)+'px';if(e.c)el.style.color=e.c;if(e.bg)el.style.background=e.bg}
  var TAGS={p:1,h2:1,h3:1,h4:1,li:1,blockquote:1};
  function apply(data){
    if(!ready){queued=data||{};return}
    reset();data=data||{};
    var E=data.edits||{},A=data.adds||{},pre={};
    Object.keys(A).forEach(function(id){var a=A[id];if(a&&(a.after||'').indexOf('add:')!==0)pre[id]=find(a.after||'',a.o)});
    var els={};Object.keys(E).forEach(function(k){els[k]=find(k,(E[k]||{}).o)});
    Object.keys(E).forEach(function(k){var e=E[k]||{},el=els[k];if(!el){missing.push(k);return}
      remember(el);if(typeof e.t==='string'&&el.tagName!=='IMG')el.textContent=e.t;if(e.img)putImg(el,e.img,e.o);styleIt(el,e);
      if(e.del){if(EDIT)el.classList.add('cms-del');else el.style.display='none'}});
    Object.keys(A).map(function(id){return [id,A[id]]}).filter(function(x){return x[1]}).sort(function(a,b){return (a[1].at||0)-(b[1].at||0)}).forEach(function(x){
      var id=x[0],a=x[1],anchor=(a.after||'').indexOf('add:')===0?addNodes[a.after.slice(4)]:pre[id];
      if(!anchor){missing.push('add:'+id);return}
      var isImg=a.tag==='img'&&a.img,tag=isImg?'figure':(TAGS[a.tag]?a.tag:'p'),n=document.createElement(tag);
      if(!isImg&&anchor.tagName.toLowerCase()===tag&&anchor.className)n.className=anchor.className;
      n.classList.add('cms-add');n.setAttribute('data-cms-key','add:'+id);
      if(isImg){n.style.margin='12px 0';putImg(n,a.img,a.t||'');if(a.t){var fc=document.createElement('figcaption');fc.textContent=a.t;fc.style.cssText='text-align:center;font-size:.9em;opacity:.8';n.appendChild(fc)}}else n.textContent=a.t||'';styleIt(n,a);
      anchor.after(n);addNodes[id]=n});
    var V=data.vars||{};
    Object.keys(V).forEach(function(n){if(/^--[\w-]+$/.test(n)&&isColor(V[n]))document.documentElement.style.setProperty(n,V[n])});
    if(data.zoom&&+data.zoom!==1)document.body.style.zoom=String(+data.zoom);
    if(EDIT){mark(selKey);post({type:'cms:applied',missing:missing})}
  }
  function post(m){m.site=SITE;try{window.parent.postMessage(m,'*')}catch(e){}}
  function elFor(key){if(!key)return null;if(key.indexOf('add:')===0)return addNodes[key.slice(4)]||null;return find(key)}
  function mark(key){
    [].forEach.call(document.querySelectorAll('.cms-sel'),function(x){x.classList.remove('cms-sel')});
    selKey=key;var el=elFor(key);if(el){el.classList.add('cms-sel');return el}
  }
  function candidate(t){
    while(t&&t!==document.body){if(t.getAttribute&&t.getAttribute('data-cms-key'))return t;if(keyOf.has(t))return t;t=t.parentElement}
    return null;
  }
  function start(){
    var all=buildIndex();ready=true;
    if(EDIT){
      document.documentElement.classList.add('cms-edit');
      post({type:'cms:index',v:2,title:document.title,vars:vars,items:all.map(function(el){var k=keyOf.get(el),full=(el.textContent||'').replace(/\s+/g,' ').trim();var gEl=el.closest('[data-g]');return {k:k,tag:k.split(':')[0],o:fp(el),x:full.slice(0,160),full:full.slice(0,20000),g:gEl?gEl.getAttribute('data-g'):'',hd:el.closest('header,nav,footer')?1:0,ent:(function(){var c=el.closest('.ec[data-i]');return c?c.getAttribute('data-i')+','+c.getAttribute('data-j'):''})()}})});
      document.addEventListener('mouseover',function(e){if(!pick)return;var c=candidate(e.target);[].forEach.call(document.querySelectorAll('.cms-hov'),function(x){if(x!==c)x.classList.remove('cms-hov')});if(c)c.classList.add('cms-hov')},true);
      document.addEventListener('click',function(e){if(!pick)return;var c=candidate(e.target);e.preventDefault();e.stopPropagation();
        if(c){var k=c.getAttribute('data-cms-key')||keyOf.get(c);mark(k);post({type:'cms:pick',key:k})}},true);
    }
    if(queued!==null){var q=queued;queued=null;apply(q)}
  }
  if(EDIT){
    window.addEventListener('message',function(e){
      if(e.source!==window.parent||!e.data||typeof e.data.type!=='string')return;
      var d=e.data;
      if(d.type==='cms:apply')apply(d.data);
      else if(d.type==='cms:select'){var el=mark(d.key);if(el)el.scrollIntoView({block:'center',behavior:'smooth'})}
      else if(d.type==='cms:img'){if(d.id&&d.url)IMG[d.id]=Promise.resolve(d.url)}
      else if(d.type==='cms:pickmode'){pick=!!d.on;if(!pick)[].forEach.call(document.querySelectorAll('.cms-hov'),function(x){x.classList.remove('cms-hov')})}
    });
  }
  // كثير من الصفحات تبني محتواها بعد التحميل (من ملفات JSON)، فننتظر حتى يهدأ تغيّر الصفحة قبل قراءة عناصرها
  function boot(){
    var t0=Date.now(),last=Date.now();
    var mo=new MutationObserver(function(){last=Date.now()});
    mo.observe(document.body,{childList:true,subtree:true,characterData:true});
    (function wait(){var now=Date.now();
      if((now-last>900&&now-t0>700)||now-t0>8000){mo.disconnect();start();return}
      setTimeout(wait,200)})();
  }
  if(document.readyState==='complete')boot();else window.addEventListener('load',boot);

  // الوضع العادي: قراءة التعديلات المعتمدة من Firebase (قراءة فقط)
  if(!EDIT){
    try{
      fetch('https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/pages/'+encodeURIComponent(SITE))
        .then(function(r){return r.ok?r.json():null})
        .then(function(d){var s=d&&d.fields&&d.fields.data&&d.fields.data.stringValue;if(s)apply(JSON.parse(s))})
        .catch(function(){});
    }catch(e){}
  }
  // زر «تحرير هذه الصفحة»: يظهر فقط في متصفح سبق أن دخل منه مسؤول إلى لوحة التحكم
  if(!EDIT){
    try{
      if(localStorage.getItem('naim-panel-editor')==='1'){
        var base=(S&&S.getAttribute('data-site'))||'';
        var u='https://ammar2525.github.io/naim-panel/?edit='+encodeURIComponent(base)+(PARAM?'&f='+encodeURIComponent(new URLSearchParams(location.search).get(PARAM)||''):'');
        var addBtn=function(){if(document.getElementById('cms-fab'))return;var a=document.createElement('a');a.id='cms-fab';a.href=u;a.textContent='✎';a.title='تحرير هذه الصفحة';a.setAttribute('aria-label','تحرير هذه الصفحة');
          a.style.cssText='position:fixed;bottom:72px;left:18px;z-index:9999;width:44px;height:44px;display:grid;place-items:center;background:#0f4c4a;color:#fff;font:700 20px/1 Tahoma,sans-serif;border-radius:50%;text-decoration:none;box-shadow:0 6px 16px -6px rgba(0,0,0,.5);opacity:.9';
          document.body.appendChild(a)};
        if(document.body)addBtn();else document.addEventListener('DOMContentLoaded',addBtn);
      }
    }catch(e){}
  }
})();
