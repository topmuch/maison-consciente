/* ═══════════════════════════════════════════════════════════════
   MAELLIS — script.js
   Interactions : fade-in au scroll, parallax léger, compteurs,
   header, menu mobile, validation du formulaire de connexion,
   affichage mot de passe, toasts, skeletons.
   ═══════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  var prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Toasts (utilisé sur les deux pages) ──────────────────── */
  function toast(title, message, type) {
    var zone = document.getElementById('toast-zone');
    if (!zone) return;
    var el = document.createElement('div');
    el.className = 'toast toast--' + (type || 'success');
    var icon = type === 'error'
      ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/></svg>'
      : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>';
    el.innerHTML = '<span class="t-ico">' + icon + '</span><div><b>' + title + '</b><p>' + message + '</p></div>';
    zone.appendChild(el);
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 320);
    }, 4200);
  }
  window.maellisToast = toast;

  /* ── Fade-in au scroll (Intersection Observer) ────────────── */
  var revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !prefersReduced) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  }

  /* ── Parallax léger sur le hero ───────────────────────────── */
  var parallaxEls = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
  var ticking = false;
  function parallax() {
    if (prefersReduced || window.innerWidth <= 768) return;
    var y = window.scrollY || window.pageYOffset;
    parallaxEls.forEach(function (el) {
      var factor = parseFloat(el.getAttribute('data-parallax')) || 0;
      el.style.transform = 'translateY(' + (y * factor).toFixed(1) + 'px)';
    });
    ticking = false;
  }
  if (parallaxEls.length) {
    window.addEventListener('scroll', function () {
      if (!ticking) { window.requestAnimationFrame(parallax); ticking = true; }
    }, { passive: true });
  }

  /* ── Header : ombre au scroll + indicateur de scroll du hero ─ */
  var header = document.querySelector('.site-header');
  var heroScroll = document.querySelector('.hero-scroll');
  if (header || heroScroll) {
    var onScroll = function () {
      var y = window.scrollY || 0;
      if (header) header.classList.toggle('is-scrolled', y > 8);
      if (heroScroll) heroScroll.classList.toggle('is-hidden', y > 80);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ── Menu mobile ──────────────────────────────────────────── */
  var navToggle = document.querySelector('.nav-toggle');
  var mobileMenu = document.getElementById('mobile-menu');
  if (navToggle && mobileMenu) {
    navToggle.addEventListener('click', function () {
      var open = mobileMenu.classList.toggle('is-open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    });
    mobileMenu.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        mobileMenu.classList.remove('is-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ── Compteurs animés (stats hero) ────────────────────────── */
  var counters = document.querySelectorAll('.counter');
  if (counters.length && 'IntersectionObserver' in window && !prefersReduced) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        var target = parseInt(el.getAttribute('data-target'), 10) || 0;
        var start = null;
        var DURATION = 1400;
        function step(ts) {
          if (!start) start = ts;
          var p = Math.min((ts - start) / DURATION, 1);
          var eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased);
          if (p < 1) window.requestAnimationFrame(step);
        }
        window.requestAnimationFrame(step);
        cio.unobserve(el);
      });
    }, { threshold: 0.4 });
    counters.forEach(function (el) { cio.observe(el); });
  } else {
    counters.forEach(function (el) {
      el.textContent = el.getAttribute('data-target') || el.textContent;
    });
  }

  /* ── Skeletons : retirés dès que les images sont chargées ─── */
  document.querySelectorAll('img.skeleton').forEach(function (img) {
    var clear = function () { img.classList.remove('skeleton'); };
    if (img.complete && img.naturalWidth > 0) clear();
    else { img.addEventListener('load', clear); img.addEventListener('error', clear); }
  });

  /* ══════════════════════════════════════════════════════════
     PAGE DE CONNEXION — validation & interactions
     ══════════════════════════════════════════════════════════ */
  var form = document.getElementById('login-form');
  if (!form) return;

  var emailInput = document.getElementById('email');
  var passwordInput = document.getElementById('password');
  var emailField = document.getElementById('field-email');
  var passwordField = document.getElementById('field-password');
  var submitBtn = document.getElementById('submit-btn');
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function setError(fieldEl, inputEl, message) {
    fieldEl.classList.toggle('is-error', !!message);
    var errEl = fieldEl.querySelector('.field-error');
    if (errEl) errEl.textContent = message || '';
    inputEl.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function validateEmail(silent) {
    var v = emailInput.value.trim();
    if (!v) { if (!silent) setError(emailField, emailInput, 'L\u2019adresse e-mail est requise.'); return !silent ? false : false; }
    if (!EMAIL_RE.test(v)) { if (!silent) setError(emailField, emailInput, 'Format d\u2019e-mail invalide (ex. vous@exemple.sn).'); return false; }
    setError(emailField, emailInput, '');
    return true;
  }

  function validatePassword(silent) {
    var v = passwordInput.value;
    if (!v) { if (!silent) setError(passwordField, passwordInput, 'Le mot de passe est requis.'); return false; }
    if (v.length < 8) { if (!silent) setError(passwordField, passwordInput, 'Minimum 8 caractères.'); return false; }
    setError(passwordField, passwordInput, '');
    return true;
  }

  emailInput.addEventListener('blur', function () { validateEmail(true); });
  passwordInput.addEventListener('blur', function () { validatePassword(true); });
  emailInput.addEventListener('input', function () { if (emailField.classList.contains('is-error')) validateEmail(); });
  passwordInput.addEventListener('input', function () { if (passwordField.classList.contains('is-error')) validatePassword(); });

  /* Afficher / masquer le mot de passe */
  var toggleEye = document.getElementById('toggle-eye');
  var eyeOpen = document.getElementById('eye-open');
  var eyeClosed = document.getElementById('eye-closed');
  if (toggleEye) {
    toggleEye.addEventListener('click', function () {
      var show = passwordInput.type === 'password';
      passwordInput.type = show ? 'text' : 'password';
      eyeOpen.style.display = show ? 'none' : '';
      eyeClosed.style.display = show ? '' : 'none';
      toggleEye.setAttribute('aria-pressed', show ? 'true' : 'false');
      toggleEye.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
      passwordInput.focus();
    });
  }

  /* Se souvenir de moi (démo : localStorage) */
  var remember = document.getElementById('remember');
  try {
    var savedEmail = localStorage.getItem('maellis-demo-email');
    if (savedEmail) { emailInput.value = savedEmail; remember.checked = true; }
  } catch (e) { /* localStorage indisponible */ }

  /* Soumission : validation → spinner → toast succès/erreur (démo) */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var okEmail = validateEmail();
    var okPassword = validatePassword();
    if (!okEmail) { emailInput.focus(); return; }
    if (!okPassword) { passwordInput.focus(); return; }

    submitBtn.classList.add('is-loading');
    submitBtn.disabled = true;

    /* Démo : simulation réseau. Point d'intégration : remplacer par
       un vrai appel fetch vers votre API d'authentification. */
    window.setTimeout(function () {
      submitBtn.classList.remove('is-loading');
      submitBtn.disabled = false;
      try {
        if (remember.checked) localStorage.setItem('maellis-demo-email', emailInput.value.trim());
        else localStorage.removeItem('maellis-demo-email');
      } catch (err) { /* ignore */ }
      toast('Connexion réussie ✨', 'Redirection vers la connexion sécurisée…');
      window.setTimeout(function () {
        window.location.href = '/connexion';
      }, 1100);
    }, 1400);
  });

  /* Boutons sociaux + mot de passe oublié (démo) */
  document.querySelectorAll('.social-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      toast('Redirection', 'Poursuivez avec la connexion sécurisée Maellis.');
      window.setTimeout(function () {
        window.location.href = '/connexion';
      }, 800);
    });
  });
  var forgot = document.getElementById('forgot-link');
  if (forgot) {
    forgot.addEventListener('click', function (e) {
      e.preventDefault();
      toast('Réinitialisation', 'Un lien de réinitialisation serait envoyé par e-mail (démo).');
    });
  }
})();
