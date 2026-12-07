/* Cookie choice (December 7th 2026). Visitors in the EU, UK, Switzerland and California are asked before the
   Meta Pixel and Google Analytics load. Everyone else gets them as before. The tracking snippets on each page
   are held as <script type="text/plain" data-eas-track> and are run from here once they are allowed. */
(function(){
  var live = location.protocol.indexOf('http')===0 && !/localhost|127\./.test(location.hostname);
  var ran = false;
  function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
  function set(k,v){try{localStorage.setItem(k,v)}catch(e){}}
  function run(){
    if(ran) return; ran = true;
    function go(){
      var held = document.querySelectorAll('script[type="text/plain"][data-eas-track]');
      for(var i=0;i<held.length;i++){ var n=document.createElement('script'); n.text=held[i].text; held[i].parentNode.insertBefore(n,held[i]); held[i].removeAttribute('data-eas-track'); }
    }
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',go); else go();
  }
  function banner(){
    function build(){
      if(document.getElementById('eas-cookie')) return;
      var b=document.createElement('div'); b.id='eas-cookie'; b.setAttribute('role','dialog'); b.setAttribute('aria-label','Cookie choice');
      b.style.cssText='position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483000;max-width:520px;margin:0 auto;background:#16161b;color:#f4f4f5;border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:16px 18px;font:15px/1.5 Inter,system-ui,sans-serif;box-shadow:0 18px 50px -12px rgba(0,0,0,.8)';
      b.innerHTML='<p style="margin:0 0 12px">We use cookies to see how this site is used and to measure our ads. <a href="/privacy/" style="color:#7ca2ff">Privacy Policy</a></p><div style="display:flex;gap:10px"><button type="button" data-c="yes" style="flex:1;min-height:44px;border:0;border-radius:12px;background:#1E5BFF;color:#fff;font:600 15px/1 \'Space Grotesk\',system-ui,sans-serif;cursor:pointer">Accept</button><button type="button" data-c="no" style="flex:1;min-height:44px;border:1px solid rgba(255,255,255,.16);border-radius:12px;background:transparent;color:#f4f4f5;font:600 15px/1 \'Space Grotesk\',system-ui,sans-serif;cursor:pointer">Decline</button></div>';
      b.addEventListener('click',function(e){ var c=e.target&&e.target.getAttribute&&e.target.getAttribute('data-c'); if(!c) return; set('eas_consent',c); b.parentNode.removeChild(b); if(c==='yes') run(); });
      document.body.appendChild(b);
    }
    if(document.body) build(); else document.addEventListener('DOMContentLoaded',build);
  }
  // The privacy page's link: ask again.
  window.easCookieChoice = function(){ try{localStorage.removeItem('eas_consent')}catch(e){} banner(); };
  if(!live) return;
  var choice = get('eas_consent'), region = get('eas_region');
  function decide(r){
    if(r!=='ask') return run();
    if(choice==='yes') return run();
    if(choice==='no') return;
    if(navigator.globalPrivacyControl){ set('eas_consent','no'); return; }
    banner();
  }
  if(region==='ask'||region==='free') return decide(region);
  // First visit: ask the site where this visitor is. If that fails, behave as before.
  var done=false, t=setTimeout(function(){ if(!done){done=true;run();} },3000);
  fetch('/api/region').then(function(r){return r.json()}).then(function(j){
    if(done) return; done=true; clearTimeout(t);
    var r=(j&&j.ask)?'ask':'free'; set('eas_region',r); decide(r);
  }).catch(function(){ if(!done){done=true;clearTimeout(t);run();} });
})();
