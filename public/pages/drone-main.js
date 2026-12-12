// Page start-up for /drone (was inline in drone.html).
document.getElementById('backToGrcLink').href = (window.API_BASE || '') + '/ui';
document.getElementById('droneOscalLink').href = (window.API_BASE || '') + '/oscal/';
document.getElementById('droneApiLink').href = (window.API_BASE || '') + '/api';

(function () {
  var topNavEl = document.querySelector('.top-nav');
  var navMenuToggle = document.getElementById('navMenuToggle');
  function setOpen(open) {
    if (!topNavEl || !navMenuToggle) return;
    topNavEl.classList.toggle('nav-open', Boolean(open));
    navMenuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (navMenuToggle && topNavEl) {
    navMenuToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!topNavEl.classList.contains('nav-open'));
    });
    document.addEventListener('click', function (e) {
      if (topNavEl.classList.contains('nav-open') && !topNavEl.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && topNavEl.classList.contains('nav-open')) {
        setOpen(false);
        navMenuToggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1024 && topNavEl.classList.contains('nav-open')) setOpen(false);
    });
  }
})();

document.querySelectorAll('.side-panel').forEach(function (panel) {
  if (panel.querySelector('.mobile-filter-toggle')) return;
  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'mobile-filter-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<span>&#9776; Aircraft &amp; Filters</span><span class="mft-state">Show &#9662;</span>';
  toggle.addEventListener('click', function () {
    var isOpen = panel.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    toggle.querySelector('.mft-state').innerHTML = isOpen ? 'Hide &#9652;' : 'Show &#9662;';
  });
  panel.insertBefore(toggle, panel.firstChild);
});

var files = ['droneAuth.js', 'droneImport.js', 'drone.js', 'filterReset.js', 'cardActions.js'];
var idx = 0;
function loadNext() {
  if (idx >= files.length) return;
  var s = document.createElement('script');
  s.src = (window.API_BASE || '') + '/ui-assets/' + files[idx] + '?v=60';
  s.onload = function () { idx++; loadNext(); };
  s.onerror = function () { idx++; loadNext(); };
  document.body.appendChild(s);
}
loadNext();
