/*
 * THE ASHTON MOSES EDITORIAL UNIVERSE — INTERACTIONS
 * Scroll-triggered animations, navigation, and interaction behaviors.
 * Uses native Intersection Observer and CSS transitions (no heavy dependencies).
 */

(function () {
  'use strict';

  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Intersection Observer: reveal elements on scroll ──────────────────
  function initScrollReveals() {
    const observerOptions = {
      root: null,
      rootMargin: '0px 0px -10% 0px',
      threshold: 0.1,
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    }, observerOptions);

    document.querySelectorAll('.reveal-on-scroll').forEach((el) => {
      observer.observe(el);
    });
  }

  // ── Reveal text lines (staggered) ─────────────────────────────────────
  function initLineReveals() {
    if (REDUCED_MOTION) return;

    document.querySelectorAll('.reveal-lines').forEach((container) => {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const lines = container.querySelectorAll('.reveal-line');
              lines.forEach((line, index) => {
                setTimeout(() => {
                  line.classList.add('revealed');
                }, index * 120);
              });
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '0px 0px -10% 0px', threshold: 0.15 }
      );
      observer.observe(container);
    });
  }

  // ── Smooth scroll for anchor links ────────────────────────────────────
  function initSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
      anchor.addEventListener('click', (e) => {
        const targetId = anchor.getAttribute('href').slice(1);
        if (!targetId) return;
        const target = document.getElementById(targetId);
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  // ── Active navigation state based on scroll position ──────────────────
  function initScrollSpy() {
    const sections = document.querySelectorAll('section[id]');
    const navLinks = document.querySelectorAll('.site-header nav a[href^="#"]');
    if (sections.length === 0 || navLinks.length === 0) return;

    const observerOptions = { root: null, rootMargin: '-25% 0px -60% 0px', threshold: 0 };
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const id = entry.target.getAttribute('id');
          navLinks.forEach((link) => {
            link.removeAttribute('aria-current');
            if (link.getAttribute('href') === `#${id}`) {
              link.setAttribute('aria-current', 'page');
            }
          });
        }
      });
    }, observerOptions);

    sections.forEach((section) => observer.observe(section));
  }

  // ── Parallax float for decorative elements ────────────────────────────
  function initParallax() {
    if (REDUCED_MOTION) return;

    const elements = document.querySelectorAll('.parallax');
    if (elements.length === 0) return;

    window.addEventListener('scroll', () => {
      const scrollY = window.scrollY;
      elements.forEach((el) => {
        const speed = parseFloat(el.getAttribute('data-speed') || '0.05');
        const y = scrollY * speed;
        el.style.transform = `translateY(${y}px)`;
      });
    });
  }

  // ── Button ripple effect ──────────────────────────────────────────────
  function initButtonRipple() {
    document.querySelectorAll('.btn, .contact-btn, .text-link').forEach((button) => {
      button.addEventListener('click', (e) => {
        if (REDUCED_MOTION) return;
        const rect = button.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        const ripple = document.createElement('span');
        ripple.style.position = 'absolute';
        ripple.style.left = `${x}px`;
        ripple.style.top = `${y}px`;
        ripple.style.width = '0';
        ripple.style.height = '0';
        ripple.style.background = 'rgba(255, 255, 255, 0.4)';
        ripple.style.borderRadius = '50%';
        ripple.style.transform = 'translate(-50%, -50%)';
        ripple.style.pointerEvents = 'none';
        ripple.style.transition = 'width 0.6s ease-out, height 0.6s ease-out, opacity 0.6s ease-out';

        button.style.position = 'relative';
        button.style.overflow = 'hidden';
        button.appendChild(ripple);

        setTimeout(() => {
          ripple.style.width = `${Math.max(rect.width, rect.height) * 2}px`;
          ripple.style.height = `${Math.max(rect.width, rect.height) * 2}px`;
          ripple.style.opacity = '0';
        }, 10);

        setTimeout(() => ripple.remove(), 600);
      });
    });
  }

  // ── Mobile navigation toggle ──────────────────────────────────────────
  function initMobileNav() {
    const toggle = document.querySelector('.nav-toggle');
    const menu = document.querySelector('.nav-menu');
    if (!toggle || !menu) return;

    const lines = toggle.querySelectorAll('.nav-toggle-line');
    if (!menu.id) menu.id = 'site-navigation';
    toggle.setAttribute('aria-controls', menu.id);

    function setMenuOpen(isOpen) {
      menu.classList.toggle('open', isOpen);
      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
      lines.forEach((line) => line.classList.toggle('open', isOpen));
    }

    toggle.addEventListener('click', () => {
      setMenuOpen(!menu.classList.contains('open'));
    });

    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        setMenuOpen(false);
      });
    });

    document.addEventListener('click', (event) => {
      if (!menu.contains(event.target) && !toggle.contains(event.target)) {
        setMenuOpen(false);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.classList.contains('open')) {
        setMenuOpen(false);
        toggle.focus();
      }
    });
  }

  // ── Page transitions between publications ─────────────────────────────
  function initPageTransitions() {
    const transitionOverlay = document.createElement('div');
    transitionOverlay.className = 'page-transition';
    transitionOverlay.innerHTML = `
      <div class="page-transition-content">
        <div class="page-transition-spinner"></div>
        <p style="color:var(--text-muted); font-size:0.9rem; letter-spacing:0.1em; text-transform:uppercase;">Loading environment</p>
      </div>
    `;
    document.body.appendChild(transitionOverlay);

    // Apply transition to internal navigation links (not external, not anchor)
    document.querySelectorAll('a[href]').forEach((link) => {
      const href = link.getAttribute('href');
      if (!href) return;
      if (href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('#')) return;
      if (href.startsWith('javascript:')) return;

      link.addEventListener('click', (e) => {
        if (REDUCED_MOTION) return;
        // Only trigger for same-origin navigation
        e.preventDefault();
        const target = href;

        document.body.classList.add('page-transitioning');
        transitionOverlay.classList.add('active');

        setTimeout(() => {
          window.location.href = target;
        }, 400);
      });
    });
  }

  // ── Initialize all interactions ───────────────────────────────────────
  function init() {
    initScrollReveals();
    initLineReveals();
    initSmoothScroll();
    initScrollSpy();
    initParallax();
    initButtonRipple();
    initMobileNav();
    initPageTransitions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Public API
  window.Interactions = { init };
})();