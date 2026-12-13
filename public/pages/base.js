// Sets window.API_BASE: the path the app is mounted under (e.g. "/nism"), from this page's URL.
// Loaded from a file, not inline, so the Content-Security-Policy can allow scripts from the site only.
window.API_BASE = window.location.pathname.replace(/\/(ui|ui-classic|drone|api|index\.html)\/?$/, '').replace(/\/+$/, '');

