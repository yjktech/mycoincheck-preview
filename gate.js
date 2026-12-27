(() => {
  const SESSION_KEY = 'mycoincheck-preview-bundle-v1';
  const LANG_KEY = 'mycoincheck-landing-lang';

  const COPY = {
    ko: {
      brandSub: '비공개 프리뷰',
      title: '비공개 프리뷰 액세스',
      desc: '안내 페이지와 설치 가이드는 공유받은 액세스 패스워드를 입력해야 브라우저에서 복호화되어 표시됩니다.',
      pwLabel: '액세스 패스워드',
      pwPlaceholder: '패스워드 입력',
      pwToggleAria: '패스워드 표시 전환',
      submit: 'ACCESS',
      unlocking: '복호화 중...',
      errWrong: '패스워드가 올바르지 않습니다. 다시 확인해 주세요.',
      errFetch: '암호화된 페이로드(./payload.enc.json)를 불러오지 못했습니다.',
      errCrypto: '이 브라우저는 Web Crypto API를 지원하지 않습니다. 최신 브라우저에서 열어주세요.'
    },
    ja: {
      brandSub: '非公開プレビュー',
      title: '非公開プレビューアクセス',
      desc: '案内ページと導入ガイドは、共有されたアクセスパスワードを入力するとブラウザ内で復号されて表示されます。',
      pwLabel: 'アクセスパスワード',
      pwPlaceholder: 'パスワードを入力',
      pwToggleAria: 'パスワード表示を切替',
      submit: 'ACCESS',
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
    return 'ko';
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

  function mountBundle(bundle) {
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
      try { sessionStorage.removeItem(SESSION_KEY); } catch {}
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
      try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(bundle));
      } catch {}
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

  try {
    const cached = sessionStorage.getItem(SESSION_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.html && parsed.js) {
        mountBundle(parsed);
        return;
      }
    }
  } catch {}
})();
