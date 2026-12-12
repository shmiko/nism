// Storage notice banner (was inline in index2.html).
(function () {
  var KEY = 'nism_storage_notice';
  var VERSION = '1';
  var box = document.getElementById('storageNotice');
  var details = document.getElementById('storageNoticeDetails');
  var more = document.getElementById('storageNoticeMore');
  if (!box) return;

  function seen() {
    try { return window.localStorage.getItem(KEY) === VERSION; } catch (e) { return false; }
  }
  function setDetails(open) {
    details.hidden = !open;
    more.setAttribute('aria-expanded', open ? 'true' : 'false');
    more.textContent = open ? 'Hide details' : 'Details';
  }

  more.addEventListener('click', function () { setDetails(details.hidden); });
  document.getElementById('storageNoticeOk').addEventListener('click', function () {
    try { window.localStorage.setItem(KEY, VERSION); } catch (e) { /* storage blocked: show again next visit */ }
    box.hidden = true;
  });
  document.getElementById('storageNoticeOpen').addEventListener('click', function () {
    setDetails(true);
    box.hidden = false;
    document.getElementById('storageNoticeOk').focus();
  });

  if (!seen()) box.hidden = false;
})();
