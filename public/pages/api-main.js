// Page start-up for /api (was inline in api.html).
(function () {
  var base = window.API_BASE || '';
  var fullBase = window.location.origin + base;
  document.getElementById('baseUrlText').textContent = fullBase;
  document.getElementById('uiLink').href = base + '/ui';
  document.getElementById('apiOscalLink').href = base + '/oscal/';
  document.querySelectorAll('a[data-href]').forEach(function (a) {
    a.href = base + a.getAttribute('data-href');
  });
  document.getElementById('curlExample').textContent =
    '# Public query (no key needed):\n' +
    'curl "' + fullBase + '/v1/controls?q=multi-factor&classification=P"\n\n' +
    '# Authenticated GRC SoA query (copy your API key from the SoA tab):\n' +
    'curl -H "X-API-Key: YOUR_API_KEY" "' + fullBase + '/v1/systems/1/soa?framework=NIST&limit=10"';
})();
