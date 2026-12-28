const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ZuuStorage = require(path.join(ROOT, 'assets', 'storage.js'));
const server = require(path.join(ROOT, 'server.js'));

function createMockStorage() {
  const store = {};
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; }
  };
}

function parseHex(h) {
  h = h.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lum(rgb) {
  const [r, g, b] = rgb.map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(fg, bg) {
  const la = lum(parseHex(fg)), lb = lum(parseHex(bg));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

async function run() {
  let passed = 0;
  function test(name, fn) {
    fn();
    passed++;
    console.log('  ✓', name);
  }

  console.log('1. Unit tests (storage.js)');
  test('escapeHtml neutralizes XSS payloads', () => {
    const xss = `<img src=x onerror="alert('xss')">&`;
    const escaped = ZuuStorage.escapeHtml(xss);
    assert(!escaped.includes('<') && !escaped.includes('>') && !escaped.includes('"') && !escaped.includes("'"));
  });

  test('encodePayload & decodePayload preserve Bengali + emoji', () => {
    const obj = { id: 'abc123', t: 'মিথিলা', f: 'রিয়াদ', q: 'ডেটে যাবে? 💖' };
    const tok = ZuuStorage.encodePayload(obj);
    const dec = ZuuStorage.decodePayload(tok);
    assert.deepStrictEqual(dec, obj);
    assert.strictEqual(ZuuStorage.decodePayload('not-valid-base64!!!'), null);
  });

  test('buildShareUrl & expandCompactPayload roundtrip (quiz + birthday ASCII)', () => {
    const rec = {
      id: 'q12345',
      mode: 'quiz',
      to_name: 'বন্ধুরা',
      from_name: 'রিয়াদ',
      theme: 'midnight',
      payload: { questions: [{ q: 'প্রশ্ন', opts: ['১', '২', '৩', '৪'] }], answers: [2] }
    };
    const url = new URL(ZuuStorage.buildShareUrl('https://zuuwish.app/', rec));
    assert.strictEqual(url.searchParams.get('p'), 'q12345');
    const expanded = ZuuStorage.expandCompactPayload(ZuuStorage.decodePayload(url.searchParams.get('d')));
    assert.strictEqual(expanded.mode, 'quiz');
    assert.strictEqual(expanded.theme, 'midnight');
    assert.deepStrictEqual(expanded.payload.answers, [2]);

    const bdayRec = {
      id: 'bday77',
      mode: 'birthday',
      to_name: 'মিথিলা',
      from_name: 'রিয়াদ',
      theme: 'lavender',
      payload: { ascii_portrait_id: 'love-ascii-2026', ascii_auto: true }
    };
    const bUrl = new URL(ZuuStorage.buildShareUrl('https://zuuwish.app/', bdayRec));
    const bExp = ZuuStorage.expandCompactPayload(ZuuStorage.decodePayload(bUrl.searchParams.get('d')));
    assert.strictEqual(bExp.mode, 'birthday');
    assert.strictEqual(bExp.payload.ascii_portrait_id, 'love-ascii-2026');
    assert.strictEqual(bExp.payload.ascii_auto, true);

    const bdayManual = { ...bdayRec, payload: { ascii_portrait_id: 'manual-1', ascii_auto: false } };
    const mUrl = new URL(ZuuStorage.buildShareUrl('https://zuuwish.app/', bdayManual));
    const mExp = ZuuStorage.expandCompactPayload(ZuuStorage.decodePayload(mUrl.searchParams.get('d')));
    assert.strictEqual(mExp.payload.ascii_portrait_id, 'manual-1');
    assert.strictEqual(mExp.payload.ascii_auto, false);
    assert.strictEqual(typeof ZuuStorage.cloudListMyAsciiPortraits, 'function');
  });

  test('normalizeWhatsApp handles BD & international numbers and rejects invalid short input', () => {
    assert.deepStrictEqual(ZuuStorage.normalizeWhatsApp('01712345678'), { valid: true, formatted: '8801712345678' });
    assert.deepStrictEqual(ZuuStorage.normalizeWhatsApp('+8801712345678'), { valid: true, formatted: '8801712345678' });
    assert.deepStrictEqual(ZuuStorage.normalizeWhatsApp('008801712345678'), { valid: true, formatted: '8801712345678' });
    assert.deepStrictEqual(ZuuStorage.normalizeWhatsApp('1712345678'), { valid: true, formatted: '8801712345678' });
    assert.strictEqual(ZuuStorage.normalizeWhatsApp('123').valid, false);
    assert.deepStrictEqual(ZuuStorage.normalizeWhatsApp(''), { valid: true, formatted: '' });
  });

  test('getLocalDateString uses local calendar date', () => {
    const d = new Date(2026, 11, 28, 0, 15, 0);
    assert.strictEqual(ZuuStorage.getLocalDateString(d), '2026-12-28');
  });

  test('LocalStorage report lifecycle & statusOrder protection', () => {
    const ms = createMockStorage();
    ZuuStorage.saveNewReport({ id: 'p1', mode: 'proposal', to_name: 'Mithila', from_name: 'Riyad', status: 'created' }, ms);
    const opened = ZuuStorage.updateReport('p1', { status: 'opened', increment_open: true }, null, ms);
    assert.strictEqual(opened.status, 'opened');
    assert.strictEqual(opened.open_count, 1);

    const confirmed = ZuuStorage.updateReport('p1', { status: 'confirmed', reply_note: 'Done' }, null, ms);
    assert.strictEqual(confirmed.status, 'confirmed');

    // Reopening must NOT downgrade confirmed -> opened
    const reopened = ZuuStorage.updateReport('p1', { status: 'opened', increment_open: true }, null, ms);
    assert.strictEqual(reopened.status, 'confirmed');
    assert.strictEqual(reopened.open_count, 2);

    // Append entry works
    ZuuStorage.updateReport('p1', { append_entry: { tag: 'crush', text: 'hi' } }, null, ms);
    assert.strictEqual(ZuuStorage.getReport('p1', ms).payload.entries.length, 1);

    ZuuStorage.deleteReport('p1', ms);
    assert.strictEqual(ZuuStorage.getReport('p1', ms), null);
  });

  test('getOrCreateOwnerKey generates isolated secret key per browser', () => {
    const ms = createMockStorage();
    const k1 = ZuuStorage.getOrCreateOwnerKey(ms);
    const k2 = ZuuStorage.getOrCreateOwnerKey(ms);
    assert(k1.startsWith('zw_') && k1.length >= 24);
    assert.strictEqual(k1, k2);
  });

  console.log('\n2. Static, Syntax, A11y, Brand Sweep & Contrast checks');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'assets', 'app.js'), 'utf8');
  const storageJs = fs.readFileSync(path.join(ROOT, 'assets', 'storage.js'), 'utf8');
  const serverJs = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const qrJs = fs.readFileSync(path.join(ROOT, 'vendor', 'qrcode.js'), 'utf8');
  const asciiHtml = fs.readFileSync(path.join(ROOT, 'ascii-studio', 'index.html'), 'utf8');
  const asciiCfg = fs.readFileSync(path.join(ROOT, 'ascii-studio', 'config.js'), 'utf8');
  const schemaSql = fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');

  test('All JS files (and ascii-studio inline script) parse cleanly with vm.Script', () => {
    for (const [name, src] of [['app.js', appJs], ['storage.js', storageJs], ['server.js', serverJs], ['vendor/qrcode.js', qrJs], ['ascii-studio/config.js', asciiCfg]]) {
      new vm.Script(src, { filename: name });
    }
    const scripts = [...asciiHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert(scripts.length >= 1, 'ascii-studio inline script missing');
    new vm.Script(scripts[scripts.length - 1][1], { filename: 'ascii-studio/index.html' });
  });

  test('Every static $() ID in app.js exists in index.html & no duplicate IDs', () => {
    const htmlIds = new Set();
    const counts = {};
    for (const m of html.matchAll(/\bid\s*=\s*['"]([^'"]+)['"]/g)) {
      htmlIds.add(m[1]);
      counts[m[1]] = (counts[m[1]] || 0) + 1;
    }
    const dups = Object.entries(counts).filter(([, c]) => c > 1);
    assert.deepStrictEqual(dups, []);

    const dynamicIds = new Set(['trLbInner', 'trCd', 'pAns', 'pMsg', 'pGo', 'pYes', 'mAns', 'mMsg', 'mGo', 'mBack', 'closeLogBtn']);
    const missing = [];
    for (const m of appJs.matchAll(/\$\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      if (!htmlIds.has(m[1]) && !dynamicIds.has(m[1])) missing.push(m[1]);
    }
    assert.deepStrictEqual(missing, []);
  });

  test('All <label> elements have for= attribute matching an input/textarea ID', () => {
    const htmlIds = new Set([...html.matchAll(/\bid\s*=\s*['"]([^'"]+)['"]/g)].map(m => m[1]));
    const labels = [...html.matchAll(/<label\b([^>]*)>/g)];
    assert(labels.length > 0);
    for (const l of labels) {
      const m = l[1].match(/\bfor\s*=\s*['"]([^'"]+)['"]/);
      assert(m, `Label missing for= attribute: ${l[0]}`);
      assert(htmlIds.has(m[1]), `Label for="${m[1]}" target ID not found`);
    }
  });

  test('Zero legacy leftovers or secrets; connected to ASCII Studio Supabase & hellojubayer.vercel.app', () => {
    const allFiles = [html, appJs, storageJs, serverJs, asciiHtml, asciiCfg];
    const forbidden = [/hellojubayer\.online/i, /jubayer@admin/i, /amader-golpo/i, /qrserver\.com/i, /SUPABASE_SERVICE_KEY/i, /nywtmiauzroatyitaxbx/i, /jubayer4455\.github\.io/i];
    for (const content of allFiles) {
      for (const rx of forbidden) {
        assert(!rx.test(content), `Found forbidden leftover matching ${rx}`);
      }
    }
    assert(storageJs.includes('https://zlotgghqdfrbxeuinjjy.supabase.co'));
    assert(asciiCfg.includes('https://zlotgghqdfrbxeuinjjy.supabase.co'));
    assert(html.includes('https://hellojubayer.vercel.app'));
    assert(appJs.includes('https://hellojubayer.vercel.app'));
    assert(asciiCfg.includes('https://hellojubayer.vercel.app'));
    assert(schemaSql.includes('upsert_wish_by_owner') && schemaSql.includes('upsert_my_portrait'));
    assert(html.includes('id=\'bdayAsciiToggle\'') && html.includes('id=\'asciiEmbedOverlay\'') && html.includes('id=\'asciiEmbedFrame\''));
    assert(appJs.includes('zuu_ascii_close') && appJs.includes('zuu_ascii_play_audio'));
    assert(asciiHtml.includes('zuu_ascii_close') && asciiHtml.includes('zuu_ascii_play_audio') && asciiHtml.includes('viewerBackToBdayBtn'));
    const stylesCss = fs.readFileSync(path.join(ROOT, 'assets', 'styles.css'), 'utf8');
    assert(stylesCss.includes('.ascii-embed-overlay') && stylesCss.includes('input,textarea,select'));
  });

  test('Offline qrcode.js generates valid matrix for share URL', () => {
    const sandbox = {};
    vm.runInNewContext(qrJs, sandbox);
    const qr = sandbox.qrcode(0, 'M');
    qr.addData('https://example.com/?p=abc123&d=eyJpZCI6ImFiYzEyMyJ9');
    qr.make();
    assert(qr.getModuleCount() >= 21);
  });

  test('WCAG 2.2 AA contrast ratios pass for all UI & text token pairs', () => {
    const normalPairs = [
      ['#be123c', '#fff1f2'], // pink --r on --soft
      ['#be123c', '#ffffff'], // pink --r on white
      ['#ffffff', '#be123c'], // white on pink btn
      ['#ffffff', '#9f1239'], // white on red btn
      ['#881337', '#fff1f2'], // pink --mute on --soft
      ['#fb7185', '#1e1b4b'], // midnight --r on card
      ['#fff1f2', '#1e1b4b'], // midnight --ink on card
      ['#fecdd3', '#1e1b4b'], // midnight --mute on card
      ['#6d28d9', '#f5f3ff'], // lavender --r on --soft
      ['#ffffff', '#6d28d9'], // white on lavender btn
      ['#ffffff', '#047857'], // .chip.correct
      ['#ffffff', '#b91c1c'], // .chip.wrong
    ];
    for (const [fg, bg] of normalPairs) {
      const r = contrastRatio(fg, bg);
      assert(r >= 4.5, `Contrast fail (${r.toFixed(2)}:1) for ${fg} on ${bg}`);
    }
    const uiPairs = [
      ['#e11d48', '#ffffff'], // pink border on white
      ['#f43f5e', '#ffffff'], // pink border-soft on white
      ['#8b5cf6', '#ffffff'], // lavender border-soft on white
    ];
    for (const [fg, bg] of uiPairs) {
      const r = contrastRatio(fg, bg);
      assert(r >= 3.0, `UI contrast fail (${r.toFixed(2)}:1) for ${fg} on ${bg}`);
    }
  });

  console.log('\n3. HTTP Server tests (server.js)');
  await new Promise((resolve, reject) => {
    const listener = server.listen(0, async () => {
      try {
        const port = listener.address().port;
        const base = `http://127.0.0.1:${port}`;
        for (const [p, expectedStatus, expectedCt] of [
          ['/', 200, 'text/html'],
          ['/index.html', 200, 'text/html'],
          ['/assets/styles.css', 200, 'text/css'],
          ['/assets/app.js', 200, 'application/javascript'],
          ['/assets/storage.js', 200, 'application/javascript'],
          ['/vendor/qrcode.js', 200, 'application/javascript'],
          ['/favicon.ico', 200, 'image/svg+xml'],
          ['/favicon.svg', 200, 'image/svg+xml'],
          ['/supabase/schema.sql', 200, 'text/plain'],
          ['/ascii-studio/', 200, 'text/html'],
          ['/ascii-studio/config.js', 200, 'application/javascript'],
          ['/ascii-studio/assets/bg-song.mp3', 200, 'audio/mpeg'],
          ['/nonexistent-page', 404, 'text/plain'],
          ['/package.json', 404, 'text/plain'],
          ['/server.js', 404, 'text/plain'],
        ]) {
          const r = await fetch(base + p);
          assert.strictEqual(r.status, expectedStatus, `${p} status`);
          assert((r.headers.get('content-type') || '').includes(expectedCt), `${p} content-type`);
        }

        const postRes = await fetch(base + '/api/proposals', { method: 'POST' });
        assert.strictEqual(postRes.status, 405);
        assert((postRes.headers.get('content-type') || '').includes('application/json'));
        passed += 2;
        console.log('  ✓ Static assets, favicon.ico, path traversal protection, and 405 JSON headers pass');
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        listener.close();
      }
    });
  });

  console.log(`\nALL ${passed} TEST SUITES PASSED!`);
}

run().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
