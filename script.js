// The head applies the saved theme before first paint.
(() => {
  const root = document.documentElement;
  const toggle = document.getElementById('themeToggle');

  function setTheme(light) {
    root.classList.toggle('light', light);
    toggle.setAttribute('aria-checked', String(light));
    toggle.title = light ? 'Switch to dark mode' : 'Switch to light mode';
  }

  setTheme(root.classList.contains('light'));

  // The old circle reveal: the next theme's colour grows out of the toggle.
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let overlay = null;
  let circle = null;
  let timers = [];

  function commit(light) {
    setTheme(light);
    try { localStorage.setItem('theme', light ? 'light' : 'dark'); } catch {}
  }

  toggle.addEventListener('click', () => {
    const light = !root.classList.contains('light');
    if (reduceMotion.matches) { commit(light); return; }

    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'theme-transition-overlay';
      overlay.setAttribute('aria-hidden', 'true');
      circle = document.createElement('div');
      overlay.appendChild(circle);
      document.body.appendChild(overlay);
    }
    timers.forEach(clearTimeout);

    const rect = toggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const size = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) * 2.1;

    circle.style.cssText = `
      position:absolute; left:${x}px; top:${y}px; width:${size}px; height:${size}px;
      background:${light ? '#faf9f5' : '#191a19'}; border-radius:50%;
      transform:translate(-50%,-50%) scale(0); opacity:.92;
      transition:transform 460ms cubic-bezier(0.22,1,0.36,1), opacity 240ms ease;`;
    overlay.style.opacity = '1';
    void circle.offsetWidth;
    requestAnimationFrame(() => { circle.style.transform = 'translate(-50%,-50%) scale(1)'; });

    timers = [
      setTimeout(() => commit(light), 120),
      setTimeout(() => { overlay.style.opacity = '0'; circle.style.opacity = '0'; }, 360),
      setTimeout(() => { circle.style.transform = 'translate(-50%,-50%) scale(0)'; }, 520),
    ];
  });
  window.addEventListener('storage', event => {
    if (event.key === 'theme') setTheme(event.newValue !== 'dark');
  });
  window.addEventListener('pageshow', () => {
    try { setTheme(localStorage.getItem('theme') !== 'dark'); } catch {}
  });
})();

(() => {
  const clock = document.getElementById('clock');
  if (!clock) return;
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
  });
  function update() {
    clock.textContent = time.format(new Date());
    setTimeout(update, 60000 - Date.now() % 60000);
  }
  update();
})();

document.querySelectorAll('[data-copy-email]').forEach(button => {
  const address = button.parentElement.querySelector('a').textContent.trim();
  const status = button.parentElement.querySelector('.copy-status');
  let timer;
  button.addEventListener('click', async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
    } catch {
      const field = document.createElement('textarea');
      field.value = address;
      field.readOnly = true;
      field.style.cssText = 'position:fixed;opacity:0';
      document.body.append(field);
      field.select();
      try { copied = document.execCommand('copy'); } catch {}
      field.remove();
      button.focus({ preventScroll: true });
    }
    status.textContent = copied ? 'Copied' : 'Select the email address to copy it.';
    clearTimeout(timer);
    timer = setTimeout(() => { status.textContent = ''; }, 2600);
  });
});

// Old gallery bookmarks still point to Work.
if (location.pathname.endsWith('/work.html') && /^#w-(ugc|hook|story|x|remake|car|sites)$/.test(location.hash)) {
  location.replace('blog/studio-ad-work.html' + location.hash);
}

// Keep the full image in the document even without JavaScript.
(() => {
  const images = document.querySelectorAll('.art-wall img, .post figure img, .work-section .post-shots img, .quote-photo img');
  if (!images.length || !window.HTMLDialogElement) return;

  const viewer = document.createElement('dialog');
  viewer.className = 'viewer';
  viewer.setAttribute('aria-label', 'Expanded image');
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close image');
  close.textContent = '×';
  const preview = new Image();
  viewer.append(close, preview);
  document.body.append(viewer);

  images.forEach(image => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'enlarge';
    button.setAttribute('aria-label', 'Enlarge ' + image.alt);
    button.setAttribute('aria-haspopup', 'dialog');
    image.replaceWith(button);
    button.append(image);
    button.addEventListener('click', () => {
      preview.alt = image.alt;
      preview.src = image.currentSrc || image.src;
      viewer.showModal();
    });
  });

  viewer.addEventListener('click', event => {
    if (event.target !== preview) viewer.close();
  });
})();

// Home hero: a random picture from my collections. Change (or a click on the picture) shows another,
// with no repeats until every picture has had a turn.
(() => {
  const box = document.querySelector('.collection');
  if (!box) return;
  const print = box.querySelector('.print');
  const img = print.querySelector('img');
  const count = Number(box.dataset.count) || 0;
  if (!count) return;
  const url = (n) => `assets/collection/${String(n).padStart(3, '0')}.jpg`;
  let bag = [];
  function draw() {
    if (!bag.length) {
      bag = Array.from({ length: count }, (_, i) => i + 1).filter((n) => n !== Number(img.dataset.n));
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    }
    return bag.pop();
  }
  const preload = (n) => { const p = new Image(); p.src = url(n); };
  let upcoming = draw();
  preload(upcoming);
  let turn = 0;
  box.classList.add('ready');
  // The Change button sits inside the picture, so one listener covers both.
  print.addEventListener('click', () => {
    const n = upcoming;
    const mine = ++turn;
    upcoming = draw();
    box.classList.add('swap');
    const next = new Image();
    next.src = url(n);
    const fade = new Promise((resolve) => setTimeout(resolve, 180));
    Promise.all([next.decode().catch(() => {}), fade]).then(() => {
      if (mine !== turn) return; // a newer click won
      img.dataset.n = n;
      img.alt = '';
      img.src = next.src;
      print.style.setProperty('--img', `url("${next.src}")`);
      box.classList.remove('swap');
      preload(upcoming);
    });
  });
})();

// Hero: the Instagram icon doesn't link anywhere. A click says why.
(() => {
  const ig = document.querySelector('.socials .s-instagram');
  const note = document.querySelector('.socials .ig-note');
  if (!ig || !note) return;
  let timer;
  ig.addEventListener('click', () => {
    note.textContent = "I don't use it!";
    note.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => note.classList.remove('show'), 2600);
  });
})();

// Selected work: the first click opens a project in place (big picture, text below).
// A click on an open project opens its case study in a new tab; Close (or Escape) makes it small again.
(() => {
  const rows = [...document.querySelectorAll('.selection .project-line')];
  if (!rows.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const items = rows.map((row, i) => {
    // The row is a link, so Close lives beside it in a wrapper, not inside it.
    const item = document.createElement('div');
    item.className = 'project-item';
    row.before(item);
    item.append(row);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'project-close';
    close.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg><span>Close</span>';
    close.setAttribute('aria-label', `Close ${row.querySelector('h3') ? row.querySelector('h3').lastChild.textContent.trim() : 'project'}`);
    item.append(close);
    row.setAttribute('aria-expanded', 'false');
    const hint = document.createElement('span');
    hint.className = 'open-hint';
    hint.textContent = 'Open the case study in a new tab ↗';
    row.append(hint);
    const preview = row.querySelector('.preview');
    if (preview) preview.style.viewTransitionName = `project-${i}`;
    return { item, row, close };
  });
  const animate = (change) => {
    if (document.startViewTransition && !reduce.matches) return document.startViewTransition(change).finished;
    change();
    return Promise.resolve();
  };
  const shut = ({ item, row }) => {
    item.classList.remove('open');
    row.classList.remove('open');
    row.setAttribute('aria-expanded', 'false');
    row.removeAttribute('target');
  };
  items.forEach((entry) => {
    const { item, row, close } = entry;
    row.addEventListener('click', (event) => {
      if (row.classList.contains('open')) return; // already open: the link opens in a new tab
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const settle = () => {
        const top = row.getBoundingClientRect().top;
        if (top < 70 || top > window.innerHeight * .6) row.scrollIntoView({ block: 'start', behavior: reduce.matches ? 'auto' : 'smooth' });
      };
      animate(() => {
        items.forEach(shut);
        item.classList.add('open');
        row.classList.add('open');
        row.setAttribute('aria-expanded', 'true');
        row.target = '_blank';
        row.rel = 'noopener';
      }).then(settle, settle);
    });
    close.addEventListener('click', () => {
      animate(() => shut(entry));
      row.focus({ preventScroll: true });
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const open = items.find((entry) => entry.row.classList.contains('open'));
    if (open) { animate(() => shut(open)); open.row.focus({ preventScroll: true }); }
  });
})();

// Who I am: roll through the roles, and bring the lines in as they scroll into view.
(() => {
  const roll = document.querySelector('.iam .roll');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (roll && !reduce.matches) {
    const track = roll.querySelector('.roll-track');
    const words = [...track.children];
    track.append(words[0].cloneNode(true)); // a copy of the first word makes the loop seamless
    let i = 0;
    const fit = () => { roll.style.width = `${track.children[i].getBoundingClientRect().width}px`; };
    fit();
    window.addEventListener('resize', fit);
    setInterval(() => {
      if (document.hidden) return;
      i += 1;
      track.style.transform = `translateY(${-1.15 * i}em)`;
      fit();
      if (i === words.length) {
        track.addEventListener('transitionend', () => {
          track.style.transition = 'none';
          i = 0;
          track.style.transform = 'translateY(0)';
          void track.offsetHeight;
          track.style.transition = '';
        }, { once: true });
      }
    }, 2400);
  }
  const lines = document.querySelector('.iam-lines');
  if (lines && !reduce.matches && 'IntersectionObserver' in window) {
    lines.classList.add('reveal');
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { lines.classList.add('in'); seen.disconnect(); }
    }, { threshold: .2 });
    seen.observe(lines);
  }
})();
