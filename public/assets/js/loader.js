(function(){
  const bar = document.getElementById('lbar');
  const pct = document.getElementById('lpct');
  const loader = document.getElementById('loader');
  let p = 0, done = false;

  // Reveal everything without animation (used if GSAP fails to load)
  function revealStatic(){
    document.documentElement.classList.add('no-anim');
  }

  function finish(){
    if (done) return;
    done = true;
    if (window.gsap && typeof boot === 'function') {
      gsap.to(loader, {
        opacity: 0, duration: 0.7, ease: 'power2.inOut',
        onComplete: () => {
          loader.style.display = 'none';
          try { boot(); } catch (err) { revealStatic(); }
        }
      });
    } else {
      revealStatic();
      loader.style.transition = 'opacity .7s';
      loader.style.opacity = '0';
      setTimeout(() => { loader.style.display = 'none'; }, 700);
    }
  }

  const t = setInterval(() => {
    p += Math.random() * 28;
    if (p >= 100) {
      p = 100;
      clearInterval(t);
      bar.style.width = '100%';
      pct.textContent = '100%';
      setTimeout(finish, 350);
    }
    bar.style.width = p + '%';
    pct.textContent = Math.floor(p) + '%';
  }, 130);

  // Safety net: never leave the loader stuck on screen
  setTimeout(finish, 5000);
})();
