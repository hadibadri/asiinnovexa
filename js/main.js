/* ASI Innovexa — interactions. No framework; Lenis for the glide when available. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- Smooth scroll ---------- */
  let lenis = null;
  if (!reduced && window.Lenis) {
    lenis = new Lenis({ duration: 1.15, easing: t => 1 - Math.pow(1 - t, 4), smoothWheel: true });
    const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }
  const scrollTo = target => lenis ? lenis.scrollTo(target, { offset: -20 }) : target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    const el = $(id);
    if (!el) return;
    e.preventDefault();
    closeMenu();
    if (el.classList.contains('cap')) { selectCap(el); el.classList.remove('is-lit'); void el.offsetWidth; el.classList.add('is-lit'); }
    scrollTo(el);
  }));

  /* ---------- Hero: the window opens, then follows the eye ---------- */
  const hero = $('[data-hero]');
  const win = $('[data-window]', hero);
  const openHero = () => { hero.classList.add('is-open'); setTimeout(() => hero.classList.add('is-settled'), 2400); };
  if (reduced) openHero();
  else {
    const img = $('.hero__img', hero);
    Promise.race([
      Promise.all([img.decode ? img.decode().catch(() => {}) : Promise.resolve(), document.fonts ? document.fonts.ready : null]),
      new Promise(r => setTimeout(r, 1600)),
    ]).then(() => requestAnimationFrame(() => requestAnimationFrame(openHero)));
  }
  if (finePointer && !reduced) {
    // The photo drifts against the pointer; the cobalt pane steps to the cell you are over
    win.addEventListener('pointermove', e => {
      const r = win.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      win.style.setProperty('--px', ((.5 - x) * 24).toFixed(1) + 'px');
      win.style.setProperty('--py', ((.5 - y) * 18).toFixed(1) + 'px');
      win.style.setProperty('--tc', clamp(Math.floor(x * 4), 0, 3));
      win.style.setProperty('--tr', clamp(Math.floor(y * 5), 0, 3));
    }, { passive: true });
    win.addEventListener('pointerleave', () => { win.style.setProperty('--px', '0px'); win.style.setProperty('--py', '0px'); });
  }

  /* ---------- Nav: hide on the way down, return on the way up ---------- */
  const nav = $('[data-nav]');
  let lastY = 0;
  const onScrollNav = y => {
    nav.classList.toggle('is-hidden', y > lastY && y > 240 && !document.body.classList.contains('menu-open'));
    lastY = y;
  };

  /* ---------- Mobile menu ---------- */
  const toggle = $('[data-menu-toggle]');
  const menu = $('[data-menu]');
  function closeMenu() {
    if (!menu.classList.contains('is-open')) return;
    menu.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.querySelector('.sr').textContent = 'Open menu';
    document.body.classList.remove('menu-open');
    lenis && lenis.start();
    setTimeout(() => { if (!menu.classList.contains('is-open')) menu.hidden = true; }, 900);
  }
  toggle.addEventListener('click', () => {
    if (menu.classList.contains('is-open')) return closeMenu();
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add('is-open'));
    toggle.setAttribute('aria-expanded', 'true');
    toggle.querySelector('.sr').textContent = 'Close menu';
    document.body.classList.add('menu-open');
    lenis && lenis.stop();
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  /* ---------- Desktop dropdowns: hover with a mouse, click or keyboard anywhere ---------- */
  const dds = $$('[data-dd]');
  const setDd = (dd, open) => {
    dd.classList.toggle('is-open', open);
    $('.dd__btn', dd).setAttribute('aria-expanded', String(open));
  };
  const closeDds = except => dds.forEach(d => d !== except && setDd(d, false));
  dds.forEach(dd => {
    const btn = $('.dd__btn', dd);
    let t, hoverAt = 0;
    btn.addEventListener('click', () => {
      // A mouse that just hovered it open shouldn't close it again on the same click
      const open = !dd.classList.contains('is-open') || performance.now() - hoverAt < 500;
      closeDds(dd); setDd(dd, open);
    });
    if (finePointer) {
      dd.addEventListener('pointerenter', () => { clearTimeout(t); if (!dd.classList.contains('is-open')) hoverAt = performance.now(); closeDds(dd); setDd(dd, true); });
      dd.addEventListener('pointerleave', () => { t = setTimeout(() => setDd(dd, false), 180); });
    }
    dd.addEventListener('focusout', e => { if (!dd.contains(e.relatedTarget)) setDd(dd, false); });
    dd.addEventListener('keydown', e => { if (e.key === 'Escape' && dd.classList.contains('is-open')) { setDd(dd, false); btn.focus(); } });
    $$('.dd__panel a', dd).forEach(a => a.addEventListener('click', () => setDd(dd, false)));
  });
  document.addEventListener('click', e => { if (!e.target.closest('[data-dd]')) closeDds(); });

  /* ---------- Statement: words light up as you read ---------- */
  const statement = $('[data-words]');
  (function splitWords(node) {
    [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) frag.append(part);
          else { const s = document.createElement('span'); s.className = 'w'; s.textContent = part; frag.append(s); }
        });
        n.replaceWith(frag);
      } else if (n.classList && n.classList.contains('pill')) n.classList.add('w');
    });
  })(statement);
  const words = $$('.w', statement);
  const updateWords = () => {
    const r = statement.getBoundingClientRect();
    const p = clamp((innerHeight * .85 - r.top) / (r.height + innerHeight * .35), 0, 1);
    const lit = Math.round(p * words.length * 1.1);
    words.forEach((w, i) => w.classList.toggle('on', i < lit));
  };

  /* ---------- Services: an index that drives one window (desktop) or opens in place (small screens) ---------- */
  const caps = $$('.cap');
  const wide = () => innerWidth > 1080;
  function selectCap(cap, toggle) {
    const closing = toggle && !wide() && cap.classList.contains('is-active');
    caps.forEach(c => {
      const on = c === cap && !closing;
      c.classList.toggle('is-active', on);
      $('.cap__row', c).setAttribute('aria-expanded', String(on));
    });
    setTimeout(() => lenis && lenis.resize(), 750);
  }
  caps.forEach(cap => {
    const row = $('.cap__row', cap);
    row.addEventListener('click', () => selectCap(cap, true));
    if (finePointer) row.addEventListener('pointerenter', () => { if (wide() && !cap.classList.contains('is-active')) selectCap(cap); });
  });

  /* ---------- Proposal room ---------- */
  const TEAMS = {
    blue:  { tint: '#1F2EDB', ink: '#F8F9F7', bg: '#DCE2FF', stage: 'Strategy', title: 'Should we bid, and how do we win?',
             text: 'We test the opportunity against your capabilities, map the customer’s hot buttons, and set the win themes every section will carry.',
             checks: ['Bid / No-Bid Call', 'Competitor Read', 'Win Themes'] },
    pink:  { tint: '#E58BA2', ink: '#0E1120', bg: '#F8DFE6', stage: 'Storyboard', title: 'Does the outline answer every requirement?',
             text: 'Before anyone writes long-form, reviewers check the outline and storyboards against the compliance matrix so nothing in Sections L and M is missed.',
             checks: ['Compliance Matrix', 'Section L/M Mapping', 'Storyboards'] },
    red:   { tint: '#D8452F', ink: '#F8F9F7', bg: '#F6D9D2', stage: 'Mock Evaluation', title: 'How would an evaluator score this today?',
             text: 'A fresh team reads the full draft the way the government will, scores it against the evaluation factors, and logs every weakness for fixing.',
             checks: ['Scored Like an Evaluator', 'Strengths and Weaknesses', 'Tracked Dispositions'] },
    gold:  { tint: '#D3A23F', ink: '#0E1120', bg: '#F3E7C8', stage: 'Executive Sign-Off', title: 'Is this the offer we want to make?',
             text: 'Leadership reviews price, risk and commitments together, and signs off on the final solution before production starts.',
             checks: ['Price-to-Win', 'Risk Review', 'Final Approval'] },
    white: { tint: '#FFFFFF', ink: '#0E1120', bg: '#E9ECEF', stage: 'Final Production', title: 'Is it perfect on the page?',
             text: 'Formatting, page counts, file names, forms and certifications are checked line by line, then the package is submitted with time to spare.',
             checks: ['Page and Format Checks', 'Forms and Certifications', 'On-Time Submission'] },
  };
  const room = $('[data-room]');
  const chips = $$('[role="tab"]', room);
  const blob = $('.room__blob', room);
  const copy = $('.room__copy', room);
  const swatchMark = $('.room__swatch .mark', room);
  const placeBlob = btn => {
    blob.style.width = btn.offsetWidth + 'px';
    blob.style.height = btn.offsetHeight + 'px';
    blob.style.transform = `translate(${btn.offsetLeft}px, ${btn.offsetTop}px)`;
  };
  const selectTeam = (btn, focus) => {
    const t = TEAMS[btn.dataset.team];
    chips.forEach(c => { c.setAttribute('aria-selected', c === btn); c.tabIndex = c === btn ? 0 : -1; });
    if (focus) btn.focus();
    placeBlob(btn);
    room.style.setProperty('--tint', t.tint);
    room.style.setProperty('--tint-ink', t.ink);
    room.style.setProperty('--wash', t.bg);
    swatchMark.classList.add('is-burst');
    setTimeout(() => swatchMark.classList.remove('is-burst'), 420);
    $('[data-room-stage]', room).textContent = t.stage;
    $('[data-room-title]', room).textContent = t.title;
    $('[data-room-text]', room).textContent = t.text;
    $('[data-room-checks]', room).innerHTML = t.checks.map(c => `<li>${c}</li>`).join('');
    copy.classList.remove('is-swap'); void copy.offsetWidth; copy.classList.add('is-swap');
  };
  chips.forEach((c, i) => {
    c.tabIndex = i === 0 ? 0 : -1;
    c.addEventListener('click', () => selectTeam(c));
    c.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); selectTeam(chips[(i + d + chips.length) % chips.length], true); }
    });
  });
  const placeCurrent = () => placeBlob(chips.find(c => c.getAttribute('aria-selected') === 'true'));
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(placeCurrent);
  addEventListener('resize', placeCurrent);

  /* ---------- Approach: vertical scroll drives a horizontal track ---------- */
  const approach = $('[data-approach]');
  const track = $('[data-approach-track]');
  const bar = $('[data-approach-bar]');
  const horizontal = () => innerWidth > 760 && !(innerHeight <= 520 && innerWidth > innerHeight);
  let travel = 0;
  const sizeApproach = () => {
    if (!horizontal()) { approach.style.height = ''; travel = 0; return; }
    travel = Math.max(0, track.scrollWidth - innerWidth);
    approach.style.height = innerHeight + travel + 'px';
  };
  const updateApproach = () => {
    if (!travel) return;
    const r = approach.getBoundingClientRect();
    const p = clamp(-r.top / travel, 0, 1);
    track.style.transform = `translate3d(${-p * travel}px, 0, 0)`;
    bar.style.transform = `scaleX(${p})`;
  };
  // Phones: the track is a native swipe carousel; the bar follows its scroll.
  track.addEventListener('scroll', () => {
    if (horizontal()) return;
    const max = track.scrollWidth - track.clientWidth;
    bar.style.transform = `scaleX(${max > 0 ? clamp(track.scrollLeft / max, 0, 1) : 0})`;
  }, { passive: true });

  /* ---------- Standards: count up once ---------- */
  const counters = $$('[data-count]');
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    io.unobserve(en.target);
    const el = en.target, end = +el.dataset.count, t0 = performance.now(), dur = 1400;
    if (reduced) return;
    const tick = now => {
      const p = clamp((now - t0) / dur, 0, 1);
      el.textContent = Math.round(end * (1 - Math.pow(1 - p, 4)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), { threshold: .6 });
  counters.forEach(c => io.observe(c));

  /* ---------- Tiles: reveal as a group, catch the pointer ---------- */
  const revealIO = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    revealIO.unobserve(en.target);
    en.target.classList.add('is-in');
  }), { threshold: .12, rootMargin: '0px 0px -8% 0px' });
  $$('[data-reveal-group]').forEach(g => revealIO.observe(g));
  if (finePointer) $$('.tile').forEach(tile => tile.addEventListener('pointermove', e => {
    const r = tile.getBoundingClientRect();
    tile.style.setProperty('--mx', e.clientX - r.left + 'px');
    tile.style.setProperty('--my', e.clientY - r.top + 'px');
  }, { passive: true }));

  /* ---------- Magnetic buttons + click ripple ---------- */
  $$('.btn').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      const r = btn.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = 'ripple';
      dot.style.left = e.clientX - r.left + 'px'; dot.style.top = e.clientY - r.top + 'px';
      btn.append(dot);
      setTimeout(() => dot.remove(), 800);
    });
  });
  if (finePointer && !reduced) $$('[data-magnetic]').forEach(btn => {
    const label = btn.firstElementChild;
    btn.addEventListener('pointermove', e => {
      const r = btn.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      btn.style.transform = `translate(${x * .18}px, ${y * .3}px)`;
      label.style.transform = `translate(${x * .1}px, ${y * .14}px)`;
    });
    btn.addEventListener('pointerleave', () => { btn.style.transform = ''; label.style.transform = ''; });
  });

  /* ---------- Contact form ---------- */
  // Sent by the server (api/contact.php). If the server can't send, hand the message to the
  // visitor's email app and offer a copy-and-paste route for devices that have none.
  const CONTACT_EMAIL = 'connect@asiinnovexa.com';
  const form = $('[data-form]');
  const err = $('[data-form-error]', form);
  const done = $('[data-form-done]', form);
  const submitBtn = $('button[type="submit"]', form);
  let draft = '';
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = form.elements.name, email = form.elements.email;
    const bad = [];
    [name, email].forEach(f => f.closest('.field').classList.remove('is-bad'));
    if (!name.value.trim()) bad.push(name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) bad.push(email);
    if (bad.length) {
      bad.forEach(f => f.closest('.field').classList.add('is-bad'));
      err.textContent = bad.length === 2 ? 'Add your name and email so we can reply.'
        : bad[0] === name ? 'Add your name so we know who to reply to.' : 'Enter an email like name@company.com.';
      bad[0].focus();
      return;
    }
    err.textContent = '';
    const needs = $$('input[name="need"]:checked', form).map(i => i.value).join(', ');
    const payload = { name: name.value.trim(), email: email.value.trim(), org: form.elements.org.value.trim(),
      needs, message: form.elements.message.value.trim(), website: form.elements.website.value };
    submitBtn.disabled = true;
    let sent = false;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const res = await fetch('api/contact.php', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: ctrl.signal });
      clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      if (res.status === 400 || res.status === 429) {
        err.textContent = data.message || 'Please check the form and try again.';
        submitBtn.disabled = false;
        return;
      }
      sent = res.ok && data.success === true;
    } catch (_) { /* network or server unavailable: fall back below */ }
    submitBtn.disabled = false;
    $('[data-done-sent]', done).hidden = !sent;
    $('[data-done-manual]', done).hidden = sent;
    done.hidden = false;
    if (sent) { form.reset(); return; }
    draft = `Name: ${payload.name}\nEmail: ${payload.email}\nOrganization: ${payload.org}\nNeeds: ${needs || 'Not specified'}\n\n${payload.message}`;
    location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('New enquiry from ' + payload.name)}&body=${encodeURIComponent(draft)}`;
  });
  $('[data-copy]', form).addEventListener('click', async ev => {
    const text = `To: ${CONTACT_EMAIL}\nSubject: New enquiry\n\n${draft}`;
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const t = document.createElement('textarea');
      t.value = text; t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select(); document.execCommand('copy'); t.parentNode.removeChild(t);
    }
    ev.target.textContent = 'copied';
  });

  /* ---------- Hero parallax + one scroll loop for everything scroll-linked ---------- */
  const onScroll = () => {
    const y = scrollY;
    onScrollNav(y);
    updateWords();
    updateApproach();
    if (!reduced && y < innerHeight * 1.2) win.style.setProperty('--sy', (y * .08).toFixed(1) + 'px');
  };
  if (lenis) lenis.on('scroll', onScroll); else addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { sizeApproach(); onScroll(); });
  addEventListener('load', () => { sizeApproach(); onScroll(); lenis && lenis.resize(); });
  sizeApproach(); onScroll();

  $('[data-year]').textContent = new Date().getFullYear();
})();
