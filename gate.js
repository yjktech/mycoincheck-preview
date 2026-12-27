(() => {
  // Keep the decrypted guide and the archive key in memory only.
  const LANG_KEY = 'mycoincheck-landing-lang';

  const COPY = {
    ko: {
      brandSub: '비공개 프리뷰',
      title: 'MyCoincheck 다운로드',
      desc: '공유받은 암호를 입력하면 앱 다운로드와 설치 안내를 볼 수 있습니다.',
      pwLabel: '액세스 패스워드',
      pwPlaceholder: '패스워드 입력',
      pwToggleAria: '패스워드 표시 전환',
      submit: '열기',
      unlocking: '복호화 중...',
      errWrong: '패스워드가 올바르지 않습니다. 다시 확인해 주세요.',
      errFetch: '암호화된 페이로드(./payload.enc.json)를 불러오지 못했습니다.',
      errCrypto: '이 브라우저는 Web Crypto API를 지원하지 않습니다. 최신 브라우저에서 열어주세요.'
    },
    ja: {
      brandSub: '非公開プレビュー',
      title: 'アプリのダウンロード',
      desc: '共有されたパスワードを入力すると、アプリのダウンロードとインストール手順を確認できます。',
      pwLabel: 'アクセスパスワード',
      pwPlaceholder: 'パスワードを入力',
      pwToggleAria: 'パスワード表示を切替',
      submit: '開く',
      unlocking: '復号中...',
      errWrong: 'パスワードが正しくありません。もう一度ご確認ください。',
      errFetch: '暗号化データ(./payload.enc.json)の読み込みに失敗しました。',
      errCrypto: 'このブラウザは Web Crypto API に未対応です。最新のブラウザで開いてください。'
    }
  };

  function detectLang() {
    try {
      const q = new URLSearchParams(window.location.search).get('lang');
      if (q === 'ja' || q === 'ko') return q;
    } catch {}
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'ja' || saved === 'ko') return saved;
    } catch {}
    return 'ja';
  }

  let lang = detectLang();
  let busy = false;
  let injectedStyleEl = null;
  let lastErrorKey = null;

  const $ = id => document.getElementById(id);

  function applyLang(nextLang) {
    lang = nextLang === 'ja' ? 'ja' : 'ko';
    document.documentElement.lang = lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch {}
    const c = COPY[lang];
    for (const btn of document.querySelectorAll('#gate-shell .lang-btn')) {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    $('gate-brand-sub').textContent = c.brandSub;
    $('gate-title').textContent = c.title;
    $('gate-desc').textContent = c.desc;
    $('gate-pw-label').textContent = c.pwLabel;
    $('gate-password').placeholder = c.pwPlaceholder;
    $('gate-pw-toggle').setAttribute('aria-label', c.pwToggleAria);
    $('gate-submit').textContent = busy ? c.unlocking : c.submit;
    if (lastErrorKey && !$('gate-error').hidden) {
      $('gate-error').textContent = c[lastErrorKey];
    }
  }

  function showError(key) {
    lastErrorKey = key;
    const el = $('gate-error');
    el.textContent = COPY[lang][key] || key;
    el.hidden = false;
  }

  function clearError() {
    lastErrorKey = null;
    const el = $('gate-error');
    el.textContent = '';
    el.hidden = true;
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function decryptPayload(password, envelope) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('NO_CRYPTO');
    }
    const enc = new TextEncoder();
    const salt = b64ToBytes(envelope.salt);
    const iv = b64ToBytes(envelope.iv);
    const ciphertext = b64ToBytes(envelope.ciphertext);
    const iterations = Number(envelope.iterations) || 210000;

    const baseKey = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    const aesKey = await window.crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    const plainBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext
    );
    const jsonText = new TextDecoder().decode(plainBuffer);
    return JSON.parse(jsonText);
  }

  function bindDownloads(root, archive, signal) {
    let pending = false;
    const status = $('download-status');
    const messages = {
      ja: ['ダウンロード中…', 'ZIP ファイルの保存を開始しました。', 'ダウンロードに失敗しました。もう一度お試しください。'],
      ko: ['다운로드 중…', 'ZIP 파일 저장을 요청했습니다.', '다운로드에 실패했습니다. 다시 시도해 주세요.']
    };
    const report = index => {
      status.hidden = false;
      status.textContent = messages[document.documentElement.lang][index];
    };
    async function download(event) {
      event.preventDefault();
      if (pending) return;
      pending = true;
      report(0);
      status.scrollIntoView({ block: 'center' });
      try {
        const res = await fetch('./app.enc?v=' + archive.sha256, { signal });
        if (!res.ok) throw new Error('Download failed');
        const key = await crypto.subtle.importKey('raw', b64ToBytes(archive.key), 'AES-GCM', false, ['decrypt']);
        const data = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: b64ToBytes(archive.iv) }, key, await res.arrayBuffer()
        );
        if (signal.aborted) return;
        const url = URL.createObjectURL(new Blob([data], { type: 'application/zip' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = archive.name;
        root.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        report(1);
      } catch {
        if (!signal.aborted) {
          report(2);
          status.scrollIntoView({ block: 'center' });
        }
      } finally {
        pending = false;
      }
    }
    for (const link of root.querySelectorAll('a[href="#download"]')) {
      link.addEventListener('click', download, { signal });
    }
  }

  function mountBundle(bundle) {
    const downloads = new AbortController();
    document.body.classList.remove('is-locked');
    document.body.classList.add('is-unlocked');
    $('gate-shell').hidden = true;

    if (injectedStyleEl) injectedStyleEl.remove();
    injectedStyleEl = document.createElement('style');
    injectedStyleEl.id = 'landing-decrypted-style';
    injectedStyleEl.textContent = bundle.css || '';
    document.head.appendChild(injectedStyleEl);

    const root = $('unlocked-root');
    root.innerHTML = bundle.html || '';
    root.hidden = false;

    window.__MYCC_ASSETS__ = bundle.assets || {};
    window.__MYCC_IS_PUBLIC__ = false;
    window.__MYCC_LOCK__ = () => {
      downloads.abort();
      delete window.__MYCC_ASSETS__;
      delete window.__MYCC_LOCK__;
      if (injectedStyleEl) {
        injectedStyleEl.remove();
        injectedStyleEl = null;
      }
      root.innerHTML = '';
      root.hidden = true;
      $('gate-shell').hidden = false;
      $('gate-password').value = '';
      clearError();
      document.body.classList.remove('is-unlocked');
      document.body.classList.add('is-locked');
      applyLang(detectLang());
      window.scrollTo(0, 0);
      $('gate-password').focus();
    };

    try {
      const boot = new Function(bundle.js || '');
      boot();
      if (bundle.download) bindDownloads(root, bundle.download, downloads.signal);
    } catch {
      window.__MYCC_LOCK__();
      showError('errWrong');
    }
  }

  $('gate-pw-toggle').addEventListener('click', () => {
    const input = $('gate-password');
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    $('gate-pw-toggle').setAttribute('aria-pressed', String(!showing));
  });

  for (const btn of document.querySelectorAll('#gate-shell .lang-btn')) {
    btn.addEventListener('click', () => applyLang(btn.dataset.lang));
  }

  $('gate-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const password = $('gate-password').value;
    if (!password) {
      showError('errWrong');
      return;
    }

    busy = true;
    clearError();
    $('gate-submit').disabled = true;
    $('gate-submit').textContent = COPY[lang].unlocking;

    try {
      const res = await fetch('./payload.enc.json', { cache: 'no-store' });
      if (!res.ok) {
        showError('errFetch');
        return;
      }
      const envelope = await res.json();
      let bundle;
      try {
        bundle = await decryptPayload(password, envelope);
      } catch (err) {
        showError(err && err.message === 'NO_CRYPTO' ? 'errCrypto' : 'errWrong');
        return;
      }
      $('gate-password').value = '';
      $('gate-password').type = 'password';
      $('gate-pw-toggle').setAttribute('aria-pressed', 'false');
      mountBundle(bundle);
    } catch {
      showError('errFetch');
    } finally {
      busy = false;
      $('gate-submit').disabled = false;
      $('gate-submit').textContent = COPY[lang].submit;
    }
  });

  applyLang(lang);
  window.addEventListener('pagehide', () => window.__MYCC_LOCK__?.());
})();
