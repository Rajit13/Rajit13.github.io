(function(){
  'use strict';
  const key='fahim-site-theme-v1', root=document.documentElement;
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  function chosen(){try{const value=localStorage.getItem(key);if(value==='light'||value==='dark')return value;}catch(e){} return media.matches?'dark':'light';}
  function set(mode,save){
    root.dataset.siteTheme=mode;
    if(save)try{localStorage.setItem(key,mode);}catch(e){}
    const btn=document.querySelector('.site-theme-toggle');
    if(btn){
      const bn=root.lang==='bn', dark=mode==='dark';
      const label=bn?(dark?'দিনের থিম':'রাতের থিম'):(dark?'Day theme':'Night theme');
      btn.querySelector('.theme-label').textContent=label;
      btn.setAttribute('aria-label',label);
      btn.title=label;
    }
    const theme=document.querySelector('meta[name="theme-color"]');
    if(theme) theme.content=mode==='dark'?'#101319':'#f8f7f2';
  }
  set(chosen(),false);
  function init(){
    // SC101's iframe hosts its own control. The wrapper is kept in sync.
    const host=document.querySelector('.author-links,.sky-nav-links,.navlinks,.book-nav,.page-nav');
    if(host&&!document.querySelector('.site-theme-toggle')){
      const btn=document.createElement('button');
      btn.type='button';btn.className='site-theme-toggle';
      btn.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><g class="theme-sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g><path class="theme-moon" d="M20.7 14.4A9 9 0 0 1 9.6 3.3a9 9 0 1 0 11.1 11.1Z"/></svg><span class="theme-label"></span>';
      btn.addEventListener('click',()=>set(root.dataset.siteTheme==='dark'?'light':'dark',true));
      host.append(btn);
    }
    set(chosen(),false);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null)set(chosen(),false);});
  if(media.addEventListener)media.addEventListener('change',()=>set(chosen(),false));
})();
