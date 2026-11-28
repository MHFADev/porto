(function () {
  function b64ToBlobUrl(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  }
  window.__ASSET_URLS = { 'assets/anim/anim-atlas.png': b64ToBlobUrl(window.__B64_anim || '') };
  window.__U = function (p) { return (window.__ASSET_URLS && window.__ASSET_URLS[p]) || (window.__IMG_DATA && window.__IMG_DATA[p]) || p; };
})();

// title theme: base64 -> blob URL, registered for window.__U lookups
try {
  if (window.__B64_theme) {
    const bin = atob(window.__B64_theme);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const themeUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    window.__ASSET_URLS = window.__ASSET_URLS || {};
    window.__ASSET_URLS['assets/music/title_theme.mp3'] = themeUrl;
  }
} catch (e) { console.warn('theme decode failed', e); }

// meadow day track: base64 -> blob URL, registered for window.__U lookups
try {
  if (window.__B64_music) {
    const bin = atob(window.__B64_music);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    window.__ASSET_URLS = window.__ASSET_URLS || {};
    window.__ASSET_URLS['assets/music/meadow_day.mp3'] = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
  }
} catch (e) { console.warn('music decode failed', e); }
