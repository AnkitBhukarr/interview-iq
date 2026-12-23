// Applies the saved theme before the page is drawn, so it never flashes the wrong one. Dark unless light was chosen.
(function () {
  var theme = 'dark';
  try { if (localStorage.getItem('interviewiq-theme') === 'light') theme = 'light'; } catch (e) { /* storage blocked: dark */ }
  document.documentElement.setAttribute('data-theme', theme);
})();
