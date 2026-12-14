const nav = document.getElementById('nav');
window.addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 48), {passive:true});

function setMob(open){
  document.getElementById('mob-nav').classList.toggle('open', open);
  const b = document.getElementById('burger');
  b.classList.toggle('open', open);
  b.setAttribute('aria-expanded', open);
  document.body.classList.toggle('mob-lock', open);
}
function toggleMob(){ setMob(!document.getElementById('mob-nav').classList.contains('open')); }
function closeMob(){ setMob(false); }
document.getElementById('burger').addEventListener('click', toggleMob);
document.querySelectorAll('[data-close-mob]').forEach(a => a.addEventListener('click', closeMob));
window.addEventListener('resize', () => { if (innerWidth > 900) closeMob(); }, {passive:true});
document.addEventListener('keydown', e => { if(e.key==='Escape') closeMob(); });
window.closeMob = closeMob;
