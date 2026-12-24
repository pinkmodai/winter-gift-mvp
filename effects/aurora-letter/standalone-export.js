(() => {
  const API = (window.__SHARE_API__ || '/api/gift').replace(/\/$/, '');
  const ASSET_BASE = new URL('./', location.href);
  const MARK = 'data-standalone-export';
  let busy = false;

  function findGiftInput() {
    const inputs = Array.from(document.querySelectorAll('input'));
    return inputs.find((el) => /[?&]gift=/.test(el.value || '') && el.type !== 'file');
  }

  function addButton() {
    const input = findGiftInput();
    if (!input) return;
    const box = input.closest('.share-result') || input.parentElement;
    if (!box || box.querySelector('[' + MARK + ']')) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.setAttribute(MARK, '1');
    button.textContent = '下载单页 HTML';
    button.style.cssText = 'flex:1 1 100%;margin-top:2px;';
    button.addEventListener('click', () => exportGift(input.value, button));
    box.appendChild(button);
  }

  function getId(url) {
    try {
      return new URL(url, location.href).searchParams.get('gift') || '';
    } catch {
      const m = String(url).match(/[?&]gift=([^&#]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    }
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('读取祝福失败：' + res.status);
    return res.json();
  }

  async function fetchText(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('读取资源失败：' + res.status);
    return res.text();
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function safeName(s) {
    return String(s || '朋友').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 28) || '朋友';
  }

  async function buildHtml(gift) {
    const id = gift.__id;
    const [css, bundle, font1, font2] = await Promise.all([
      fetchText(new URL('assets/index-auIkoduB.css', ASSET_BASE)),
      fetchText(new URL('assets/standalone.js', ASSET_BASE)),
      fetch(new URL('fonts/cormorant.woff2', ASSET_BASE)).then((r) => r.arrayBuffer()),
      fetch(new URL('fonts/cormorant-italic.woff2', ASSET_BASE)).then((r) => r.arrayBuffer())
    ]);

    let audioB64 = '';
    let audioType = gift.audioType || 'audio/mpeg';
    if (gift.hasAudio) {
      const res = await fetch(`${API}?id=${encodeURIComponent(id)}&audio=1`, { cache: 'no-store' });
      if (res.ok) {
        audioType = res.headers.get('content-type') || audioType;
        audioB64 = bytesToBase64(new Uint8Array(await res.arrayBuffer()));
      }
    }
    gift.hasAudio = Boolean(audioB64);

    let finalCss = css
      .replace('url(../fonts/cormorant.woff2)', 'url(data:font/woff2;base64,' + bytesToBase64(new Uint8Array(font1)) + ')')
      .replace('url(../fonts/cormorant-italic.woff2)', 'url(data:font/woff2;base64,' + bytesToBase64(new Uint8Array(font2)) + ')');

    finalCss += `
/* 单页分享：去掉编辑/手势/底部提示等入口，避免在本地文件里点不到资源 */
.dock,.help-button,.quick-hints,.footer,.status,.brand{display:none!important}
body{overflow-x:hidden}
.hero-copy{width:auto!important;max-width:calc(100vw - 28px)!important}
.hero h1{white-space:normal!important}
.hero-wish{white-space:normal!important;width:auto!important}
`;

    const giftJson = JSON.stringify(gift).replace(/</g, '\\u003c');
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#061420">
<title>来自${escapeHtml(gift.name)}的圣诞祝福</title>
<style>${finalCss}</style>
</head>
<body>
<div id="root"></div>
<script>
window.__EMBEDDED_GIFT__ = ${giftJson};
window.__EMBEDDED_AUDIO__ = ${JSON.stringify(audioB64)};
window.__EMBEDDED_AUDIO_TYPE__ = ${JSON.stringify(audioType)};
(function(){
  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function(input, init){
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/gift') !== -1) {
      if (url.indexOf('audio=1') !== -1) {
        if (!window.__EMBEDDED_AUDIO__) {
          return Promise.resolve(new Response('', {status: 404, headers: {'Content-Type': 'text/plain'}}));
        }
        var raw = atob(window.__EMBEDDED_AUDIO__);
        var bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        return Promise.resolve(new Response(bytes, {status: 200, headers: {'Content-Type': window.__EMBEDDED_AUDIO_TYPE__}}));
      }
      return Promise.resolve(new Response(JSON.stringify(window.__EMBEDDED_GIFT__), {status: 200, headers: {'Content-Type': 'application/json'}}));
    }
    return realFetch ? realFetch(input, init) : Promise.reject(new Error('fetch unavailable'));
  };
})();
</script>
<script>${bundle}</script>
</body>
</html>`;
    }

  async function exportGift(url, button) {
    if (busy) return;
    const id = getId(url);
    if (!id) {
      button.textContent = '链接不完整';
      setTimeout(() => { button.textContent = '下载单页 HTML'; }, 1800);
      return;
    }
    busy = true;
    const old = button.textContent;
    button.disabled = true;
    button.textContent = '正在打包…';
    try {
      const gift = await fetchJson(`${API}?id=${encodeURIComponent(id)}`);
      gift.__id = id;
      const html = await buildHtml(gift);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '圣诞祝福-' + safeName(gift.name) + '.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      button.textContent = '已下载';
      setTimeout(() => { button.textContent = old; button.disabled = false; busy = false; }, 1800);
    } catch (err) {
      console.error(err);
      button.title = String((err && (err.stack || err.message)) || err);
      button.textContent = '下载失败，重试';
      setTimeout(() => { button.textContent = old; button.disabled = false; busy = false; }, 2400);
    }
  }

  setInterval(addButton, 700);
  document.addEventListener('DOMContentLoaded', addButton);
  addButton();
})();
