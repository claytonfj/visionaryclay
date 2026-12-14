if (window.gsap && window.ScrollTrigger) {
  gsap.registerPlugin(ScrollTrigger);
  // Avoid jumps when the mobile address bar shows/hides
  ScrollTrigger.config({ ignoreMobileResize: true });
  gsap.config({ nullTargetWarn: false });
  // Recalculate positions once images/fonts are loaded
  window.addEventListener('load', () => ScrollTrigger.refresh());
}

function boot() {
  gsap.to('.hero-chip', { opacity:1, y:0, duration:.7, ease:'power3.out', delay:.05 });
  document.querySelectorAll('.hero-title .line span').forEach((s,i) => {
    gsap.to(s, { y:0, opacity:1, duration:1, ease:'power4.out', delay:.18+i*.13 });
  });
  gsap.to('.hero-sub',   { opacity:1, y:0, duration:.8, ease:'power3.out', delay:.62 });
  gsap.to('.hero-btns',  { opacity:1, y:0, duration:.8, ease:'power3.out', delay:.82 });
  gsap.to('#hero-stats', { opacity:1, y:0, duration:.8, ease:'power3.out', delay:1.05 });

  gsap.to('#hero-bg', {
    y: window.innerWidth <= 768 ? 60 : 130, ease:'none',
    scrollTrigger:{ trigger:'#hero', start:'top top', end:'bottom top', scrub:true }
  });

  gsap.utils.toArray('.s-label').forEach(el => {
    gsap.to(el, { opacity:1, x:0, duration:.6, ease:'power2.out', scrollTrigger:{trigger:el,start:'top 88%'} });
  });

  gsap.utils.toArray('.s-title').forEach(el => {
    gsap.from(el, { opacity:0, y:36, duration:.8, ease:'power3.out', scrollTrigger:{trigger:el,start:'top 88%'} });
  });

  gsap.utils.toArray('.s-card').forEach((el,i) => {
    gsap.to(el, { opacity:1, y:0, duration:.7, ease:'power3.out', delay:i*.07,
      scrollTrigger:{trigger:el,start:'top 90%'} });
  });

  gsap.utils.toArray('.pack').forEach((el,i) => {
    gsap.to(el, { opacity:1, y:0, duration:.8, ease:'power3.out', delay:i*.1,
      scrollTrigger:{trigger:el,start:'top 90%'} });
  });

  gsap.utils.toArray('.proc-step').forEach((el,i) => {
    gsap.to(el, { opacity:1, x:0, duration:.6, ease:'power3.out', delay:i*.09,
      scrollTrigger:{trigger:el,start:'top 88%'} });
  });

  gsap.utils.toArray('.faq-item').forEach((el,i) => {
    gsap.to(el, { opacity:1, y:0, duration:.5, ease:'power2.out', delay:i*.06,
      scrollTrigger:{trigger:el,start:'top 90%'} });
  });

  gsap.from('.cta-title', { opacity:0, y:55, duration:1, ease:'power3.out',
    scrollTrigger:{trigger:'#cta',start:'top 78%'} });

  document.querySelectorAll('[data-count]').forEach(el => {
    const target = +el.getAttribute('data-count');
    ScrollTrigger.create({
      trigger: el, start:'top 85%', once:true,
      onEnter: () => gsap.to({v:0},{v:target,duration:1.6,ease:'power2.out',
        onUpdate(){ el.textContent = Math.floor(this.targets()[0].v)+'+'; }
      })
    });
  });

  const feat = document.querySelector('.pack.featured');
  if(feat){
    feat.addEventListener('mousemove', e => {
      const r = feat.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      feat.style.background = `radial-gradient(400px circle at ${x}px ${y}px, rgba(255,215,0,0.08), #1a1500 55%)`;
    });
    feat.addEventListener('mouseleave', () => {
      feat.style.background = 'linear-gradient(135deg,#1a1500,#0c0900)';
    });
  }
}
