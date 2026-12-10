const motionTargets = [
  '.home-intro .intro-copy > *',
  '.intro-aside',
  '.section-heading',
  '.program-tile',
  '.category-tile',
  '.resource-card',
  '.stat-card',
  '.programme-stat',
  '.semester-overview > div',
  '.dashboard-resource',
  '.admin-form-panel',
  '.admin-guide',
  '.empty-queue',
  '.notice-band',
  '.listing-heading',
  '.listing-tools',
  '.empty-state',
  '.dashboard-heading',
  '.dashboard-overview',
  '.dashboard-library',
  '.admin-add-section',
  '.site-footer'
].join(',');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let motionStarted = false;

function startMotion() {
  if (motionStarted || document.visibilityState !== 'visible') {
    return;
  }
  motionStarted = true;
  document.body.classList.add('motion-ready');
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });

  function prepareMotion(root = document) {
    const targets = [];
    if (root instanceof Element && root.matches(motionTargets)) {
      targets.push(root);
    }
    targets.push(...root.querySelectorAll(motionTargets));

    targets.forEach((target) => {
      if (target.classList.contains('motion-item')) {
        return;
      }
      target.classList.add('motion-item');
      const siblings = [...target.parentElement.children].filter((sibling) => sibling.matches(motionTargets));
      const position = siblings.indexOf(target);
      target.style.setProperty('--motion-delay', `${Math.min(position, 5) * 85}ms`);
      if (target.matches('.home-intro .intro-copy > *')) {
        target.classList.add('motion-from-left');
      } else if (target.matches('.intro-aside')) {
        target.classList.add('motion-from-right');
      } else if (target.matches('.stat-card, .semester-overview > div')) {
        target.classList.add('motion-scale');
      }
      revealObserver.observe(target);
    });
  }

  prepareMotion();
  const contentObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => mutation.addedNodes.forEach((node) => {
      if (node instanceof Element) {
        prepareMotion(node);
      }
    }));
  });
  contentObserver.observe(document.body, { childList: true, subtree: true });
}

if (!reduceMotion && 'IntersectionObserver' in window) {
  startMotion();
  document.addEventListener('visibilitychange', startMotion);
}