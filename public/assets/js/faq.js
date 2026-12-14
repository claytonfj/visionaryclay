document.querySelectorAll('.faq-q').forEach(q => {
  q.addEventListener('click', () => {
    const it = q.parentElement;
    const was = it.classList.contains('open');
    document.querySelectorAll('.faq-item').forEach(i => i.classList.remove('open'));
    if(!was) it.classList.add('open');
  });
});
