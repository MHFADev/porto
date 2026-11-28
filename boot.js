(function () {
  function b64ToBlobUrl(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  }
  window.__ASSET_URLS = { 'assets/anim/anim-atlas.png': b64ToBlobUrl(window.__B64_anim || '') };
  window.__U = function (p) { return (window.__IMG_DATA && window.__IMG_DATA[p]) || p; };
})();
