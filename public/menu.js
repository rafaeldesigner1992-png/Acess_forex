// Menu inferior compartilhado por todas as paginas. Para criar um item novo, basta incluir uma linha em ITENS.
(function () {
  var ITENS = [
    ['/', '📡', 'Radar'],
    ['/probabilidade.html', '📊', 'Estatisticas'],
    ['/fluxo-btc.html', '₿', 'BTC'],
    ['/sistema.html', '🧭', 'Sistema']
  ];
  var atual = location.pathname === '/index.html' ? '/' : location.pathname;
  var css = document.createElement('style');
  css.textContent =
    'body{padding-bottom:72px!important}' +
    '#menu-xau{position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;background:#0f0f17;border-top:1px solid #1e2235;padding-bottom:env(safe-area-inset-bottom)}' +
    '#menu-xau a{flex:1;text-align:center;padding:9px 4px 8px;color:#64748b;text-decoration:none;font:600 11px -apple-system,sans-serif}' +
    '#menu-xau a span{display:block;font-size:19px;line-height:1.2}' +
    '#menu-xau a.on{color:#f5c842}';
  document.head.appendChild(css);
  var nav = document.createElement('nav');
  nav.id = 'menu-xau';
  nav.innerHTML = ITENS.map(function (i) {
    return '<a href="' + i[0] + '"' + (i[0] === atual ? ' class="on"' : '') + '><span>' + i[1] + '</span>' + i[2] + '</a>';
  }).join('');
  document.body.appendChild(nav);
})();
