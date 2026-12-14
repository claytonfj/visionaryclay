(function(){
  // Custom cursor only on devices with a real mouse
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const c = document.getElementById('cur');
  const r = document.getElementById('cur-ring');
  let mx=0, my=0, rx=0, ry=0;
  document.addEventListener('mousemove', e => {
    mx = e.clientX; my = e.clientY;
    c.style.left = mx+'px'; c.style.top = my+'px';
  }, {passive:true});
  (function loop(){ rx+=(mx-rx)*.11; ry+=(my-ry)*.11; r.style.left=rx+'px'; r.style.top=ry+'px'; requestAnimationFrame(loop); })();
  // Délégation : marche aussi pour les éléments ajoutés après coup (réalisations, fiche article)
  const HOVER = 'a,button,summary,label,.faq-q,.chip,.s-card,.pack';
  document.addEventListener('mouseover', e => {
    const on = !!e.target.closest(HOVER);
    c.classList.toggle('big', on); r.classList.toggle('big', on);
  }, {passive:true});
})();
