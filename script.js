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

// Who I am is a die. The six lines are its six sides: one shows at a time,
// and each roll tumbles through a few of them before landing on the next one in order.
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const lines = document.querySelector('.iam-lines');
  if (lines) {
    const faces = [...lines.children];
    const dice = document.createElement('div');
    dice.className = 'dice';
    lines.replaceWith(dice);

    // Pips on a 48 unit die. Sides 1 to 6 list the pips they show.
    const PIPS = { tl: [14, 14], tr: [34, 14], ml: [14, 24], mr: [34, 24], bl: [14, 34], br: [34, 34], c: [24, 24] };
    const SIDES = ['c', 'tr bl', 'tr c bl', 'tl tr bl br', 'tl tr c bl br', 'tl tr ml mr bl br'];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dice-roll';
    button.setAttribute('aria-label', 'Roll the die for the next line');
    button.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect class="die-body" x="3" y="3" width="42" height="42" rx="10"/>'
      + Object.entries(PIPS).map(([k, [x, y]]) => `<circle class="die-pip" data-pip="${k}" cx="${x}" cy="${y}" r="3.8"/>`).join('')
      + '</svg><span>Roll</span>';
    dice.append(lines, button);
    const pips = [...button.querySelectorAll('.die-pip')];
    const side = (n) => {
      const on = SIDES[n - 1].split(' ');
      pips.forEach((p) => { p.style.opacity = on.includes(p.dataset.pip) ? 1 : 0; });
    };

    const meta = document.createElement('div');
    meta.className = 'dice-meta';
    const seen = document.createElement('span');
    seen.className = 'dice-seen';
    seen.setAttribute('aria-hidden', 'true');
    const dots = faces.map(() => seen.appendChild(document.createElement('i')));
    const WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const count = WORDS[faces.length];
    const hint = document.createElement('span');
    hint.className = 'dice-hint';
    hint.textContent = count ? `${count} sides, ${count.toLowerCase()} lines. Roll it.` : 'Roll it.';
    const say = document.createElement('p');
    say.className = 'sr-only';
    say.setAttribute('aria-live', 'polite');
    meta.append(seen, hint, say);
    dice.after(meta);

    // The first line is the animated roles roll, hidden from screen readers; read the summary instead.
    const summary = document.querySelector('.iam .sr-only');
    const words = (i) => (faces[i].getAttribute('aria-hidden') === 'true' && summary ? summary.textContent : faces[i].textContent).trim();
    const FLICK = [{ transform: 'translateY(-.45em)', opacity: 0, filter: 'blur(4px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }];
    const LAND = [{ transform: 'translateY(-.55em)', opacity: 0 }, { transform: 'translateY(.06em)', opacity: 1, offset: .65 }, { transform: 'none', opacity: 1 }];
    const show = (i, frames, duration) => {
      faces.forEach((f, k) => f.classList.toggle('is-up', k === i));
      if (frames && !reduce.matches && faces[i].animate) faces[i].animate(frames, { duration, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    };

    let at = 0;
    let busy = false;
    let done = false;
    const land = (i, quiet) => {
      at = i;
      show(i, quiet ? null : LAND, 420);
      side((i % 6) + 1);
      dots[i].classList.add('on');
      if (!quiet) say.textContent = words(i);
      busy = false;
      if (!done && dots.every((d) => d.classList.contains('on'))) {
        done = true;
        hint.textContent = "That’s all of me.";
        hint.classList.remove('gone');
      }
    };
    land(0, true);

    const svg = button.querySelector('svg');
    svg.addEventListener('animationend', () => { button.classList.remove('is-rolling'); dice.classList.remove('nudge'); });
    const roll = () => {
      if (busy) return;
      const next = (at + 1) % faces.length;
      hint.classList.add('gone');
      dice.classList.remove('nudge');
      if (reduce.matches || faces.length < 3) { land(next); return; }
      busy = true;
      button.classList.remove('is-rolling');
      void button.offsetWidth; // restart the tumble if it is still going
      button.classList.add('is-rolling');
      const gaps = [60, 70, 85, 105, 135, 175];
      let k = 0;
      let last = at;
      let lastSide = (at % 6) + 1;
      const flick = () => {
        if (k === gaps.length) { land(next); return; }
        let pick;
        do { pick = Math.floor(Math.random() * faces.length); } while (pick === last || pick === next);
        let n;
        do { n = 1 + Math.floor(Math.random() * 6); } while (n === lastSide);
        last = pick;
        lastSide = n;
        show(pick, FLICK, gaps[k]);
        side(n);
        setTimeout(flick, gaps[k++]);
      };
      flick();
    };
    button.addEventListener('click', roll);
    lines.addEventListener('click', roll);

    // A small wobble the first time it comes into view, so it reads as something to press.
    if (!reduce.matches && 'IntersectionObserver' in window) {
      const once = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { dice.classList.add('nudge'); once.disconnect(); }
      }, { threshold: .7 });
      once.observe(dice);
    }
  }

  // The first line rolls through the roles on its own.
  const roll = document.querySelector('.iam .roll');
  if (roll && !reduce.matches) {
    const track = roll.querySelector('.roll-track');
    const words = [...track.children];
    track.append(words[0].cloneNode(true)); // a copy of the first word makes the loop seamless
    let i = 0;
    const fit = () => { roll.style.width = `${track.children[i].getBoundingClientRect().width}px`; };
    fit();
    window.addEventListener('resize', fit);
    // Jump back to the real first word once the copy is showing.
    const wrap = () => {
      if (i !== words.length) return;
      track.style.transition = 'none';
      i = 0;
      track.style.transform = 'translateY(0)';
      void track.offsetHeight;
      track.style.transition = '';
    };
    setInterval(() => {
      if (document.hidden) return;
      wrap(); // in case the transition never ended, as in a background tab
      i += 1;
      track.style.transform = `translateY(${-1.15 * i}em)`;
      fit();
      if (i === words.length) track.addEventListener('transitionend', wrap, { once: true });
    }, 2400);
  }
})();

// Footer, on every page in the frame except the life log and the old unlinked pages.
// The big name is drawn as pixels on a canvas. Pixels near the pointer scatter, take
// the accent colour, and spring back when it leaves.
(() => {
  const frame = document.querySelector('.frame');
  if (!frame || frame.querySelector('.site-foot')) return;
  if (/\/(life|resume|previewresume|certificate|theme-test)(\.html)?\/?$/.test(location.pathname)) return;

  const foot = document.createElement('footer');
  foot.className = 'site-foot';
  foot.innerHTML = `
    <div class="foot-top">
      <p class="foot-line">Builder, growth marketer and trader in Delhi.</p>
      <nav class="foot-links" aria-label="Elsewhere">
        <a href="mailto:asutooosh@gmail.com">asutooosh@gmail.com</a>
        <a href="https://github.com/asutoosh">GitHub</a>
        <a href="https://x.com/asutoosh">X</a>
        <a href="https://www.linkedin.com/in/asutosh-pattanayak/">LinkedIn</a>
        <span>© ${new Date().getFullYear()} Asutosh Pattanayak</span>
      </nav>
    </div>
    <span class="foot-mark" role="img" aria-label="asutoosh"><span class="foot-type" aria-hidden="true">asutoosh<b>.</b></span><canvas class="foot-dust" aria-hidden="true"></canvas></span>`;
  frame.append(foot);

  const mark = foot.querySelector('.foot-mark');
  const type = foot.querySelector('.foot-type');
  const canvas = foot.querySelector('.foot-dust');
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { canvas.remove(); return; }

  const WORD = 'asutoosh';
  const DOT = '.';
  const hex = (name) => {
    const v = getComputedStyle(foot).getPropertyValue(name).trim().replace('#', '');
    return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
  };
  let base = [230, 228, 220];
  let spark = [255, 146, 107];
  let dust = null;
  let raf = 0;
  let pointer = null;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let size = 100;

  const build = () => {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    base = hex('--foot-mark');
    spark = hex('--foot-spark');
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = box.width;
    h = box.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    // Draw the name on a hidden canvas where the type sits, the full stop in red to tell it apart.
    const style = getComputedStyle(type);
    size = parseFloat(style.fontSize) || 100;
    const spacing = parseFloat(style.letterSpacing) || 0;
    const off = document.createElement('canvas');
    off.width = Math.round(w);
    off.height = Math.round(h);
    const o = off.getContext('2d', { willReadFrequently: true });
    o.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const native = 'letterSpacing' in o;
    if (native) o.letterSpacing = `${spacing}px`;
    o.textBaseline = 'alphabetic';
    const t = type.getBoundingClientRect();
    const m = o.measureText(WORD + DOT);
    const asc = m.fontBoundingBoxAscent;
    const desc = m.fontBoundingBoxDescent;
    const y = asc && desc
      ? t.top - box.top + (t.height - (asc + desc)) / 2 + asc
      : t.top - box.top + (t.height + (m.actualBoundingBoxAscent || size * .72)) / 2;
    let x = t.left - box.left;
    const draw = (text, colour) => {
      o.fillStyle = colour;
      if (native) { o.fillText(text, x, y); x += o.measureText(text).width; return; }
      for (const ch of text) { o.fillText(ch, x, y); x += o.measureText(ch).width + spacing; }
    };
    draw(WORD, '#fff');
    draw(DOT, '#f00');

    // One square per few pixels of ink.
    const step = Math.max(1.8, Math.min(4, size / 68));
    const data = o.getImageData(0, 0, off.width, off.height).data;
    const hx = [];
    const hy = [];
    const sp = [];
    for (let py = 0; py < off.height; py += step) {
      for (let px = 0; px < off.width; px += step) {
        const i = (Math.round(py) * off.width + Math.min(off.width - 1, Math.round(px))) * 4;
        if (data[i + 3] < 120) continue;
        hx.push(px);
        hy.push(py);
        sp.push(data[i + 1] < 100 ? 1 : 0);
      }
    }
    const n = hx.length;
    dust = {
      n, dot: step * .94,
      hx: Float32Array.from(hx), hy: Float32Array.from(hy),
      x: Float32Array.from(hx), y: Float32Array.from(hy),
      vx: new Float32Array(n), vy: new Float32Array(n),
      spark: Uint8Array.from(sp),
    };
    mark.classList.add('is-dust');
    paint();
  };

  const paint = () => {
    if (!dust) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { n, x, y, hx, hy, dot } = dust;
    for (let i = 0; i < n; i++) {
      const far = Math.min(1, Math.hypot(x[i] - hx[i], y[i] - hy[i]) / (size * .35));
      const mix = dust.spark[i] ? 1 : far;
      ctx.fillStyle = `rgb(${base[0] + (spark[0] - base[0]) * mix | 0},${base[1] + (spark[1] - base[1]) * mix | 0},${base[2] + (spark[2] - base[2]) * mix | 0})`;
      const s = dot * (1 - far * .35);
      ctx.fillRect(x[i] - s / 2, y[i] - s / 2, s, s);
    }
  };

  const tick = () => {
    raf = 0;
    if (!dust) return;
    const { n, x, y, vx, vy, hx, hy } = dust;
    const reach = size * .6;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      if (pointer) {
        const dx = x[i] - pointer.x;
        const dy = y[i] - pointer.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < reach) {
          const push = (1 - d / reach) * 2.6;
          vx[i] += dx / d * push + (Math.random() - .5) * .9;
          vy[i] += dy / d * push + (Math.random() - .5) * .9;
        }
      }
      vx[i] += (hx[i] - x[i]) * .012;
      vy[i] += (hy[i] - y[i]) * .012;
      vx[i] *= .9;
      vy[i] *= .9;
      x[i] += vx[i];
      y[i] += vy[i];
      energy += Math.abs(vx[i]) + Math.abs(vy[i]) + Math.abs(hx[i] - x[i]) + Math.abs(hy[i] - y[i]);
    }
    paint();
    if (pointer || energy > n * .02) raf = requestAnimationFrame(tick);
    else { x.set(hx); y.set(hy); vx.fill(0); vy.fill(0); paint(); }
  };
  const wake = () => { if (dust && !raf) raf = requestAnimationFrame(tick); };

  const move = (e) => {
    const box = canvas.getBoundingClientRect();
    const p = { x: e.clientX - box.left, y: e.clientY - box.top };
    const inside = p.x > -size * .4 && p.x < w + size * .4 && p.y > 0 && p.y < h;
    const was = pointer;
    pointer = inside ? p : null;
    if (inside || was) wake();
  };
  const leave = () => { pointer = null; wake(); };
  foot.addEventListener('pointermove', move);
  foot.addEventListener('pointerdown', move);
  foot.addEventListener('pointerleave', leave);
  foot.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') leave(); });
  foot.addEventListener('pointercancel', leave);

  // Build once the footer is close and the bold weight has loaded; rebuild when it resizes.
  let built = false;
  const start = () => {
    if (built) return;
    built = true;
    const weight = getComputedStyle(type).fontWeight;
    const family = getComputedStyle(type).fontFamily;
    const ready = document.fonts && document.fonts.load ? document.fonts.load(`${weight} 100px ${family}`, WORD + DOT).catch(() => {}) : Promise.resolve();
    ready.then(build);
    if ('ResizeObserver' in window) new ResizeObserver(() => { if (dust) build(); }).observe(mark);
  };
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { near.disconnect(); start(); }
    }, { rootMargin: '600px 0px' });
    near.observe(foot);
  } else start();
})();
