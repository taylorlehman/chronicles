(() => {
  'use strict';

  // Mobile navigation toggle
  const menuBtn = document.querySelector('[data-menu-toggle]');
  const navLinks = document.querySelector('[data-nav-links]');

  if (menuBtn && navLinks) {
    menuBtn.addEventListener('click', () => {
      const isOpen = navLinks.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(isOpen));
    });

    navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        navLinks.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Store button handler:
  // If data-store-url is filled in with a live App Store / Google Play URL,
  // clicking navigates directly to that store listing. While empty/coming-soon,
  // clicking shows a friendly inline toast rather than a dead '#' jump.
  const toastRegion = document.querySelector('[data-toast-region]');
  const toastMessage = document.querySelector('[data-toast-message]');
  const toastClose = document.querySelector('[data-toast-close]');
  let hideTimer = null;

  function showToast(htmlContent) {
    if (!toastRegion || !toastMessage) return;
    toastMessage.innerHTML = htmlContent;
    toastRegion.classList.add('is-visible');
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      toastRegion.classList.remove('is-visible');
    }, 6500);
  }

  function hideToast() {
    if (!toastRegion) return;
    toastRegion.classList.remove('is-visible');
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  if (toastClose) {
    toastClose.addEventListener('click', hideToast);
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideToast();
      if (navLinks && menuBtn && navLinks.classList.contains('is-open')) {
        navLinks.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
    }
  });

  document.querySelectorAll('[data-store-button]').forEach((btn) => {
    const storeUrl = (btn.getAttribute('data-store-url') || '').trim();
    const storeName = btn.getAttribute('data-store-name') || 'Mobile';

    // If Taylor drops in a live store URL, automatically wire href & hide Coming Soon pill
    if (storeUrl && /^https?:\/\//i.test(storeUrl)) {
      if (btn.tagName === 'A') {
        btn.setAttribute('href', storeUrl);
        btn.setAttribute('target', '_blank');
        btn.setAttribute('rel', 'noopener noreferrer');
      }
      const pill = btn.querySelector('.store-coming-pill');
      if (pill) pill.hidden = true;
      btn.setAttribute('data-store-status', 'live');
      return;
    }

    btn.addEventListener('click', (event) => {
      event.preventDefault();
      showToast(
        `<strong>${storeName} release coming soon!</strong> You can play the full Chronicles of Eldermere experience right now in your browser.`
      );
    });
  });
})();
