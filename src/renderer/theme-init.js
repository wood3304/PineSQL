(function () {
  try {
    var t = localStorage.getItem('pinesql-theme');
    if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  } catch (e) {
    /* ignore */
  }
})();
