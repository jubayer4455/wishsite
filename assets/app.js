(function () {
  'use strict';

  const {
    escapeHtml,
    decodePayload,
    expandCompactPayload,
    buildShareUrl,
    buildReplySyncUrl,
    normalizeWhatsApp,
    getLocalDateString,
    getAllReports,
    getReport,
    saveNewReport,
    updateReport,
    deleteReport,
    clearReports,
    getSupabaseState,
    cloudSaveWish,
    cloudGetWish,
    cloudUpdateWish,
    cloudListMyWishes,
    cloudDeleteWish,
    cloudListMyAsciiPortraits
  } = window.ZuuStorage;

  const $ = id => document.getElementById(id);
  const toBnDigits = s => String(s).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);

  function haptic(ms = 22) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    haptic(35);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function shakeEl(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    if (typeof el.focus === 'function') el.focus();
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const arr = new Uint8Array(6);
      crypto.getRandomValues(arr);
      return Array.from(arr, b => (b % 36).toString(36)).join('');
    }
    return Math.random().toString(36).slice(2, 10);
  }

  // ---------- Theme System ----------
  const themes = [
    ['🌸 পিংক রোমান্স', 'pink'],
    ['🌙 স্টারি নাইট', 'midnight'],
    ['💜 ল্যাভেন্ডার ড্রিম', 'lavender'],
    ['🌹 রেড ভেলভেট', 'red']
  ];
  const canvasPalettes = {
    pink: { grad: ['#fff1f2', '#fecdd3', '#fbcfe8'], accent: '#be123c', ink: '#4c0519', mute: '#881337', soft: '#fff1f2', chip: '#ffe4e6', border: '#e11d48', card: '#ffffff' },
    midnight: { grad: ['#0f172a', '#1e1b4b', '#3b0764'], accent: '#fb7185', ink: '#fff1f2', mute: '#fecdd3', soft: '#252056', chip: '#352e75', border: '#fb7185', card: '#1e1b4b' },
    lavender: { grad: ['#f5f3ff', '#ddd6fe', '#f3e8ff'], accent: '#6d28d9', ink: '#2e1065', mute: '#5b21b6', soft: '#f5f3ff', chip: '#ede9fe', border: '#7c3aed', card: '#ffffff' },
    red: { grad: ['#ffe4e6', '#fda4af', '#fecdd3'], accent: '#9f1239', ink: '#4c0519', mute: '#881337', soft: '#fff1f2', chip: '#ffe4e6', border: '#be123c', card: '#ffffff' }
  };

  const THEME_STORAGE_KEY = 'zuuwish_theme_v1';
  let currentTheme = 'pink';
  function applyTheme(t) {
    currentTheme = canvasPalettes[t] ? t : 'pink';
    document.body.setAttribute('data-theme', currentTheme);
    try { localStorage.setItem(THEME_STORAGE_KEY, currentTheme); } catch (e) {}
    document.querySelectorAll('#cTheme .theme-pill').forEach(btn => {
      btn.classList.toggle('on', btn.getAttribute('data-theme-val') === currentTheme);
    });
    const bdayAsciiCreateLink = $('bdayCreateAsciiLink');
    if (bdayAsciiCreateLink) bdayAsciiCreateLink.href = 'ascii-studio/?theme=' + encodeURIComponent(currentTheme);
  }

  themes.forEach((th, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'theme-pill' + (idx === 0 ? ' on' : '');
    b.setAttribute('data-theme-val', th[1]);
    b.textContent = th[0];
    b.onclick = () => {
      haptic(18);
      applyTheme(th[1]);
    };
    $('cTheme').appendChild(b);
  });

  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme) applyTheme(savedTheme);
  } catch (e) {}

  // ---------- Mode Switcher ----------
  let activeGenMode = 'proposal';
  const modeMeta = {
    proposal: { emoji: '💌', title: 'প্রপোজাল লিংক বানাও', sub: 'নাম দাও, লিংক রেডি। পাঠিয়ে দাও তোমার স্পেশাল মানুষকে।', pane: 'paneProposal' },
    quiz: { emoji: '🏆', title: 'আমাকে কতটুকু চেনো?', sub: 'নিজের সম্পর্কে ১০টি প্রশ্নের উত্তর সিলেক্ট করে বন্ধুদের চ্যালেঞ্জ করো!', pane: 'paneQuiz' },
    ngl: { emoji: '🕵️', title: 'গোপন মেসেজ ইনবক্স', sub: 'নিজের লিংক তৈরি করে শেয়ার করো, সবাই নাম গোপন রেখে মেসেজ লিখবে!', pane: 'paneNgl' },
    wish: { emoji: '🎂', title: 'জন্মদিন ও রাগ ভাঙানো কার্ড', sub: 'মোমবাতি নেভানো জন্মদিনের কেক অথবা রাগ ভাঙানোর মিষ্টি লিংক বানাও!', pane: 'paneWish' },
    ascii: { emoji: '🎨', title: 'ASCII স্টুডিও', sub: 'কোনো লগইন ছাড়াই লিভিং কালার্ড ASCII পোর্ট্রেট বানাও ও প্রাইভেট লিংক শেয়ার করো!', pane: 'paneAscii' }
  };

  document.querySelectorAll('.mode-tab').forEach(btn => {
    btn.onclick = () => {
      haptic(18);
      const m = btn.getAttribute('data-mode');
      activeGenMode = m;
      document.querySelectorAll('.mode-tab').forEach(x => {
        const active = x === btn;
        x.classList.toggle('active', active);
        x.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      ['paneProposal', 'paneQuiz', 'paneNgl', 'paneWish', 'paneAscii'].forEach(p => {
        $(p).hidden = (p !== modeMeta[m].pane);
      });
      $('genEmoji').textContent = modeMeta[m].emoji;
      $('genTitle').textContent = modeMeta[m].title;
      $('genSub').textContent = modeMeta[m].sub;
    };
  });

  function extractAsciiToken(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (/^[a-zA-Z0-9_-]{3,64}$/.test(val)) return val;
    try {
      const u = new URL(val, location.origin);
      const qp = u.searchParams.get('p');
      if (qp && /^[a-zA-Z0-9_-]{3,64}$/.test(qp.trim())) return qp.trim();
      const hm = u.hash.match(/^#\/p\/([a-zA-Z0-9_-]{3,64})/);
      if (hm) return hm[1];
    } catch (e) {}
    return '';
  }

  $('openAsciiStudioBtn').onclick = () => {
    haptic(20);
    location.href = 'ascii-studio/?theme=' + encodeURIComponent(currentTheme);
  };
  $('openAsciiTokenBtn').onclick = () => {
    const tok = extractAsciiToken($('asciiOpenTokenInput').value);
    if (!tok) { shakeEl($('asciiOpenTokenInput')); showToast('সঠিক শেয়ার কোড বা লিংক দাও'); return; }
    haptic(20);
    location.href = 'ascii-studio/?p=' + encodeURIComponent(tok) + '&theme=' + encodeURIComponent(currentTheme);
  };

  $('advToggle').onclick = () => {
    haptic(15);
    const box = $('advBox');
    const open = box.hidden;
    box.hidden = !open;
    $('advToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('advArrow').textContent = open ? '▲' : '▼';
  };

  // ---------- Quiz Bank & Editor ----------
  const defaultQuizBank = [
    { q: 'আমার সবচেয়ে প্রিয় খাবার কোনটি?', opts: ['🍛 বিরিয়ানি / কাচ্চি', '🍕 ফাস্টফুড (পিৎজা/বার্গার)', '🥟 ফুচকা ও চটপটি', '🍦 আইসক্রিম / মিষ্টি'] },
    { q: 'অবসর সময়ে আমি কী করতে সবচেয়ে ভালোবাসি?', opts: ['😴 লম্বা ঘুম দিতে', '🎬 মুভি বা সিরিজ দেখতে', '🎧 গান শুনতে', '📱 ফোনে আড্ডা দিতে'] },
    { q: 'আমি রেগে গেলে সাধারণত কী করি?', opts: ['🤫 একদম চুপ হয়ে যাই', '😤 কথা বলা বন্ধ করে দিই', '🍕 খাওয়া-দাওয়া করি', '😴 ঘুমিয়ে পড়ি'] },
    { q: 'আমার স্বপ্নের ঘুরতে যাওয়ার জায়গা কোনটি?', opts: ['🌊 কক্সবাজার সমুদ্র', '⛰️ পাহাড় ও মেঘ (সাজেক/সিলেট)', '🌧️ বৃষ্টির দিনে নির্জন রাস্তা', '☕ প্রিয় মানুষের সাথে ক্যাফে'] },
    { q: 'আমার কাছে সবচেয়ে বেশি গুরুত্বপূর্ণ কোনটি?', opts: ['💖 সত্যিকারের ভালোবাসা', '🤝 বিশ্বস্ত বন্ধুত্ব', '🏡 পরিবার', '✨ মানসিক শান্তি'] },
    { q: 'চা নাকি কফি—কোনটা আমার বেশি প্রিয়?', opts: ['☕ দুধ চা / রং চা', '🧋 কোল্ড কফি / হট কফি', '🥤 কোল্ড ড্রিংকস / জুস', '💧 কোনোটিই না, শুধু পানি'] },
    { q: 'আমি কোন ধরনের মানুষ?', opts: ['🦉 রাত জাগা পেঁচা (Night Owl)', '🌅 সকালের পাখি (Early Bird)', '😴 সবসময় ঘুমকাতুরে', '⚡ মুডের ওপর নির্ভর করে'] },
    { q: 'আমার প্রিয় ঋতু বা আবহাওয়া কোনটি?', opts: ['🌧️ রিমঝিম বৃষ্টির দিন', '❄️ শীতের কুয়াশা ভেজা সকাল', '🌸 বসন্তের মিষ্টি বাতাস', '🌙 জ্যোৎস্না ভরা রাত'] },
    { q: 'আমার সবচেয়ে বড় দুর্বলতা কোনটি?', opts: ['🥺 সহজেই মানুষকে বিশ্বাস করা', '😡 হুট করে রেগে যাওয়া', '💸 শপিং বা খাবারে টাকা ওড়ানো', '🙈 মনের কথা মুখ ফুটে না বলা'] },
    { q: 'বন্ধুদের আড্ডায় আমি সাধারণত কী করি?', opts: ['😂 জোকস বলে সবাইকে হাসাই', '🤫 চুপচাপ সবার কথা শুনি', '📸 সবার ছবি ও ভিডিও তুলি', '🍔 খাওয়ার প্ল্যান করি'] }
  ];
  let customQuizBank = defaultQuizBank.map(x => ({ q: x.q, opts: [...x.opts] }));
  let quizAnswers = new Array(defaultQuizBank.length).fill(0);
  let qzSetupIdx = 0;

  function syncQuizEditorInputs() {
    const item = customQuizBank[qzSetupIdx];
    $('qzEditQInput').value = item.q;
    [0, 1, 2, 3].forEach(i => { $('qzEditOpt' + i).value = item.opts[i] || ''; });
  }

  function renderQuizSetupStep(skipInputSync = false) {
    const totalQ = customQuizBank.length;
    const item = customQuizBank[qzSetupIdx];
    $('qzStepLbl').textContent = 'প্রশ্ন ' + toBnDigits(qzSetupIdx + 1) + ' / ' + toBnDigits(totalQ);
    $('qzSetupQ').textContent = item.q.trim() || defaultQuizBank[qzSetupIdx].q;
    if (!skipInputSync) syncQuizEditorInputs();

    const box = $('qzSetupOpts');
    box.innerHTML = '';
    item.opts.forEach((opt, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (quizAnswers[qzSetupIdx] === i ? ' on' : '');
      b.textContent = opt.trim() || defaultQuizBank[qzSetupIdx].opts[i] || ('অপশন ' + toBnDigits(i + 1));
      b.onclick = () => {
        haptic(15);
        quizAnswers[qzSetupIdx] = i;
        renderQuizSetupStep(true);
        if (qzSetupIdx < totalQ - 1 && $('qzEditBox').hidden) {
          setTimeout(async () => { qzSetupIdx++; renderQuizSetupStep(); }, 220);
        }
      };
      box.appendChild(b);
    });
    $('qzPrevBtn').disabled = (qzSetupIdx === 0);
    $('qzNextBtn').disabled = (qzSetupIdx === totalQ - 1);
  }

  $('qzEditToggle').onclick = () => {
    haptic(15);
    const open = $('qzEditBox').hidden;
    $('qzEditBox').hidden = !open;
    $('qzEditToggle').textContent = open ? '✓ এডিট সম্পন্ন' : '✍️ প্রশ্ন/অপশন বদলাও';
    if (open) syncQuizEditorInputs();
  };

  $('qzEditQInput').oninput = () => {
    customQuizBank[qzSetupIdx].q = $('qzEditQInput').value;
    renderQuizSetupStep(true);
  };
  [0, 1, 2, 3].forEach(i => {
    $('qzEditOpt' + i).oninput = () => {
      customQuizBank[qzSetupIdx].opts[i] = $('qzEditOpt' + i).value;
      renderQuizSetupStep(true);
    };
  });

  $('qzResetDefaultBtn').onclick = () => {
    haptic(15);
    customQuizBank[qzSetupIdx] = {
      q: defaultQuizBank[qzSetupIdx].q,
      opts: [...defaultQuizBank[qzSetupIdx].opts]
    };
    renderQuizSetupStep();
    showToast('ডিফল্ট প্রশ্ন ফিরিয়ে আনা হয়েছে ↺');
  };

  $('qzPrevBtn').onclick = () => { if (qzSetupIdx > 0) { haptic(15); qzSetupIdx--; renderQuizSetupStep(); } };
  $('qzNextBtn').onclick = () => { if (qzSetupIdx < customQuizBank.length - 1) { haptic(15); qzSetupIdx++; renderQuizSetupStep(); } };
  renderQuizSetupStep();

  // ---------- Wish Sub-Type Toggle & Birthday ASCII Connection ----------
  let selectedWishType = 'birthday';
  let bdayAsciiLoaded = false;

  async function loadBdayAsciiPortraits(force = false) {
    const sel = $('bdayAsciiSelect');
    if (!sel || (bdayAsciiLoaded && !force)) return;
    sel.innerHTML = '';
    const loadingOpt = document.createElement('option');
    loadingOpt.value = '';
    loadingOpt.textContent = 'পোর্ট্রেট লোড হচ্ছে…';
    sel.appendChild(loadingOpt);

    const list = await cloudListMyAsciiPortraits();
    bdayAsciiLoaded = true;
    sel.innerHTML = '';
    const curTok = extractAsciiToken($('bdayAsciiToken').value);

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = list.length
      ? '— সেভ করা ASCII পোর্ট্রেট বেছে নাও —'
      : 'কোনো সেভ করা ASCII পোর্ট্রেট নেই (কোড পেস্ট করো বা নতুন বানাও)';
    sel.appendChild(defaultOpt);

    list.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = '🎨 ' + (p.title || 'Untitled Portrait') + ' (' + p.id + ')';
      if (curTok && curTok === p.id) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  $('bdayAsciiToggle').onchange = () => {
    haptic(15);
    const on = $('bdayAsciiToggle').checked;
    $('bdayAsciiBox').hidden = !on;
    if (on) loadBdayAsciiPortraits(false);
  };
  $('bdayAsciiRefreshBtn').onclick = () => {
    haptic(15);
    loadBdayAsciiPortraits(true);
    showToast('ASCII পোর্ট্রেট তালিকা রিফ্রেশ হয়েছে');
  };
  $('bdayAsciiSelect').onchange = () => {
    const val = $('bdayAsciiSelect').value;
    if (val) $('bdayAsciiToken').value = val;
  };
  $('bdayAsciiToken').oninput = () => {
    const tok = extractAsciiToken($('bdayAsciiToken').value);
    const sel = $('bdayAsciiSelect');
    if (sel) {
      const match = Array.from(sel.options).some(o => o.value === tok);
      sel.value = match ? tok : '';
    }
  };

  document.querySelectorAll('#wishTypeChips .chip').forEach(b => {
    b.onclick = () => {
      haptic(15);
      document.querySelectorAll('#wishTypeChips .chip').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      selectedWishType = b.getAttribute('data-wtype');
      const isBday = selectedWishType === 'birthday';
      $('bdayAsciiWrap').hidden = !isBday;
      if (isBday) {
        $('wMsgLbl').textContent = 'জন্মদিনের শুভেচ্ছা বার্তা 🎂';
        $('wNote').placeholder = 'যেমন: শুভ জন্মদিন! তোমার প্রতিটি দিন আনন্দে ভরে উঠুক…';
      } else {
        $('wMsgLbl').textContent = 'রাগ ভাঙানোর সরি মেসেজ 🥺';
        $('wNote').placeholder = 'যেমন: আমার ভুল হয়ে গেছে, প্লিজ রাগ করে থেকো না…';
      }
    };
  });

  // ---------- Match Score ----------
  function calcMatchScore(a, b) {
    const str = (a || 'love') + '❤️' + (b || 'soul');
    let sum = 0;
    for (let i = 0; i < str.length; i++) sum += str.charCodeAt(i) * (i + 1);
    return 95 + (sum % 6);
  }

  // ---------- Music Box (Web Audio API) ----------
  let audioCtx = null, musicTimer = null, musicPlaying = false;
  const melodyNotes = [
    [523.25, 261.63], [659.25, 329.63], [783.99, 392.00], [659.25, 329.63],
    [880.00, 220.00], [783.99, 329.63], [659.25, 440.00], [523.25, 329.63],
    [587.33, 293.66], [698.46, 349.23], [880.00, 440.00], [698.46, 349.23],
    [783.99, 196.00], [659.25, 293.66], [587.33, 392.00], [523.25, 261.63]
  ];
  let noteIdx = 0;

  function playTone(freq, dur, vol = 0.07, type = 'sine') {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function playCelebrationChime() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      [523.25, 659.25, 783.99, 1046.50].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.6, 0.09, 'triangle'), i * 110);
      });
    } catch (e) {}
  }

  function startMusic() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      if (musicPlaying) return;
      musicPlaying = true;
      $('musicBtn').textContent = '🎵 মিউজিক চলছে';
      $('musicBtn').setAttribute('aria-pressed', 'true');
      const step = () => {
        if (!musicPlaying) return;
        const [lead, bass] = melodyNotes[noteIdx % melodyNotes.length];
        playTone(lead, 0.85, 0.065, 'sine');
        playTone(lead * 2, 0.45, 0.018, 'triangle');
        if (noteIdx % 2 === 0) playTone(bass, 1.5, 0.04, 'sine');
        noteIdx++;
      };
      step();
      musicTimer = setInterval(step, 480);
    } catch (e) {}
  }

  function stopMusic() {
    musicPlaying = false;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    $('musicBtn').textContent = '🔇 মিউজিক';
    $('musicBtn').setAttribute('aria-pressed', 'false');
  }

  $('musicBtn').onclick = () => {
    haptic(18);
    if (musicPlaying) stopMusic(); else startMusic();
  };

  // ---------- Card Switching & Visual Effects ----------
  const show = id => {
    document.querySelectorAll('.card').forEach(c => { c.hidden = c.id !== id; });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  (function () {
    const h = $('hearts'), em = ['❤️', '💗', '💕', '💖', '🌸'];
    for (let i = 0; i < 18; i++) {
      const s = document.createElement('span');
      s.textContent = em[i % em.length];
      s.style.left = Math.random() * 100 + '%';
      s.style.fontSize = (16 + Math.random() * 22) + 'px';
      s.style.animationDuration = (9 + Math.random() * 10) + 's';
      s.style.animationDelay = (-Math.random() * 14) + 's';
      h.appendChild(s);
    }
  })();

  function burst() {
    const em = ['💖', '❤️', '💕', '🌹', '✨', '🎉'];
    for (let i = 0; i < 24; i++) {
      const s = document.createElement('span');
      s.className = 'pop';
      s.textContent = em[i % em.length];
      s.style.left = '50vw';
      s.style.top = '55vh';
      s.style.fontSize = (18 + Math.random() * 20) + 'px';
      s.style.setProperty('--x', (Math.random() * 600 - 300) + 'px');
      s.style.setProperty('--y', (Math.random() * -700 - 50) + 'px');
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 2300);
    }
  }

  let pzOpen = false;
  let mathAdvanceTimer = null;
  function closeModal() {
    pzOpen = false;
    if (mathAdvanceTimer) { clearTimeout(mathAdvanceTimer); mathAdvanceTimer = null; }
    $('modal').hidden = true;
  }
  function openModal(html) {
    $('mbox').innerHTML = html;
    $('modal').hidden = false;
  }
  function goBack() {
    closeModal();
    $('taunt').textContent = 'ঠিক আছে, আরেকবার ভেবে দেখো 🥰';
  }

  // ---------- Safe Canvas Text Wrapping (handles long unbroken strings + height cap) ----------
  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxY) {
    const paragraphs = String(text || '').split('\n');
    let curY = y;
    for (let p = 0; p < paragraphs.length; p++) {
      const words = paragraphs[p].split(' ');
      let line = '';
      for (let n = 0; n < words.length; n++) {
        let word = words[n];
        if (ctx.measureText(word).width > maxWidth) {
          if (line.trim()) {
            if (!maxY || curY <= maxY) ctx.fillText(line.trim(), x, curY);
            curY += lineHeight;
            line = '';
          }
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              if (!maxY || curY <= maxY) ctx.fillText(chunk, x, curY);
              curY += lineHeight;
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          line = chunk + ' ';
          continue;
        }
        const testLine = line + word + ' ';
        if (ctx.measureText(testLine).width > maxWidth && line.trim()) {
          if (!maxY || curY <= maxY) ctx.fillText(line.trim(), x, curY);
          line = word + ' ';
          curY += lineHeight;
        } else {
          line = testLine;
        }
      }
      if (line.trim()) {
        if (!maxY || curY <= maxY) ctx.fillText(line.trim(), x, curY);
        curY += lineHeight;
      }
    }
    return curY;
  }

  async function ensureFontsReady() {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
  }

  // ---------- NGL Story Card Generator ----------
  async function downloadNglStoryCard(ownerName, tag, msg) {
    haptic(20);
    await ensureFontsReady();
    const pal = canvasPalettes[currentTheme] || canvasPalettes.pink;
    const c = $('storyCanvas');
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;

    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, pal.grad[0]);
    g.addColorStop(0.5, pal.grad[1]);
    g.addColorStop(1, pal.grad[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = pal.card;
    ctx.beginPath();
    ctx.roundRect(56, 150, W - 112, 720, 36);
    ctx.fill();

    ctx.fillStyle = pal.chip;
    ctx.beginPath();
    ctx.roundRect(56, 150, W - 112, 150, [36, 36, 0, 0]);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.accent;
    ctx.font = '700 28px "Hind Siliguri", sans-serif';
    ctx.fillText('🕵️ মনের গোপন কথা (' + (tag || 'গোপন বার্তা') + ')', W / 2, 218);
    ctx.fillStyle = pal.mute;
    ctx.font = '600 21px "Hind Siliguri", sans-serif';
    ctx.fillText('প্রাপক: ' + (ownerName || 'আমি'), W / 2, 262);

    ctx.fillStyle = pal.ink;
    ctx.font = '700 30px "Hind Siliguri", sans-serif';
    wrapText(ctx, '“' + msg + '”', W / 2, 385, W - 180, 44, 830);

    ctx.fillStyle = pal.mute;
    ctx.font = '600 22px "Hind Siliguri", sans-serif';
    ctx.fillText('❤️ hellojubayer.vercel.app', W / 2, 960);

    const a = document.createElement('a');
    a.download = 'zuu-wish-secret-story.png';
    a.href = c.toDataURL('image/png');
    a.click();
    showToast('স্টোরি কার্ড ডাউনলোড হয়েছে 📸');
  }

  // ---------- Countdown Timer ----------
  let cdInterval = null;
  function formatCountdownText(dateStr, timeStr) {
    if (!dateStr || !timeStr) return '';
    const target = new Date(dateStr + 'T' + timeStr).getTime();
    if (isNaN(target)) return '';
    const diff = target - Date.now();
    if (diff <= 0) return '🥳 আমাদের দেখা করার সেই মাহেন্দ্রক্ষণ চলে এসেছে! 💖';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    return '⏳ দেখা হতে বাকি: ' + toBnDigits(String(d).padStart(2, '0')) + ' দিন ' + toBnDigits(String(h).padStart(2, '0')) + ' ঘণ্টা ' + toBnDigits(String(m).padStart(2, '0')) + ' মিনিট ' + toBnDigits(String(s).padStart(2, '0')) + ' সেকেন্ড';
  }

  function startDoneCountdown(dateStr, timeStr) {
    if (cdInterval) clearInterval(cdInterval);
    const box = $('countdownBox');
    const tick = () => {
      const txt = formatCountdownText(dateStr, timeStr);
      if (txt) { box.hidden = false; box.textContent = txt; } else { box.hidden = true; }
    };
    tick();
    cdInterval = setInterval(tick, 1000);
  }

  // ---------- Preset Questions ----------
  const presetQuestions = [
    ['আমার সাথে একটা ডেটে যাবে?', 'আমার সাথে একটা ডেটে যাবে?'],
    ['তুমি কি আমার ভালোবাসার মানুষ হবে?', 'তুমি কি আমার ভালোবাসার মানুষ হবে?'],
    ['সারা জীবন আমার হাতটা ধরে রাখবে?', 'সারা জীবন আমার হাতটা ধরে রাখবে?'],
    ['একদিন একসাথে বিকেলের চা খাবে?', 'একদিন একসাথে বিকেলের চা খাবে?']
  ];
  let selectedQ = presetQuestions[0][1];
  presetQuestions.forEach((q, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (idx === 0 ? ' on' : '');
    b.style.width = '100%';
    b.textContent = q[0];
    b.onclick = () => {
      haptic(15);
      $('cQ').querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      selectedQ = q[1];
      $('gQ').value = '';
    };
    $('cQ').appendChild(b);
  });
  $('gQ').oninput = () => {
    if ($('gQ').value.trim()) {
      $('cQ').querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
    }
  };

  // ---------- Offline QR Code Canvas Renderer ----------
  function renderOfflineQr(urlStr) {
    const canvas = $('qrCanvas');
    if (!canvas || typeof window.qrcode !== 'function') return;
    try {
      window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'] || window.qrcode.stringToBytes;
      const qr = window.qrcode(0, 'M');
      qr.addData(urlStr);
      qr.make();

      const count = qr.getModuleCount();
      const pad = 16;
      const size = 260;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const pal = canvasPalettes[currentTheme] || canvasPalettes.pink;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      const cell = (size - pad * 2) / count;
      ctx.fillStyle = pal.accent === '#fb7185' ? '#1e1b4b' : pal.accent;
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(pad + c * cell, pad + r * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }
      $('dlQr').onclick = () => {
        haptic(20);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = 'zuu-wish-qr.png';
        a.click();
        showToast('অফলাইন QR Code ডাউনলোড হয়েছে ✅');
      };
    } catch (e) {
      $('qrWrap').hidden = true;
    }
  }

  // ---------- Safe Quiz Leaderboard & Answer Log ----------
  let activeQuizLogState = { entries: [], questions: defaultQuizBank, answers: new Array(defaultQuizBank.length).fill(0) };

  function getQuizQuestions(rec) {
    if (rec && rec.payload && Array.isArray(rec.payload.questions) && rec.payload.questions.length >= 5) {
      return rec.payload.questions;
    }
    return defaultQuizBank;
  }

  function getQuizBadgeTag(score, total = 10) {
    const pct = total > 0 ? (score / total) : 0;
    if (pct >= 0.9) return '🥇 কলিজার বন্ধু';
    if (pct >= 0.7) return '💖 খাঁটি বন্ধু';
    if (pct >= 0.4) return '😅 মোটামুটি চেনো';
    return '🐸 নকল বন্ধু';
  }

  function renderQuizLeaderboard(container, entries, questions, answers) {
    const sorted = [...entries].sort((a, b) => (b.score || 0) - (a.score || 0));
    const qList = questions || defaultQuizBank;
    const total = qList.length || 10;
    activeQuizLogState = { entries: sorted, questions: qList, answers: answers || new Array(total).fill(0) };

    container.innerHTML = '';
    sorted.forEach((e, i) => {
      const s = Number(e.score || 0);
      const hasPicks = Array.isArray(e.picks) && e.picks.length > 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lb-item clickable';
      btn.innerHTML = `<div>
        <div>${toBnDigits(i + 1)}. <b>${escapeHtml(e.name || 'বন্ধু')}</b> <small style="color:var(--mute)">(${escapeHtml(getQuizBadgeTag(s, total))})</small></div>
        <div style="font-size:11.5px;color:var(--r);margin-top:2px">${hasPicks ? '👀 কোন প্রশ্নে কী উত্তর দিয়েছে দেখো →' : 'স্কোর কার্ড'}</div>
      </div>
      <span class="badge">${toBnDigits(s)} / ${toBnDigits(total)}</span>`;
      btn.onclick = () => showQuizAnswerLog(i);
      container.appendChild(btn);
    });
  }

  function showQuizAnswerLog(idx) {
    haptic(18);
    const e = activeQuizLogState.entries[idx];
    if (!e) return;
    const qs = activeQuizLogState.questions || defaultQuizBank;
    const total = qs.length || 10;
    const ans = activeQuizLogState.answers || new Array(total).fill(0);
    const picks = Array.isArray(e.picks) ? e.picks : [];

    let bodyHtml = '';
    if (!picks.length) {
      bodyHtml = '<p style="color:var(--mute);margin:12px 0">এই বন্ধুর বিস্তারিত উত্তর লগ সংরক্ষিত নেই।</p>';
    } else {
      bodyHtml = '<div class="ans-log-list">' + qs.map((qObj, qIdx) => {
        const pIdx = picks[qIdx];
        const rIdx = Number(ans[qIdx] || 0);
        const pickedTxt = (pIdx !== undefined && qObj.opts[pIdx]) ? qObj.opts[pIdx] : 'উত্তর দেয়নি';
        const rightTxt = qObj.opts[rIdx] || '';
        const isOk = (pIdx === rIdx);
        return `<div class="ans-log-item" style="border-color:${isOk ? '#15803d' : '#b91c1c'};background:${isOk ? '#ecfdf5' : '#fef2f2'}">
          <div style="font-weight:700;margin-bottom:3px">${toBnDigits(qIdx + 1)}. ${escapeHtml(qObj.q)}</div>
          <div style="color:${isOk ? '#166534' : '#991b1b'};font-weight:600">${isOk ? '✅' : '❌'} তার উত্তর: ${escapeHtml(pickedTxt)}</div>
          ${!isOk ? `<div style="color:#166534;font-size:12.5px;margin-top:2px">✔ সঠিক উত্তর: <b>${escapeHtml(rightTxt)}</b></div>` : ''}
        </div>`;
      }).join('') + '</div>';
    }

    openModal(
      `<h2>👀 ${escapeHtml(e.name || 'বন্ধু')}-এর উত্তরসমূহ (${toBnDigits(e.score || 0)}/${toBnDigits(total)})</h2>` +
      `<div style="margin-bottom:6px"><span class="badge">${escapeHtml(getQuizBadgeTag(Number(e.score || 0), total))}</span></div>` +
      bodyHtml +
      `<div class="mbtns"><button type="button" class="btn sm full" id="closeLogBtn">বন্ধ করো</button></div>`
    );
    $('closeLogBtn').onclick = closeModal;
  }

  // ---------- Status & Browser Reports ----------
  const statusLabels = {
    created: '⏳ তৈরি হয়েছে (এখনো ওপেন হয়নি)',
    opened: '👀 লিংক ওপেন করেছে!',
    accepted: '💖 অ্যাকশন নিয়েছে!',
    confirmed: '🥳 কনফার্মড / সম্পন্ন!'
  };
  const modeLabels = {
    proposal: '💌 প্রপোজাল',
    quiz: '🏆 কুইজ',
    ngl: '🕵️ গোপন মেসেজ',
    birthday: '🎂 জন্মদিন',
    sorry: '🥺 সরি কার্ড'
  };

  function formatLocalTime(iso) {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('bn-BD', { dateStyle: 'short', timeStyle: 'short' });
    } catch (e) { return ''; }
  }

  let trackerCdInterval = null;
  function renderTrackerStatus(rec) {
    if (!rec) return;
    $('gTracker').hidden = false;
    const m = rec.mode || 'proposal';
    const entries = (rec.payload && Array.isArray(rec.payload.entries)) ? rec.payload.entries : [];

    if (m === 'quiz') {
      $('gTrackerTitle').textContent = '🏆 কুইজ লিডারবোর্ড (' + toBnDigits(entries.length) + ' জন খেলেছে)';
      if (!entries.length) {
        $('gStatusText').innerHTML = '<p class="small">এখনো কেউ এই ব্রাউজারে কুইজটি খেলেনি।</p>';
        return;
      }
      const qs = getQuizQuestions(rec);
      const ans = (rec.payload && Array.isArray(rec.payload.answers)) ? rec.payload.answers : new Array(qs.length).fill(0);
      $('gStatusText').innerHTML = '<div style="font-size:12px;color:var(--mute);margin-bottom:6px">💡 যেকোনো বন্ধুর নামের ওপর ট্যাপ করে উত্তর দেখো:</div><div class="lb-list" id="trLbInner"></div>';
      renderQuizLeaderboard($('trLbInner'), entries, qs, ans);
      return;
    }

    if (m === 'ngl') {
      $('gTrackerTitle').textContent = '🕵️ গোপন মেসেজ ইনবক্স (' + toBnDigits(entries.length) + ' টি)';
      if (!entries.length) {
        $('gStatusText').innerHTML = '<p class="small">এখনো কোনো গোপন মেসেজ এই ব্রাউজারে জমা হয়নি।</p>';
        return;
      }
      const wrap = $('gStatusText');
      wrap.innerHTML = '';
      entries.forEach(e => {
        const card = document.createElement('div');
        card.className = 'ngl-item';
        const top = document.createElement('div');
        top.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px';
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = e.tag || 'গোপন বার্তা';
        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'chip';
        dlBtn.style.cssText = 'padding:3px 9px;font-size:11.5px';
        dlBtn.textContent = '📸 স্টোরি কার্ড';
        dlBtn.onclick = () => downloadNglStoryCard(rec.from_name || 'আমি', e.tag || 'গোপন বার্তা', e.text || '');
        top.append(badge, dlBtn);

        const body = document.createElement('div');
        body.style.cssText = 'font-size:14.5px;font-weight:600;color:var(--ink)';
        body.textContent = '“' + (e.text || '') + '”';
        card.append(top, body);
        wrap.appendChild(card);
      });
      return;
    }

    $('gTrackerTitle').textContent = 'ব্রাউজার রিপোর্ট';
    const openBadge = rec.open_count ? ` (ওপেন: ${toBnDigits(rec.open_count)} বার)` : '';
    let html = `<div><span class="badge">${escapeHtml(statusLabels[rec.status] || statusLabels.created)}${escapeHtml(openBadge)}</span></div>`;
    html += `<div style="margin-top:6px;font-size:13px;color:var(--ink)">👤 প্রাপক: <b>${escapeHtml(rec.to_name || '-')}</b>` +
      (rec.no_dodges ? ` • না চেষ্টার সংখ্যা: <b>${toBnDigits(rec.no_dodges)} বার</b>` : '') + `</div>`;
    if (rec.opened_at) {
      html += `<div style="font-size:12px;color:var(--mute)">🕒 প্রথম ওপেন: ${escapeHtml(formatLocalTime(rec.opened_at))}</div>`;
    }
    if (rec.reply_note) {
      html += `<div style="margin-top:6px;font-size:14px;color:var(--r)">✍️ তার রিপ্লাই: <b>“${escapeHtml(rec.reply_note)}”</b></div>`;
    }
    if (m === 'proposal' && rec.status === 'confirmed') {
      html += '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border-soft);line-height:1.7">';
      if (rec.when_formatted) html += `<div>📅 ${escapeHtml(rec.when_formatted)}</div>`;
      if (rec.location) html += `<div>📍 ${escapeHtml(rec.location)}</div>`;
      if (rec.foods && rec.foods.length) html += `<div>🍽️ ${escapeHtml(Array.isArray(rec.foods) ? rec.foods.join(', ') : rec.foods)}</div>`;
      if (rec.gifts && rec.gifts.length) html += `<div>🎁 ${escapeHtml(Array.isArray(rec.gifts) ? rec.gifts.join(', ') : rec.gifts)}</div>`;
      if (rec.dress_code) html += `<div>👗 পোশাক: ${escapeHtml(rec.dress_code)}</div>`;
      if (rec.date_day && rec.date_time) html += '<div id="trCd" style="margin-top:6px;font-weight:700;color:var(--r)"></div>';
      html += '</div>';
    }
    $('gStatusText').innerHTML = html;

    if (trackerCdInterval) clearInterval(trackerCdInterval);
    if (m === 'proposal' && rec.status === 'confirmed' && rec.date_day && rec.date_time) {
      const updateTrCd = () => {
        const el = $('trCd');
        if (el) el.textContent = formatCountdownText(rec.date_day, rec.date_time);
      };
      updateTrCd();
      trackerCdInterval = setInterval(updateTrCd, 1000);
    }
  }

  function updateSupabaseBadge() {
    const el = $('supabaseStateBadge');
    if (!el) return;
    const st = getSupabaseState();
    if (st === 'connected') el.textContent = 'Supabase যুক্ত ✓';
    else if (st === 'needs_sql') el.textContent = 'লোকাল মোড (SQL বাকি)';
    else if (st === 'offline') el.textContent = 'অফলাইন লোকাল মোড';
    else el.textContent = 'Supabase যুক্ত হচ্ছে…';
  }

  let activeTrackId = '';

  function renderBrowserReportCenter() {
    updateSupabaseBadge();
    const all = getAllReports();
    $('reportCountBadge').textContent = toBnDigits(all.length) + 'টি';
    const q = ($('repSearch').value || '').trim().toLowerCase();
    const filtered = all.filter(r => {
      if (!q) return true;
      return [r.id, r.mode, r.to_name, r.from_name, r.question, r.reply_note, r.location]
        .some(v => String(v || '').toLowerCase().includes(q));
    });

    const listEl = $('reportList');
    listEl.innerHTML = '';
    if (!filtered.length) {
      const p = document.createElement('p');
      p.className = 'small';
      p.style.textAlign = 'center';
      p.textContent = all.length ? 'কোনো মিল পাওয়া যায়নি।' : 'এখনো কোনো লিংক তৈরি করা হয়নি।';
      listEl.appendChild(p);
      return;
    }

    filtered.forEach(r => {
      const item = document.createElement('div');
      item.className = 'report-item';

      const top = document.createElement('div');
      top.className = 'report-item-top';

      const title = document.createElement('div');
      title.innerHTML = `<span class="badge" style="margin-right:4px">${escapeHtml(modeLabels[r.mode || 'proposal'] || '💌')}</span>` +
        `<b>${escapeHtml(r.from_name || 'কেউ')}</b> ➡️ <b>${escapeHtml(r.to_name || 'সবাই')}</b>`;

      const statusSpan = document.createElement('span');
      statusSpan.className = 'badge';
      const openInfo = r.open_count ? ` • ${toBnDigits(r.open_count)} বার` : '';
      statusSpan.textContent = (statusLabels[r.status] || statusLabels.created) + openInfo;

      top.append(title, statusSpan);
      item.appendChild(top);

      const meta = document.createElement('div');
      meta.style.cssText = 'font-size:12px;color:var(--mute)';
      const parts = [];
      if (r.created_at) parts.push('তৈরি: ' + formatLocalTime(r.created_at));
      if (r.opened_at) parts.push('ওপেন: ' + formatLocalTime(r.opened_at));
      if (r.no_dodges) parts.push('না চেষ্টা: ' + toBnDigits(r.no_dodges) + ' বার');
      meta.textContent = parts.join(' | ');
      if (parts.length) item.appendChild(meta);

      if (r.reply_note) {
        const rep = document.createElement('div');
        rep.style.cssText = 'color:var(--r);font-weight:600;margin-top:3px';
        rep.textContent = '✍️ রিপ্লাই: “' + r.reply_note + '”';
        item.appendChild(rep);
      }
      const entries = r.payload && Array.isArray(r.payload.entries) ? r.payload.entries : [];
      if (entries.length) {
        const ent = document.createElement('div');
        ent.style.cssText = 'color:var(--ink);font-size:12.5px;margin-top:3px';
        ent.textContent = '📥 মোট এন্ট্রি: ' + toBnDigits(entries.length) + 'টি';
        item.appendChild(ent);
      }

      const actions = document.createElement('div');
      actions.className = 'report-actions';
      const shareUrl = buildShareUrl(location.href, r);

      const btnInspect = document.createElement('button');
      btnInspect.type = 'button';
      btnInspect.className = 'chip';
      btnInspect.style.cssText = 'font-size:12px;padding:4px 9px';
      btnInspect.textContent = 'রিপোর্ট দেখো';
      btnInspect.onclick = () => showGeneratedOutput(r, true);

      const btnCopy = document.createElement('button');
      btnCopy.type = 'button';
      btnCopy.className = 'chip';
      btnCopy.style.cssText = 'font-size:12px;padding:4px 9px';
      btnCopy.textContent = 'লিংক কপি';
      btnCopy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          showToast('লিংক কপি হয়েছে ✅');
        } catch (e) { showToast('কপি করা যায়নি'); }
      };

      const btnOpen = document.createElement('a');
      btnOpen.href = shareUrl;
      btnOpen.className = 'chip';
      btnOpen.style.cssText = 'font-size:12px;padding:4px 9px;text-decoration:none';
      btnOpen.textContent = 'ওপেন';

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'chip';
      btnDel.style.cssText = 'font-size:12px;padding:4px 9px;color:var(--r)';
      btnDel.textContent = 'ডিলিট';
      btnDel.onclick = async () => {
        await cloudDeleteWish(r.id);
        if (activeTrackId === r.id) $('gOut').hidden = true;
        renderBrowserReportCenter();
        showToast('রিপোর্ট মুছে ফেলা হয়েছে');
      };

      actions.append(btnInspect, btnCopy, btnOpen, btnDel);
      item.appendChild(actions);
      listEl.appendChild(item);
    });
  }

  function showGeneratedOutput(record, silentToast = false) {
    const useInlineFallback = getSupabaseState() !== 'connected';
    const sUrl = buildShareUrl(location.href, record, useInlineFallback);
    $('gLink').textContent = sUrl;
    renderOfflineQr(sUrl);
    $('gOut').hidden = false;
    activeTrackId = record.id;
    renderTrackerStatus(record);
    renderBrowserReportCenter();
    if (!silentToast) showToast('লিংক তৈরি হয়েছে! ✨');
  }

  // ---------- Quiz Certificate Card ----------
  async function drawQuizCertificate({ playerName, creatorName, score, total = 10 }) {
    await ensureFontsReady();
    const canvas = $('qzCertCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pct = total > 0 ? (score / total) : 0;
    const pal = canvasPalettes[currentTheme] || canvasPalettes.pink;

    let badgeEmoji = '🥇';
    let certTitle = 'কলিজার বন্ধু সার্টিফিকেট';
    let certSub = '১০০% খাঁটি ও আসল বন্ধু প্রমাণিত!';
    let accent = pal.accent;

    if (pct < 0.9 && pct >= 0.7) {
      badgeEmoji = '💖';
      certTitle = 'খাঁটি বন্ধু সার্টিফিকেট';
      certSub = 'প্রায় সব গোপন খবরই জানে দেখা যাচ্ছে!';
    } else if (pct < 0.7 && pct >= 0.4) {
      badgeEmoji = '😅';
      certTitle = 'কাজচালানো বন্ধু সার্টিফিকেট';
      certSub = 'অর্ধেক জানে আর অর্ধেক আন্দাজে ঢিল মেরেছে!';
    } else if (pct < 0.4) {
      badgeEmoji = '🐸';
      certTitle = 'নকল বন্ধু সার্টিফিকেট';
      certSub = 'নামে মাত্র বন্ধু! আসলে কিছুই চেনে না 😂';
    }

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, pal.grad[0]);
    grad.addColorStop(0.5, pal.grad[1]);
    grad.addColorStop(1, pal.grad[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = 30;
    ctx.fillStyle = pal.card;
    ctx.beginPath();
    ctx.roundRect(36, 36, W - 72, H - 72, 28);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.roundRect(54, 54, W - 108, H - 108, 20);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.font = '64px sans-serif';
    ctx.fillText(badgeEmoji, W / 2, 138);

    ctx.fillStyle = accent;
    ctx.font = '700 34px "Hind Siliguri", sans-serif';
    ctx.fillText(certTitle, W / 2, 196);

    ctx.fillStyle = pal.mute;
    ctx.font = '600 20px "Hind Siliguri", sans-serif';
    ctx.fillText('এই মর্মে প্রত্যয়ন করা যাচ্ছে যে,', W / 2, 244);

    ctx.fillStyle = pal.ink;
    ctx.font = '700 34px "Hind Siliguri", sans-serif';
    ctx.fillText((playerName || 'প্রিয় বন্ধু').slice(0, 28), W / 2, 296);

    ctx.fillStyle = pal.chip;
    ctx.beginPath();
    ctx.roundRect(110, 324, W - 220, 62, 31);
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.font = '700 24px "Hind Siliguri", sans-serif';
    ctx.fillText((creatorName || 'বন্ধু') + '-কে চেনার পরীক্ষায় স্কোর: ' + toBnDigits(score) + ' / ' + toBnDigits(total), W / 2, 363);

    ctx.fillStyle = pal.ink;
    ctx.font = '600 22px "Hind Siliguri", sans-serif';
    ctx.fillText('“' + certSub + '”', W / 2, 438);

    ctx.fillStyle = pal.mute;
    ctx.font = '600 18px "Hind Siliguri", sans-serif';
    ctx.fillText('🏆 Zuu Wish কুইজ • hellojubayer.vercel.app', W / 2, 518);
  }

  // ---------- Mode 2: Quiz Player ----------
  function initQuizRecipient(rec) {
    show('quizPlayCard');
    const creator = rec.from_name || 'তোমার বন্ধু';
    $('qzPlayTitle').textContent = creator + '-কে তুমি কতটুকু চেনো? 🏆';
    const activeQuestions = getQuizQuestions(rec);
    const totalQ = activeQuestions.length || 10;
    $('qzPlaySub').textContent = toBnDigits(totalQ) + 'টি প্রশ্নের উত্তর দিয়ে প্রমাণ করো!';
    const savedAnswers = (rec.payload && Array.isArray(rec.payload.answers)) ? rec.payload.answers : new Array(totalQ).fill(0);

    const localRec = getReport(rec.id) || rec;
    cloudUpdateWish(rec.id, { status: 'opened', increment_open: true }, rec);
    const entries = (localRec && localRec.payload && Array.isArray(localRec.payload.entries)) ? localRec.payload.entries : [];
    if (entries.length) {
      $('qzPreLbWrap').hidden = false;
      renderQuizLeaderboard($('qzPreLb'), entries, activeQuestions, savedAnswers);
    }

    let playerName = '';
    let curQ = 0, score = 0;
    let playerPicks = [];

    function renderPlayQ() {
      const item = activeQuestions[curQ] || defaultQuizBank[curQ];
      $('qzPlayStep').textContent = 'প্রশ্ন ' + toBnDigits(curQ + 1) + ' / ' + toBnDigits(totalQ);
      $('qzPlayScore').textContent = 'স্কোর: ' + toBnDigits(score);
      $('qzPlayBar').style.width = (((curQ + 1) / totalQ) * 100) + '%';
      $('qzPlayQText').textContent = item.q;
      const box = $('qzPlayOpts');
      box.innerHTML = '';
      item.opts.forEach((opt, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.textContent = opt;
        b.onclick = () => {
          haptic(20);
          box.querySelectorAll('.chip').forEach(x => { x.disabled = true; });
          playerPicks.push(idx);
          const rightIdx = Number(savedAnswers[curQ] || 0);
          if (idx === rightIdx) {
            b.classList.add('correct');
            score++;
            playTone(659.25, 0.25, 0.08, 'triangle');
          } else {
            b.classList.add('wrong');
            if (box.children[rightIdx]) box.children[rightIdx].classList.add('correct');
            playTone(220, 0.3, 0.08, 'sine');
          }
          setTimeout(async () => {
            curQ++;
            if (curQ < totalQ) {
              renderPlayQ();
            } else {
              $('qzGamePane').hidden = true;
              $('qzResultPane').hidden = false;
              burst(); playCelebrationChime();
              const pct = totalQ > 0 ? (score / totalQ) : 0;
              $('qzFinalScoreTxt').textContent = toBnDigits(score) + ' / ' + toBnDigits(totalQ) + ' — ' + getQuizBadgeTag(score, totalQ);
              $('qzFinalComment').textContent = pct >= 0.7 ? 'অসাধারণ! তুমি তো ' + creator + '-কে একদম ভেতর থেকে চেনো! 💖' : (pct >= 0.4 ? 'বেশ ভালোই চেনো দেখা যাচ্ছে! 😊' : 'হায় হায়! তুমি তো নকল বন্ধু বের হলে 😂');

              drawQuizCertificate({ playerName, creatorName: creator, score, total: totalQ });
              $('dlQzCert').onclick = () => {
                haptic(20);
                const link = document.createElement('a');
                link.download = 'zuu-wish-certificate-' + (playerName || 'quiz') + '.png';
                link.href = $('qzCertCanvas').toDataURL('image/png');
                link.click();
                showToast('সার্টিফিকেট কার্ড ডাউনলোড হয়েছে 🥇');
              };

              const newEntry = { name: playerName, score, picks: playerPicks, time: new Date().toISOString() };
              const updated = await cloudUpdateWish(rec.id, { status: 'confirmed', append_entry: newEntry }, rec);
              const allEntries = (updated && updated.payload && Array.isArray(updated.payload.entries)) ? updated.payload.entries : [newEntry];
              renderQuizLeaderboard($('qzResultLb'), allEntries, activeQuestions, savedAnswers);

              $('qzShareReplyBtn').onclick = async () => {
                const syncUrl = buildReplySyncUrl(location.href, rec.id, { status: 'confirmed', append_entry: newEntry });
                try {
                  await navigator.clipboard.writeText(syncUrl);
                  showToast('রেজাল্ট সিঙ্ক লিংক কপি হয়েছে! 🔗');
                } catch (e) { showToast('কপি করা যায়নি'); }
              };
            }
          }, 850);
        };
        box.appendChild(b);
      });
    }

    $('qzStartBtn').onclick = () => {
      const n = $('qzPlayerName').value.trim().slice(0, 40);
      if (!n) { shakeEl($('qzPlayerName')); showToast('তোমার নাম লিখো'); return; }
      playerName = n;
      playerPicks = [];
      $('qzStartPane').hidden = true;
      $('qzGamePane').hidden = false;
      startMusic();
      renderPlayQ();
    };
  }

  // ---------- Mode 3: Anonymous NGL ----------
  const randomNglPrompts = [
    'সত্যি করে বলো, তোমার কি আমার ওপর কখনো ক্রাশ ছিল? 🙈',
    'তোমার হাসিটা আমার ভীষণ প্রিয়, কিন্তু কখনো সাহস করে বলতে পারিনি 💖',
    'একদিন একসাথে চা খেতে গেলে কেমন হয় বলো তো? ☕',
    'তোমার সবচেয়ে প্রিয় মানুষ কে? নাম বলো! 👀',
    'তোমাকে দূর থেকে দেখলেই মন ভালো হয়ে যায় ✨'
  ];

  function initNglRecipient(rec) {
    show('nglSendCard');
    const owner = rec.from_name || 'তোমার বন্ধু';
    $('nglSendTitle').textContent = owner + '-কে গোপন মেসেজ পাঠাও';
    if (rec.question) $('nglSendPrompt').textContent = rec.question;
    cloudUpdateWish(rec.id, { status: 'opened', increment_open: true }, rec);

    let selectedTag = '💖 গোপন ক্রাশ';
    let lastEntry = null;

    document.querySelectorAll('#nglTagChips .chip').forEach(b => {
      b.onclick = () => {
        haptic(15);
        document.querySelectorAll('#nglTagChips .chip').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        selectedTag = b.getAttribute('data-ntag');
      };
    });

    $('nglDiceBtn').onclick = () => {
      haptic(18);
      $('nglMsgInput').value = randomNglPrompts[Math.floor(Math.random() * randomNglPrompts.length)];
    };

    $('nglSendBtn').onclick = async () => {
      const txt = $('nglMsgInput').value.trim().slice(0, 500);
      if (!txt) { shakeEl($('nglMsgInput')); showToast('কিছু একটা তো লিখো!'); return; }
      lastEntry = { tag: selectedTag, text: txt };
      $('nglSendBtn').disabled = true;
      await cloudUpdateWish(rec.id, { status: 'confirmed', append_entry: lastEntry }, rec);
      $('nglSendBtn').disabled = false;
      $('nglFormPane').hidden = true;
      $('nglSentPane').hidden = false;
      burst(); playCelebrationChime();
      showToast('গোপন মেসেজ সেভ হয়েছে! 🎉');
    };

    $('nglShareReplyBtn').onclick = async () => {
      if (!lastEntry) return;
      const syncUrl = buildReplySyncUrl(location.href, rec.id, { status: 'confirmed', append_entry: lastEntry });
      try {
        await navigator.clipboard.writeText(syncUrl);
        showToast('মেসেজ সিঙ্ক লিংক কপি হয়েছে! 🔗');
      } catch (e) { showToast('কপি করা যায়নি'); }
    };

    $('nglAgainBtn').onclick = () => {
      $('nglMsgInput').value = '';
      $('nglSentPane').hidden = true;
      $('nglFormPane').hidden = false;
    };
  }

  // ---------- Mode 4a: Birthday Cake ----------
  function initBirthdayRecipient(rec) {
    show('bdayCard');
    const toN = rec.to_name || 'প্রিয়জন';
    const fromN = rec.from_name || 'কেউ একজন';
    $('bdayTitle').textContent = 'শুভ জন্মদিন, ' + toN + '! 🎂';
    $('bdayFromTitle').textContent = '💌 ' + fromN + '-এর পক্ষ থেকে শুভেচ্ছা:';
    $('bdayNoteBody').textContent = rec.love_note || ('শুভ জন্মদিন ' + toN + '! তোমার জীবনের প্রতিটি মুহূর্ত আনন্দ ও ভালোবাসায় ভরে উঠুক। 💖');

    const savedState = getReport(rec.id) || rec;
    cloudUpdateWish(rec.id, { status: 'opened', increment_open: true }, rec);
    let blown = false;
    let micStream = null;
    let micCtx = null;
    let poppedCount = 0;

    // Optional connected ASCII Studio portrait surprise
    const asciiId = extractAsciiToken(rec.payload && rec.payload.ascii_portrait_id);
    const asciiAuto = !(rec.payload && rec.payload.ascii_auto === false);
    const asciiRevealBox = $('bdayAsciiRevealBox');
    const asciiCountdownTxt = $('bdayAsciiCountdownTxt');
    const asciiCancelBtn = $('bdayCancelAsciiAutoBtn');
    const asciiOverlay = $('asciiEmbedOverlay');
    const asciiFrame = $('asciiEmbedFrame');
    let asciiAutoTimer = null;
    let asciiSecondsLeft = 0;
    let asciiOverlayOpen = false;

    function cancelAsciiAutoCountdown(msgText) {
      if (asciiAutoTimer) {
        clearInterval(asciiAutoTimer);
        asciiAutoTimer = null;
      }
      if (asciiCancelBtn) asciiCancelBtn.hidden = true;
      if (msgText && asciiCountdownTxt) asciiCountdownTxt.textContent = msgText;
    }

    function sendAsciiPlayAudio() {
      try {
        if (asciiFrame && asciiFrame.contentWindow) {
          asciiFrame.contentWindow.postMessage({ type: 'zuu_ascii_play_audio' }, location.origin);
        }
      } catch (e) {}
    }

    function openAsciiSurprise() {
      if (!asciiId || !asciiOverlay || !asciiFrame) return;
      cancelAsciiAutoCountdown('আবার দেখতে চাইলে নিচের বাটনে চাপো ✨');
      stopMusic();
      asciiOverlayOpen = true;
      asciiOverlay.hidden = false;
      document.body.style.overflow = 'hidden';
      asciiFrame.onload = () => {
        sendAsciiPlayAudio();
        setTimeout(sendAsciiPlayAudio, 350);
      };
      asciiFrame.src = 'ascii-studio/?p=' + encodeURIComponent(asciiId) + '&embed=1&from=bday&theme=' + encodeURIComponent(currentTheme);
    }

    function closeAsciiSurprise() {
      if (!asciiOverlayOpen && asciiOverlay && asciiOverlay.hidden) return;
      asciiOverlayOpen = false;
      if (asciiOverlay) asciiOverlay.hidden = true;
      if (asciiFrame) {
        asciiFrame.onload = null;
        asciiFrame.src = 'about:blank';
      }
      document.body.style.overflow = '';
      if (asciiCountdownTxt) asciiCountdownTxt.textContent = 'আবার দেখতে চাইলে নিচের বাটনে চাপো ✨';
      if (asciiCancelBtn) asciiCancelBtn.hidden = true;
      const repEl = $('bdayReplyInput');
      if (repEl && typeof repEl.focus === 'function' && !repEl.disabled) repEl.focus();
    }

    function startAsciiAutoCountdown() {
      if (!asciiId || !asciiAuto) return;
      cancelAsciiAutoCountdown();
      asciiSecondsLeft = 5;
      if (asciiCancelBtn) asciiCancelBtn.hidden = false;
      if (asciiCountdownTxt) {
        asciiCountdownTxt.textContent = '🎨 ' + toBnDigits(asciiSecondsLeft) + ' সেকেন্ড পর তোমার স্পেশাল ASCII সারপ্রাইজ মিউজিকসহ শুরু হচ্ছে…';
      }
      asciiAutoTimer = setInterval(() => {
        asciiSecondsLeft--;
        if (asciiSecondsLeft <= 0) {
          openAsciiSurprise();
        } else if (asciiCountdownTxt) {
          asciiCountdownTxt.textContent = '🎨 ' + toBnDigits(asciiSecondsLeft) + ' সেকেন্ড পর তোমার স্পেশাল ASCII সারপ্রাইজ মিউজিকসহ শুরু হচ্ছে…';
        }
      }, 1000);
    }

    if (asciiId && asciiRevealBox) {
      asciiRevealBox.hidden = false;
      $('bdayPlayAsciiBtn').onclick = () => {
        haptic(22);
        openAsciiSurprise();
      };
      asciiCancelBtn.onclick = () => {
        haptic(15);
        cancelAsciiAutoCountdown('অটো-প্লে থামানো হয়েছে — আগে রিপ্লাই লিখো, তারপর নিচের বাটনে চেপে ASCII দেখো ✨');
      };
      window.addEventListener('message', e => {
        if (e && e.origin === location.origin && e.data && e.data.type === 'zuu_ascii_close') {
          closeAsciiSurprise();
        }
      });
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && asciiOverlayOpen) closeAsciiSurprise();
      });
    } else if (asciiRevealBox) {
      asciiRevealBox.hidden = true;
    }

    function cleanupMic() {
      if (micStream) {
        try { micStream.getTracks().forEach(t => t.stop()); } catch (e) {}
        micStream = null;
      }
      if (micCtx) {
        try { micCtx.close(); } catch (e) {}
        micCtx = null;
      }
      $('bdayMicBtn').disabled = false;
      $('bdayMicBtn').textContent = '🎙️ মাইক্রোফোনে ফুঁ দাও';
    }

    if (savedState && savedState.status === 'confirmed') {
      blown = true;
      ['fl1', 'fl2', 'fl3'].forEach(id => $(id).classList.add('out'));
      $('bdayTopEmoji').textContent = '🥳';
      $('bdaySub').textContent = 'সারপ্রাইজ আনলক হয়েছে! 💖';
      $('bdayBlowControls').hidden = true;
      $('bdayBalloonStage').hidden = true;
      $('bdayUnlocked').hidden = false;
      if (savedState.reply_note) {
        $('bdayReplyInput').value = savedState.reply_note;
        $('bdayReplyBtn').textContent = 'রিপ্লাই সেভ করা আছে ✅';
        $('bdayReplyBtn').disabled = true;
      }
    }

    const popRewards = [
      { ico: '🎉', lbl: 'শুভ জন্মদিন!' },
      { ico: '💖', lbl: 'অনেক ভালোবাসা!' },
      { ico: '✨', lbl: 'স্বপ্ন পূরণ হোক!' }
    ];

    function blowOutCandles() {
      if (blown) return;
      blown = true;
      cleanupMic();
      ['fl1', 'fl2', 'fl3'].forEach(id => $(id).classList.add('out'));
      $('bdayTopEmoji').textContent = '🎈';
      $('bdaySub').textContent = 'ইয়েএএস! মোমবাতি নিভে গেছে! এবার বেলুন ও গিফট বক্স ফাটাও 🎉';
      $('bdayBlowControls').hidden = true;
      $('bdayBalloonStage').hidden = false;
      burst(); startMusic(); playCelebrationChime(); haptic([40, 60, 40]);
      cloudUpdateWish(rec.id, { status: 'accepted' }, rec);
    }

    [1, 2, 3].forEach((n, idx) => {
      const btn = $('bPop' + n);
      btn.onclick = () => {
        if (btn.classList.contains('popped')) return;
        btn.classList.add('popped');
        poppedCount++;
        haptic([30, 40]);
        playTone(587.33 + (idx * 110), 0.3, 0.09, 'triangle');
        $('bIco' + n).textContent = popRewards[idx].ico;
        $('bLbl' + n).textContent = popRewards[idx].lbl;
        $('bdayPopStatus').textContent = '🎈 বেলুন ও গিফট বক্স ফাটানো হয়েছে: ' + toBnDigits(poppedCount) + ' / ৩';
        if (poppedCount >= 3) {
          setTimeout(async () => {
            $('bdayTopEmoji').textContent = '🥳';
            $('bdaySub').textContent = 'সারপ্রাইজ আনলক হয়েছে! 💖';
            $('bdayBalloonStage').hidden = true;
            $('bdayUnlocked').hidden = false;
            burst(); playCelebrationChime();
            showToast('শুভ জন্মদিন ' + toN + '! 🎂🎉');
            if (asciiId && asciiAuto) startAsciiAutoCountdown();
          }, 450);
        }
      };
    });

    $('cakeStage').onclick = blowOutCandles;
    $('bdayTapBtn').onclick = blowOutCandles;

    $('bdayMicBtn').onclick = async () => {
      if (blown || micStream) return;
      try {
        $('bdayMicBtn').disabled = true;
        $('bdayMicBtn').textContent = '🎙️ শুনছি...';
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        $('bdayMicStatus').textContent = '🎙️ এখন ফোনের মাইক্রোফোনে জোরে ফুঁ দাও… 💨';
        micCtx = new (window.AudioContext || window.webkitAudioContext)();
        const src = micCtx.createMediaStreamSource(micStream);
        const analyser = micCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const checkBlow = () => {
          if (blown || !micStream) return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          if (sum / data.length > 48) {
            blowOutCandles();
          } else {
            requestAnimationFrame(checkBlow);
          }
        };
        checkBlow();
      } catch (e) {
        cleanupMic();
        showToast('কেকের ওপর ট্যাপ করেই ফুঁ দাও! 💨');
      }
    };

    $('bdayReplyBtn').onclick = async () => {
      const rep = $('bdayReplyInput').value.trim().slice(0, 240);
      if (!rep) { shakeEl($('bdayReplyInput')); showToast('ছোট্ট একটা রিপ্লাই লিখো'); return; }
      $('bdayReplyBtn').disabled = true;
      await cloudUpdateWish(rec.id, { status: 'confirmed', reply_note: rep }, rec);
      $('bdayReplyBtn').textContent = 'রিপ্লাই সেভ হয়েছে ✅';
      burst(); showToast('তোমার রিপ্লাই সেভ হয়েছে 💖');
    };

    $('bdayShareReplyBtn').onclick = async () => {
      const rep = $('bdayReplyInput').value.trim().slice(0, 240);
      const syncUrl = buildReplySyncUrl(location.href, rec.id, { status: 'confirmed', reply_note: rep });
      try {
        await navigator.clipboard.writeText(syncUrl);
        showToast('রিপ্লাই সিঙ্ক লিংক কপি হয়েছে! 🔗');
      } catch (e) { showToast('কপি করা যায়নি'); }
    };
  }

  // ---------- Safe Dodge Position Helper (avoids overlapping title/note/yes button) ----------
  function placeDodgeButton(btn, cardEl, avoidEls, minTopOffset) {
    const cRect = cardEl.getBoundingClientRect();
    const w = btn.offsetWidth || 84;
    const h = btn.offsetHeight || 46;
    const pad = 14;
    const vw = window.visualViewport ? window.visualViewport.width : document.documentElement.clientWidth;
    const vh = window.visualViewport ? window.visualViewport.height : document.documentElement.clientHeight;

    const minX = pad;
    const maxX = Math.max(minX, Math.min(cardEl.clientWidth - w - pad, vw - cRect.left - w - pad));
    const minY = Math.max(minTopOffset || pad, pad);
    const maxY = Math.max(minY, Math.min(cardEl.clientHeight - h - pad, vh - cRect.top - h - pad));

    const avoidRects = avoidEls
      .filter(Boolean)
      .map(el => el.getBoundingClientRect())
      .map(r => ({
        left: r.left - cRect.left - 8,
        right: r.right - cRect.left + 8,
        top: r.top - cRect.top - 8,
        bottom: r.bottom - cRect.top + 8
      }));

    btn.style.position = 'absolute';
    let bestX = minX, bestY = maxY;
    for (let attempt = 0; attempt < 24; attempt++) {
      const candX = minX + Math.random() * (maxX - minX);
      const candY = minY + Math.random() * (maxY - minY);
      const overlaps = avoidRects.some(r =>
        candX + w > r.left && candX < r.right && candY + h > r.top && candY < r.bottom
      );
      bestX = candX; bestY = candY;
      if (!overlaps) break;
    }
    btn.style.left = Math.round(bestX) + 'px';
    btn.style.top = Math.round(bestY) + 'px';
  }

  // ---------- Mode 4b: Sorry Card ----------
  const sorryTaunts = [
    'কান ধরছি আর কখনো এমন হবে না! 🥺',
    'এত রাগ করে থাকতে নেই তো, মাফ করে দাও প্লিজ 😭',
    'তোমাকে প্রিয় খাবার ট্রিট দেবো, তাও মাফ করবে না? 🍛',
    'না বাটনটা কিন্তু তোমার কথা শুনবে না 😜',
    'প্লিজ একবার হাসো না! 😊💖',
    'রাগ ভাঙাতে আর কত সাধবো বলো? 🥹'
  ];

  function initSorryRecipient(rec) {
    show('sorryCard');
    const toN = rec.to_name || 'প্রিয়';
    const fromN = rec.from_name || 'কেউ একজন';
    $('sorryTitle').textContent = toN + ', প্লিজ মাফ করে দাও! 🥺';
    $('sorryFromLbl').textContent = '📜 ' + fromN + '-এর মনের কথা:';
    $('sorryNoteTxt').textContent = rec.love_note || 'আমার সত্যিই ভুল হয়ে গেছে, প্লিজ রাগ করে থেকো না। মাফ করে দাও না? 💖';

    const savedState = getReport(rec.id) || rec;
    cloudUpdateWish(rec.id, { status: 'opened', increment_open: true }, rec);
    let sDodges = Number(savedState && savedState.no_dodges || 0);
    let sScale = 1, sLast = 0;

    if (savedState && savedState.status === 'confirmed') {
      $('sorryEmoji').textContent = '🥹💖';
      $('sorryBtns').hidden = true;
      $('sorryTaunt').hidden = true;
      $('sorryForgivenPane').hidden = false;
      if (savedState.reply_note) {
        $('sorryReplyInput').value = savedState.reply_note;
        $('sorryReplyBtn').textContent = 'বার্তা সেভ করা আছে ✅';
        $('sorryReplyBtn').disabled = true;
      }
    }

    function dodgeSorryNo(e) {
      e.preventDefault(); e.stopPropagation();
      const now = Date.now();
      if (now - sLast < 260) return;
      sLast = now; sDodges++;
      haptic(18);
      sScale = Math.min(1.45, sScale + 0.06);
      $('sorryYes').style.transform = 'scale(' + sScale + ')';
      $('sorryTaunt').textContent = sorryTaunts[(sDodges - 1) % sorryTaunts.length];
      cloudUpdateWish(rec.id, { no_dodges: sDodges }, rec);

      const noteBottom = $('sorryNoteWrap').offsetTop + $('sorryNoteWrap').offsetHeight + 10;
      placeDodgeButton($('sorryNo'), $('sorryCard'), [$('sorryYes'), $('sorryTitle'), $('sorryNoteWrap')], noteBottom);
    }
    ['pointerenter', 'pointerdown', 'touchstart', 'mousedown', 'click'].forEach(ev =>
      $('sorryNo').addEventListener(ev, dodgeSorryNo, { passive: false })
    );

    $('sorryYes').onclick = () => {
      startMusic(); burst(); playCelebrationChime(); haptic([35, 50, 35]);
      $('sorryEmoji').textContent = '🥹💖';
      $('sorryBtns').hidden = true;
      $('sorryTaunt').hidden = true;
      $('sorryForgivenPane').hidden = false;
      cloudUpdateWish(rec.id, { status: 'accepted', no_dodges: sDodges }, rec);
    };

    $('sorryReplyBtn').onclick = async () => {
      const rep = $('sorryReplyInput').value.trim().slice(0, 240);
      if (!rep) { shakeEl($('sorryReplyInput')); showToast('ছোট্ট একটা বার্তা লিখো'); return; }
      $('sorryReplyBtn').disabled = true;
      await cloudUpdateWish(rec.id, { status: 'confirmed', reply_note: rep }, rec);
      $('sorryReplyBtn').textContent = 'বার্তা সেভ হয়েছে ✅';
      burst(); showToast('বার্তা সেভ হয়েছে 💖');
    };

    $('sorryShareReplyBtn').onclick = async () => {
      const rep = $('sorryReplyInput').value.trim().slice(0, 240);
      const syncUrl = buildReplySyncUrl(location.href, rec.id, { status: 'confirmed', reply_note: rep });
      try {
        await navigator.clipboard.writeText(syncUrl);
        showToast('রিপ্লাই সিঙ্ক লিংক কপি হয়েছে! 🔗');
      } catch (e) { showToast('কপি করা যায়নি'); }
    };
  }

  // ---------- Main Initialization & URL Routing ----------
  const P = new URLSearchParams(location.search);
  let pid = (P.get('p') || P.get('id') || '').trim();
  const rawD = (P.get('d') || '').trim();
  const rawR = (P.get('r') || '').trim();
  let to = (P.get('to') || '').trim().slice(0, 40);
  let from = (P.get('from') || '').trim().slice(0, 40);
  let wa = normalizeWhatsApp(P.get('wa') || '').formatted;
  let askQuestion = (P.get('q') || '').trim() || 'আমার সাথে একটা ডেটে যাবে?';
  let loveNote = (P.get('note') || '').trim();
  let matchScore = 98;
  let loadedRecord = null;

  function renderConfirmedProposal(rec) {
    to = rec.to_name || to;
    from = rec.from_name || from;
    wa = normalizeWhatsApp(rec.whatsapp || wa).formatted;
    askQuestion = rec.question || askQuestion;
    matchScore = rec.match_score || calcMatchScore(to, from);

    const foods = Array.isArray(rec.foods) ? rec.foods : [];
    const gifts = Array.isArray(rec.gifts) ? rec.gifts : [];
    const when = rec.when_formatted || '';
    const loc = rec.location || '';
    const dress = rec.dress_code || '';
    const replyNote = rec.reply_note || '';

    $('sum').innerHTML = '';
    const rows = [];
    if (when) rows.push(['📅', when]);
    if (loc) rows.push(['📍', loc]);
    if (foods.length) rows.push(['🍽️', foods.join(', ')]);
    if (gifts.length) rows.push(['🎁', gifts.join(', ')]);
    if (dress) rows.push(['👗', dress]);
    if (replyNote) rows.push(['✍️', '“' + replyNote + '”']);
    rows.forEach(r => {
      const x = document.createElement('div');
      x.textContent = r[0] + ' ' + r[1];
      $('sum').appendChild(x);
    });

    msgText = (to || 'সে') + ' রাজি হয়েছে! 💖\n💬 ' + askQuestion +
      (when ? '\n📅 ' + when : '') +
      (loc ? '\n📍 ' + loc : '') +
      (foods.length ? '\n🍽️ ' + foods.join(', ') : '') +
      (gifts.length ? '\n🎁 গিফট: ' + gifts.join(', ') : '') +
      (dress ? '\n👗 পোশাক: ' + dress : '') +
      (replyNote ? '\n✍️ বার্তা: “' + replyNote + '”' : '');

    $('send').textContent = wa ? (from || 'তাকে') + '-কে WhatsApp-এ জানিয়ে দাও 💌' : 'ডেটের তথ্য কপি/শেয়ার করো 💌';
    $('sendNote').textContent = wa ? 'বাটনে চাপলে WhatsApp-এ মেসেজ রেডি হয়ে যাবে।' : '';
    lastProposalPatch = {
      to_name: to, from_name: from, whatsapp: wa, question: askQuestion,
      status: 'confirmed', no_dodges: rec.no_dodges || 0,
      date_day: rec.date_day || '', date_time: rec.date_time || '',
      time_slot: rec.time_slot || '', when_formatted: when, location: loc,
      foods, gifts, dress_code: dress, reply_note: replyNote, summary_text: msgText
    };
    $('replayProposalBtn').hidden = false;
    $('replayProposalBtn').onclick = () => startProposalIntro(rec);

    if (rec.date_day && rec.date_time) startDoneCountdown(rec.date_day, rec.date_time);
    drawDateCard({ toName: to, fromName: from, question: askQuestion, when, loc, foods, gifts, dress, replyNote, score: matchScore });
    show('done');
  }

  function startProposalIntro(rec) {
    show('intro');
    $('iH').textContent = 'হ্যালো ' + to + ' 💌';
    $('iP').textContent = (from || 'কেউ একজন') + ' তোমার জন্য একটা ছোট্ট সারপ্রাইজ পাঠিয়েছে…';
    if (loveNote) {
      $('iNoteBox').hidden = false;
      $('iNoteText').textContent = loveNote;
    } else {
      $('iNoteBox').hidden = true;
    }

    const updated = getReport(pid) || rec;
    cloudUpdateWish(pid, {
      mode: 'proposal',
      to_name: to,
      from_name: from,
      whatsapp: wa,
      question: askQuestion,
      love_note: loveNote,
      theme: currentTheme,
      match_score: matchScore,
      status: 'opened',
      increment_open: true
    }, rec);

    if (updated && updated.no_dodges) totalDodges = updated.no_dodges;

    $('iGo').onclick = () => {
      haptic(25);
      startMusic();
      show('ask');
      $('aH').textContent = to + ', ' + askQuestion;
      $('askMatchLbl').textContent = '💘 কাপল ম্যাচ: ' + toBnDigits(matchScore) + '% পারফেক্ট জুটি!';
      setTimeout(() => { $('askMatchFill').style.width = matchScore + '%'; }, 120);
    };
  }

  async function init() {
    // Handle incoming reply-sync link (?r=...)
    if (rawR) {
      const replyData = decodePayload(rawR);
      if (replyData && replyData.id) {
        const synced = await cloudUpdateWish(replyData.id, replyData);
        show('gen');
        renderBrowserReportCenter();
        if (synced) showGeneratedOutput(synced, true);
        showToast('প্রাপকের রেজাল্ট/রিপ্লাই ব্রাউজার রিপোর্টে সিঙ্ক হয়েছে! 💌');
        return;
      }
      show('notFoundCard');
      return;
    }

    // Load from URL payload (?d=...) or Supabase/localStorage (?p=...)
    if (rawD || pid) {
      const decoded = rawD ? expandCompactPayload(decodePayload(rawD)) : null;
      const cloudOrLocal = pid ? await cloudGetWish(pid) : (decoded ? await cloudGetWish(decoded.id) : null);

      if (rawD && !decoded && !cloudOrLocal) {
        show('notFoundCard');
        return;
      }
      if (!rawD && pid && !cloudOrLocal && !to) {
        show('notFoundCard');
        return;
      }

      loadedRecord = cloudOrLocal || decoded;
      if (loadedRecord) {
        pid = loadedRecord.id || pid;
        if (loadedRecord.theme) applyTheme(loadedRecord.theme);
        const m = loadedRecord.mode || 'proposal';
        if (m === 'quiz') return initQuizRecipient(loadedRecord);
        if (m === 'ngl') return initNglRecipient(loadedRecord);
        if (m === 'birthday') return initBirthdayRecipient(loadedRecord);
        if (m === 'sorry') return initSorryRecipient(loadedRecord);

        to = (loadedRecord.to_name || to).trim().slice(0, 40);
        from = (loadedRecord.from_name || from).trim().slice(0, 40);
        wa = normalizeWhatsApp(loadedRecord.whatsapp || wa).formatted;
        if (loadedRecord.question) askQuestion = loadedRecord.question;
        if (loadedRecord.love_note) loveNote = loadedRecord.love_note;
        matchScore = loadedRecord.match_score || calcMatchScore(to, from);

        if (cloudOrLocal && cloudOrLocal.status === 'confirmed') {
          cloudUpdateWish(pid, { increment_open: true }, loadedRecord);
          return renderConfirmedProposal(cloudOrLocal);
        }
      }
    }

    if (!to) {
      show('gen');
      renderBrowserReportCenter();
      cloudListMyWishes().then(() => renderBrowserReportCenter());

      $('repSearch').oninput = renderBrowserReportCenter;
      $('repRefreshBtn').onclick = async () => {
        await cloudListMyWishes();
        renderBrowserReportCenter();
        showToast('রিপোর্ট আপডেট হয়েছে ✅');
      };
      $('repClearBtn').onclick = async () => {
        const all = getAllReports();
        if (!all.length) return;
        for (const r of all) await cloudDeleteWish(r.id);
        clearReports();
        $('gOut').hidden = true;
        renderBrowserReportCenter();
        showToast('সব ব্রাউজার রিপোর্ট মুছে ফেলা হয়েছে');
      };
      $('gRefresh').onclick = async () => {
        if (!activeTrackId) return;
        const rec = await cloudGetWish(activeTrackId);
        if (rec) {
          saveNewReport(rec);
          renderTrackerStatus(rec);
          renderBrowserReportCenter();
          showToast('রিপোর্ট আপডেট হয়েছে ✅');
        }
      };

      // 1. Create Date Proposal
      $('gMake').onclick = async () => {
        const t = $('gTo').value.trim().slice(0, 40);
        if (!t) { shakeEl($('gTo')); showToast('তার নাম লিখো 🥺'); return; }
        const waInfo = normalizeWhatsApp($('gWa').value);
        if (!waInfo.valid) {
          if ($('advBox').hidden) $('advToggle').click();
          shakeEl($('gWa'));
          showToast('সঠিক WhatsApp নম্বর দাও (যেমন: 01XXXXXXXXX)');
          return;
        }
        haptic(25);
        const f = $('gFrom').value.trim().slice(0, 40);
        const q = $('gQ').value.trim().slice(0, 120) || selectedQ || 'আমার সাথে একটা ডেটে যাবে?';
        const note = $('gNote').value.trim().slice(0, 500);
        const mScore = calcMatchScore(t, f);
        $('gMake').disabled = true;
        const record = await cloudSaveWish({
          id: generateId(), mode: 'proposal', to_name: t, from_name: f,
          whatsapp: waInfo.formatted, question: q, love_note: note,
          theme: currentTheme, match_score: mScore, status: 'created', payload: {}
        });
        $('gMake').disabled = false;
        showGeneratedOutput(record);
      };

      // 2. Create Quiz
      $('qzMake').onclick = async () => {
        const creator = $('qzCreator').value.trim().slice(0, 40);
        if (!creator) { shakeEl($('qzCreator')); showToast('তোমার নাম লিখো 🏆'); return; }
        haptic(25);
        const sanitizedBank = customQuizBank.map((item, idx) => ({
          q: (item.q || '').trim() || defaultQuizBank[idx].q,
          opts: item.opts.map((opt, oi) => (opt || '').trim() || defaultQuizBank[idx].opts[oi])
        }));
        $('qzMake').disabled = true;
        const record = await cloudSaveWish({
          id: generateId(), mode: 'quiz', to_name: 'বন্ধুরা', from_name: creator,
          question: creator + '-কে কতটুকু চেনো?', status: 'created', theme: currentTheme,
          payload: { questions: sanitizedBank, answers: [...quizAnswers], entries: [] }
        });
        $('qzMake').disabled = false;
        showGeneratedOutput(record);
      };

      // 3. Create Secret NGL
      $('nglMake').onclick = async () => {
        const owner = $('nglOwner').value.trim().slice(0, 40);
        if (!owner) { shakeEl($('nglOwner')); showToast('তোমার নাম লিখো 🕵️'); return; }
        haptic(25);
        const prompt = $('nglPrompt').value.trim().slice(0, 140) || 'নাম গোপন রেখে আমাকে যেকোনো কথা বা প্রশ্ন লিখে যাও!';
        $('nglMake').disabled = true;
        const record = await cloudSaveWish({
          id: generateId(), mode: 'ngl', to_name: owner, from_name: owner,
          question: prompt, status: 'created', theme: currentTheme, payload: { entries: [] }
        });
        $('nglMake').disabled = false;
        showGeneratedOutput(record);
      };

      // 4. Create Birthday / Sorry
      $('wMake').onclick = async () => {
        const t = $('wTo').value.trim().slice(0, 40);
        if (!t) { shakeEl($('wTo')); showToast('তার নাম লিখো'); return; }
        const payload = {};
        if (selectedWishType === 'birthday' && $('bdayAsciiToggle').checked) {
          const rawAscii = ($('bdayAsciiToken').value || $('bdayAsciiSelect').value || '').trim();
          const asciiTok = extractAsciiToken(rawAscii);
          if (!asciiTok) {
            shakeEl($('bdayAsciiToken'));
            showToast('সঠিক ASCII শেয়ার কোড বা লিংক দাও (অথবা সুইচ অফ করো)');
            return;
          }
          payload.ascii_portrait_id = asciiTok;
          payload.ascii_auto = Boolean($('bdayAsciiAutoPlay').checked);
        }
        haptic(25);
        const f = $('wFrom').value.trim().slice(0, 40);
        const note = $('wNote').value.trim().slice(0, 500);
        $('wMake').disabled = true;
        const record = await cloudSaveWish({
          id: generateId(), mode: selectedWishType, to_name: t, from_name: f,
          question: selectedWishType === 'birthday' ? 'শুভ জন্মদিন!' : 'প্লিজ মাফ করে দাও!',
          love_note: note, status: 'created', theme: currentTheme, payload
        });
        $('wMake').disabled = false;
        showGeneratedOutput(record);
      };

      const copy = async (txt, btn, label) => {
        haptic(20);
        try {
          await navigator.clipboard.writeText(txt);
          btn.textContent = 'কপি হয়েছে ✅';
          showToast('কপি হয়েছে ✅ এবার শেয়ার করে দাও!');
          setTimeout(async () => { btn.textContent = label; }, 2000);
        } catch (e) {
          showToast('লিংকটা চেপে ধরে কপি করো');
        }
      };
      $('gCopy').onclick = () => copy($('gLink').textContent, $('gCopy'), 'লিংক কপি');
      $('gCopy2').onclick = () => copy('তোমার জন্য একটা ছোট্ট সারপ্রাইজ 💌\n' + $('gLink').textContent + '\n\nভিজিট করো: https://hellojubayer.vercel.app', $('gCopy2'), 'মেসেজসহ কপি');
    } else {
      if (!pid) {
        pid = 'q_' + generateId();
      }
      if (!loadedRecord || !loadedRecord.match_score) {
        matchScore = calcMatchScore(to, from);
      }
      startProposalIntro(loadedRecord);
    }
  }

  // ---------- Dodging "No" Button ----------
  let dodges = 0, totalDodges = 0, yesScale = 1, lastDodge = 0;
  const taunts = [
    'ধরতে পারলে না 😜',
    'এত সহজে না বলা যায় না 😏',
    'Yes বাটনটা কিন্তু অপেক্ষা করছে 🥹',
    'আরেকটু চেষ্টা করো 😈',
    'পালিয়ে গেলাম! 🏃',
    'এই যে এখানে… না, এখানে 😂',
    'হাল ছেড়ো না… বা ছেড়ে দাও 💖',
    'আজকে কি সত্যিই না বলতেই হবে? 🥺',
    'সবাই যখন রাজি তখন তুমিও হয়ে যাও 😉'
  ];

  function dodge(e) {
    e.preventDefault(); e.stopPropagation();
    const now = Date.now();
    if (now - lastDodge < 260) return;
    lastDodge = now; dodges++; totalDodges++;
    haptic(18);
    if (pid) cloudUpdateWish(pid, { no_dodges: totalDodges }, loadedRecord);
    if (dodges >= 10) { dodges = 0; wrong = 0; renderPuzzle(); return; }

    yesScale = Math.min(1.5, yesScale + 0.06);
    $('yes').style.transform = 'scale(' + yesScale + ')';
    $('taunt').textContent = taunts[(dodges - 1) % taunts.length];

    const minTop = $('askMatchBox').offsetTop + $('askMatchBox').offsetHeight + 10;
    placeDodgeButton($('no'), $('ask'), [$('yes'), $('aH'), $('askMatchBox')], minTop);
  }
  ['pointerenter', 'pointerdown', 'touchstart', 'mousedown', 'click'].forEach(ev =>
    $('no').addEventListener(ev, dodge, { passive: false })
  );

  // ---------- Puzzle & Math Modals ----------
  const riddles = [
    'একটা ঘরে ১০০টা দরজা, ৯৯টা বন্ধ। কয়টা দরজা খুললে সবগুলো বন্ধ হবে?',
    'যে সংখ্যা নিজের চেয়ে একসাথে বড় আবার ছোট, সেটা কত?',
    '০ ÷ ০ = ?',
    '১ থেকে ১০০ পর্যন্ত সব সংখ্যার শেষ সংখ্যাটির পরের সংখ্যার আগের সংখ্যা কত?',
    'যা ভাঙলে সবাই খুশি, কিন্তু কেউ সেটা ছুঁতে পারে না, সেটা কী?',
    'একটা ছায়ার ওজন কত কেজি, যদি সে নিজেই নিজের ছায়া হয়?'
  ];
  let wrong = 0, ri = 0;
  const backBtn = '<button type="button" class="btn back" id="mBack">← ফিরে যাও</button>';

  function renderPuzzle() {
    pzOpen = true;
    openModal(
      '<h2>না বলতে চাও? 🧩 আগে ধাঁধা সমাধান করো</h2>' +
      '<p style="color:var(--modal-ink);font-weight:600">' + escapeHtml(riddles[ri % riddles.length]) + '</p>' +
      '<input id="pAns" aria-label="ধাঁধার উত্তর" placeholder="তোমার উত্তর…">' +
      '<div class="msg" id="pMsg"></div>' +
      '<div class="mbtns">' + backBtn + '<button type="button" class="btn sm" id="pGo">উত্তর দাও</button></div>'
    );
    $('mBack').onclick = goBack;
    $('pAns').onkeydown = e => { if (e.key === 'Enter') $('pGo').click(); };
    $('pGo').onclick = () => {
      if (!$('pAns').value.trim()) { shakeEl($('pAns')); showToast('একটা উত্তর লিখে চেষ্টা করো 😉'); return; }
      haptic(25);
      wrong++; ri++;
      if (pid) cloudUpdateWish(pid, { riddle_attempts: ri, no_dodges: totalDodges }, loadedRecord);
      if (wrong >= 3) {
        openModal(
          '<h2>🏆 তুমি সত্যিই বুদ্ধিমতী/বুদ্ধিমান!</h2>' +
          '<p>কিন্তু সত্যি বলতে, এই ধাঁধার সঠিক উত্তর কারো কাছেই নেই 😄<br>তাই No বলার রাস্তা বন্ধ। Yes চাপো না, প্লিজ? 🥺</p>' +
          '<div class="mbtns">' + backBtn + '<button type="button" class="btn sm" id="pYes">ঠিক আছে, Yes 💖</button></div>'
        );
        $('mBack').onclick = goBack;
        $('pYes').onclick = openMath;
        return;
      }
      $('pMsg').textContent = ['ভুল! 😈 আরেকটা চেষ্টা করো', 'এটাও ভুল 😂 নতুন ধাঁধা দিচ্ছি'][wrong - 1];
      $('pGo').disabled = true;
      setTimeout(() => { if (pzOpen) renderPuzzle(); }, 900);
    };
  }

  function openMath() {
    haptic(25);
    pzOpen = false;
    const a = 1 + Math.floor(Math.random() * 8), b = 1 + Math.floor(Math.random() * 8);
    openModal(
      '<h2>Yes বলার আগে ছোট্ট একটা অংক ✏️</h2>' +
      '<p style="font-size:26px;font-weight:700;color:var(--modal-ink)">' + a + ' + ' + b + ' = ?</p>' +
      '<input id="mAns" inputmode="numeric" aria-label="অংকের উত্তর" placeholder="উত্তর লিখো">' +
      '<div class="msg" id="mMsg"></div>' +
      '<div class="mbtns">' + backBtn + '<button type="button" class="btn sm" id="mGo">চেক করো</button></div>'
    );
    $('mBack').onclick = goBack;
    $('mAns').onkeydown = e => { if (e.key === 'Enter') $('mGo').click(); };
    $('mGo').onclick = () => {
      const rawAns = $('mAns').value.trim();
      if (!rawAns) { shakeEl($('mAns')); showToast('আগে একটা সংখ্যা লিখো ✏️'); return; }
      const v = parseInt(rawAns.replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)), 10);
      $('mMsg').textContent = v === a + b ? 'একদম ঠিক! 🎉 (ভুল হলেও Yes-ই হতো 😉)' : 'ভুল! 😄 কিন্তু তাতে কী, Yes তো Yes-ই 💖';
      $('mGo').disabled = true;
      $('mBack').disabled = true;
      burst(); playCelebrationChime(); haptic([30, 50, 40]);
      if (pid) {
        cloudUpdateWish(pid, {
          status: 'accepted',
          no_dodges: totalDodges,
          math_question: a + ' + ' + b,
          math_answer: rawAns
        }, loadedRecord);
      }
      mathAdvanceTimer = setTimeout(() => {
        closeModal();
        show('details');
        goToWizardStep(1);
      }, 1400);
    };
  }
  $('yes').onclick = openMath;

  // ---------- Proposal Step Wizard ----------
  const stepTitles = [
    'ধাপ ১: দিন ও সময় বাছাই',
    'ধাপ ২: কোথায় ঘুরতে যাবে?',
    'ধাপ ৩: খাবার ও গিফট বাছাই',
    'ধাপ ৪: পোশাক ও ছোট্ট বার্তা'
  ];
  function goToWizardStep(step) {
    haptic(18);
    [1, 2, 3, 4].forEach(n => { $('step' + n).hidden = (n !== step); });
    $('stepTitle').textContent = stepTitles[step - 1];
    $('stepCount').textContent = toBnDigits(step) + ' / ৪';
    $('stepBarFill').style.width = (step * 25) + '%';
  }

  $('nextStep1').onclick = () => {
    const dateVal = $('dDate').value;
    const timeVal = $('dTime').value;
    if (!dateVal) { shakeEl($('dDate')); showToast('তারিখ বেছে নাও 📅'); return; }
    if (!timeVal) { shakeEl($('cTime')); showToast('কখন দেখা হবে সেই সময়টা বেছে নাও 🕰️'); return; }
    const todayLocal = getLocalDateString(new Date());
    if (dateVal < todayLocal) { shakeEl($('dDate')); showToast('আজ বা সামনের কোনো তারিখ বেছে নাও 📅'); return; }
    goToWizardStep(2);
  };
  $('prevStep2').onclick = () => goToWizardStep(1);
  $('nextStep2').onclick = () => {
    const loc = $('oLoc').value.trim() || [...$('cLoc').querySelectorAll('.on')].map(x => x.textContent).join(', ');
    if (!loc) { shakeEl($('cLoc')); showToast('কোথায় যাবে একটি জায়গা বেছে নাও 📍'); return; }
    goToWizardStep(3);
  };
  $('prevStep3').onclick = () => goToWizardStep(2);
  $('nextStep3').onclick = () => {
    const foods = [...$('cFood').querySelectorAll('.on')].map(x => x.textContent);
    if ($('oFood').value.trim()) foods.push($('oFood').value.trim());
    if (!foods.length) { shakeEl($('cFood')); showToast('কমপক্ষে একটি খাবার বেছে নাও 🍽️'); return; }
    goToWizardStep(4);
  };
  $('prevStep4').onclick = () => goToWizardStep(3);

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  $('dDate').value = getLocalDateString(tomorrow);
  $('dDate').min = getLocalDateString(new Date());

  function chips(id, list, multi) {
    const box = $(id);
    list.forEach(t => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t;
      b.onclick = () => {
        haptic(15);
        if (!multi) box.querySelectorAll('.chip').forEach(x => x !== b && x.classList.remove('on'));
        b.classList.toggle('on');
      };
      box.appendChild(b);
    });
  }
  chips('cLoc', ['☕ ক্যাফে', '🌳 পার্ক', '🌊 নদীর পাড়', '🍽️ রেস্টুরেন্ট', '🎬 সিনেমা হল', '🛍️ শপিং মল'], false);
  chips('cFood', ['🍛 বিরিয়ানি', '🍗 কাচ্চি', '🍕 পিৎজা', '🍔 বার্গার', '🥟 চটপটি/ফুচকা', '🍦 আইসক্রিম', '☕ কফি', '🍰 কেক'], true);
  chips('cGift', ['🌹 লাল গোলাপ', '🍫 ডার্ক চকলেট', '🧸 টেডি বিয়ার', '📚 গল্পের বই', '💍 রিং/চুড়ি', '🌸 বেলি ফুলের মালা', '⌚ ঘড়ি', '🤫 সারপ্রাইজ থাকুক'], true);
  chips('cDress', ['🖤 কালো ম্যাচিং', '❤️ লাল রোমান্টিক', '🤍 সাদা স্নিগ্ধ', '💙 নীল আকাশী', '🌸 গোলাপি ম্যাচিং', '🥻 পাঞ্জাবি ও শাড়ি', '✨ ক্যাজুয়াল যেকোনো'], false);

  const times = [
    ['🌅 ভোরের আলোয়', 'সূর্য ওঠার আগে', '06:00'],
    ['☀️ সকালের রোদে', 'নরম রোদ আর চা', '09:30'],
    ['🌤️ দুপুরের ছায়ায়', 'লম্বা আড্ডা', '13:00'],
    ['☕ বিকেলের চায়ে', 'মিষ্টি বিকেল', '16:30'],
    ['🌇 গোধূলির আলোয়', 'গোলাপি আকাশ', '18:00'],
    ['🌙 সন্ধ্যার মায়ায়', 'আলো-আঁধারি', '19:30'],
    ['✨ তারাদের নিচে', 'রাতের আকাশ', '21:00']
  ];
  let tSel = null;
  times.forEach((t, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip t' + (idx === 3 ? ' on' : '');
    b.append(t[0]);
    const s = document.createElement('small');
    s.textContent = t[1];
    b.appendChild(s);
    if (idx === 3) { tSel = t; $('dTime').value = t[2]; }
    b.onclick = () => {
      haptic(15);
      const was = b.classList.contains('on');
      $('cTime').querySelectorAll('.chip').forEach(x => x.classList.remove('on'));
      if (!was) { b.classList.add('on'); tSel = t; $('dTime').value = t[2]; } else { tSel = null; $('dTime').value = ''; }
    };
    $('cTime').appendChild(b);
  });
  $('dTime').oninput = () => { tSel = null; $('cTime').querySelectorAll('.chip').forEach(x => x.classList.remove('on')); };

  // ---------- Date Invitation Card Canvas ----------
  async function drawDateCard({ toName, fromName, question, when, loc, foods, gifts, dress, replyNote, score }) {
    await ensureFontsReady();
    const canvas = $('cardCanvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pal = canvasPalettes[currentTheme] || canvasPalettes.pink;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, pal.grad[0]);
    grad.addColorStop(0.5, pal.grad[1]);
    grad.addColorStop(1, pal.grad[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 15;
    ctx.fillStyle = pal.card;
    ctx.beginPath();
    ctx.roundRect(46, 46, W - 92, H - 92, 36);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.roundRect(68, 68, W - 136, H - 136, 26);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.font = '60px sans-serif';
    ctx.fillText('💌', W / 2, 148);

    ctx.fillStyle = pal.accent;
    ctx.font = '700 34px "Hind Siliguri", sans-serif';
    ctx.fillText('Zuu Wish • ডেট ইনভাইটেশন 💖', W / 2, 205);

    const coupleText = (fromName ? fromName + ' ❤️ ' : '') + toName + ' (' + toBnDigits(score || 98) + '% ম্যাচ)';
    ctx.fillStyle = pal.chip;
    ctx.beginPath();
    ctx.roundRect(100, 228, W - 200, 56, 28);
    ctx.fill();
    ctx.fillStyle = pal.accent;
    ctx.font = '700 24px "Hind Siliguri", sans-serif';
    ctx.fillText(coupleText, W / 2, 264);

    ctx.fillStyle = pal.mute;
    ctx.font = '600 21px "Hind Siliguri", sans-serif';
    ctx.fillText('“' + question + '” — Yes! 🥳', W / 2, 322);

    ctx.fillStyle = pal.soft;
    ctx.beginPath();
    ctx.roundRect(92, 348, W - 184, 560, 24);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = pal.ink;
    ctx.font = '600 22px "Hind Siliguri", sans-serif';
    let curY = 398;
    const maxW = W - 230;
    const maxBodyY = 890;

    curY = wrapText(ctx, '📅 তারিখ ও সময়: ' + when, 118, curY, maxW, 34, maxBodyY) + 12;
    curY = wrapText(ctx, '📍 স্থান: ' + loc, 118, curY, maxW, 34, maxBodyY) + 12;
    curY = wrapText(ctx, '🍽️ খাবার: ' + foods.join(', '), 118, curY, maxW, 34, maxBodyY) + 12;
    if (gifts && gifts.length) curY = wrapText(ctx, '🎁 গিফট: ' + gifts.join(', '), 118, curY, maxW, 34, maxBodyY) + 12;
    if (dress) curY = wrapText(ctx, '👗 ড্রেস কোড: ' + dress, 118, curY, maxW, 34, maxBodyY) + 12;
    if (replyNote) {
      ctx.fillStyle = pal.accent;
      wrapText(ctx, '✍️ প্রিয়জনের বার্তা: “' + replyNote + '”', 118, curY, maxW, 34, maxBodyY);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = pal.mute;
    ctx.font = '600 20px "Hind Siliguri", sans-serif';
    ctx.fillText('❤️ hellojubayer.vercel.app • Zuu Wish', W / 2, 965);
  }

  $('dlCard').onclick = () => {
    haptic(20);
    const link = document.createElement('a');
    link.download = 'zuu-wish-date-' + (to || 'card') + '.png';
    link.href = $('cardCanvas').toDataURL('image/png');
    link.click();
    showToast('ডেট কার্ড ডাউনলোড হয়েছে 📸');
  };

  let msgText = '';
  let lastProposalPatch = null;
  $('dGo').onclick = () => {
    const date = $('dDate').value, time = $('dTime').value;
    const loc = $('oLoc').value.trim() || [...$('cLoc').querySelectorAll('.on')].map(x => x.textContent).join(', ');
    const foods = [...$('cFood').querySelectorAll('.on')].map(x => x.textContent);
    if ($('oFood').value.trim()) foods.push($('oFood').value.trim());
    const gifts = [...$('cGift').querySelectorAll('.on')].map(x => x.textContent);
    if ($('oGift').value.trim()) gifts.push($('oGift').value.trim());
    const dress = $('oDress').value.trim() || [...$('cDress').querySelectorAll('.on')].map(x => x.textContent).join(', ');
    const replyNote = $('oReply').value.trim().slice(0, 240);

    if (!date || !time || !loc || !foods.length) {
      showToast('সবগুলো ধাপ পূরণ করো 🥺');
      return;
    }
    const dt = new Date(date + 'T' + time);
    const when = dt.toLocaleDateString('bn-BD', { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + (tSel ? tSel[0] + ' ' : '') + '(' + dt.toLocaleTimeString('bn-BD', { hour: 'numeric', minute: '2-digit' }) + ')';

    $('sum').innerHTML = '';
    const rows = [['📅', when], ['📍', loc], ['🍽️', foods.join(', ')]];
    if (gifts.length) rows.push(['🎁', gifts.join(', ')]);
    if (dress) rows.push(['👗', dress]);
    if (replyNote) rows.push(['✍️', '“' + replyNote + '”']);
    rows.forEach(r => {
      const x = document.createElement('div');
      x.textContent = r[0] + ' ' + r[1];
      $('sum').appendChild(x);
    });

    msgText = to + ' রাজি হয়েছে! 💖\n💬 ' + askQuestion + '\n📅 ' + when + '\n📍 ' + loc + '\n🍽️ ' + foods.join(', ') +
      (gifts.length ? '\n🎁 গিফট: ' + gifts.join(', ') : '') +
      (dress ? '\n👗 পোশাক: ' + dress : '') +
      (replyNote ? '\n✍️ বার্তা: “' + replyNote + '”' : '');

    $('send').textContent = wa ? (from || 'তাকে') + '-কে WhatsApp-এ জানিয়ে দাও 💌' : 'ডেটের তথ্য কপি/শেয়ার করো 💌';
    $('sendNote').textContent = wa ? 'বাটনে চাপলে WhatsApp-এ মেসেজ রেডি হয়ে যাবে।' : '';

    startDoneCountdown(date, time);
    drawDateCard({ toName: to, fromName: from, question: askQuestion, when, loc, foods, gifts, dress, replyNote, score: matchScore });

    lastProposalPatch = {
      to_name: to, from_name: from, whatsapp: wa, question: askQuestion,
      status: 'confirmed', no_dodges: totalDodges,
      date_day: date, date_time: time, time_slot: tSel ? tSel[0] : '',
      when_formatted: when, location: loc, foods, gifts, dress_code: dress,
      reply_note: replyNote, summary_text: msgText
    };
    if (pid) cloudUpdateWish(pid, lastProposalPatch, loadedRecord);

    $('replayProposalBtn').hidden = true;
    show('done'); burst(); playCelebrationChime(); haptic([40, 60, 40]);
    showToast('দারুণ! ডেট কনফার্ম হয়েছে 🥳');
  };

  $('sendReplySync').onclick = async () => {
    if (!pid || !lastProposalPatch) return;
    const syncUrl = buildReplySyncUrl(location.href, pid, lastProposalPatch);
    try {
      await navigator.clipboard.writeText(syncUrl);
      showToast('রিপোর্ট সিঙ্ক লিংক কপি হয়েছে! 🔗');
    } catch (e) { showToast('কপি করা যায়নি'); }
  };

  $('send').onclick = async () => {
    haptic(20);
    if (wa) { window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msgText), '_blank', 'noopener'); return; }
    try { if (navigator.share) { await navigator.share({ text: msgText }); return; } } catch (e) {}
    try {
      await navigator.clipboard.writeText(msgText);
      $('sendNote').textContent = 'কপি হয়েছে ✅ এবার তাকে পাঠিয়ে দাও!';
      showToast('কপি হয়েছে ✅');
    } catch (e) {
      $('sendNote').textContent = 'ওপরের তথ্যটা তাকে জানিয়ে দাও 💖';
    }
  };

  init();
})();
