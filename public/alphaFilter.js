(function () {
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat(['#']);

  function normalizeAlpha(val) {
    const s = String(val || '').trim().toUpperCase();
    if (!s || s === 'ALL') return '';
    if (/^[A-Z]$/.test(s)) return s;
    if (s === '#') return '#';
    return '';
  }

  function alphaInitial(text) {
    const clean = String(text || '').trim().replace(/^[^a-zA-Z0-9]+/, '');
    if (!clean) return '#';
    const ch = clean.charAt(0).toUpperCase();
    return ch >= 'A' && ch <= 'Z' ? ch : '#';
  }

  function defaultText(item) {
    if (!item || typeof item !== 'object') return String(item || '');
    if (item.topic) return item.topic;
    if (item.title && !/^Control:\s*ism-/i.test(item.title)) return item.title;
    if (item.new && item.new.description) return item.new.description;
    if (item.old && item.old.description) return item.old.description;
    return item.description || item.section || item.id || '';
  }

  function matchesAlpha(item, selectedAlpha, getText) {
    const norm = normalizeAlpha(selectedAlpha);
    if (!norm) return true;
    const text = typeof getText === 'function' ? getText(item) : defaultText(item);
    return alphaInitial(text) === norm;
  }

  function filterByAlpha(items, selectedAlpha, getText) {
    const list = Array.isArray(items) ? items : [];
    const norm = normalizeAlpha(selectedAlpha);
    if (!norm) return list;
    return list.filter((item) => matchesAlpha(item, norm, getText));
  }

  function applyAlphaBar(opts) {
    if (!opts || !opts.listEl || !opts.listEl.parentNode) return null;
    const listEl = opts.listEl;
    const barId = opts.barId || (listEl.id ? listEl.id + 'AlphaBar' : 'alphaFilterBar');
    const minItems = opts.minItems != null ? Number(opts.minItems) : 35;
    const minVisible = opts.minVisible != null ? Number(opts.minVisible) : 25;
    const totalUnfiltered = Number(opts.totalUnfiltered) || 0;
    const itemsForCounts = Array.isArray(opts.itemsForCounts) ? opts.itemsForCounts : null;
    const normSelected = normalizeAlpha(opts.selected);
    const getText = typeof opts.getText === 'function' ? opts.getText : defaultText;
    const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : function () {};

    let bar = document.getElementById(barId);
    if (!bar) {
      bar = document.createElement('div');
      bar.id = barId;
      bar.className = 'alpha-filter-bar';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', 'Filter controls alphabetically');
      listEl.parentNode.insertBefore(bar, listEl);
      bar.addEventListener('nism:reset-alpha', () => {
        if (bar.dataset.alphaActive && typeof bar._onAlphaSelect === 'function') {
          bar._onAlphaSelect('');
        }
      });
    }
    bar._onAlphaSelect = onSelect;

    const enoughTotal = totalUnfiltered >= minItems;
    const enoughVisible = !itemsForCounts || itemsForCounts.length >= minVisible;
    const shouldShow = (enoughTotal && enoughVisible) || Boolean(normSelected);

    if (!shouldShow) {
      bar.style.display = 'none';
      bar.dataset.alphaActive = '';
      bar.innerHTML = '';
      return bar;
    }

    bar.style.display = 'flex';
    bar.dataset.alphaActive = normSelected;

    let counts = null;
    if (itemsForCounts) {
      counts = new Map();
      itemsForCounts.forEach((item) => {
        const key = alphaInitial(getText(item));
        counts.set(key, (counts.get(key) || 0) + 1);
      });
    }

    bar.innerHTML = '';

    const lbl = document.createElement('span');
    lbl.className = 'alpha-filter-lbl';
    lbl.textContent = 'Filter A\u2013Z';
    bar.appendChild(lbl);

    const btnsWrap = document.createElement('div');
    btnsWrap.className = 'alpha-filter-btns';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'alpha-btn' + (normSelected === '' ? ' is-active' : '');
    allBtn.textContent = 'All';
    allBtn.setAttribute('aria-pressed', normSelected === '' ? 'true' : 'false');
    allBtn.addEventListener('click', () => {
      if (normSelected !== '') onSelect('');
    });
    btnsWrap.appendChild(allBtn);

    LETTERS.forEach((letter) => {
      const cnt = counts ? (counts.get(letter) || 0) : null;
      const isSelected = normSelected === letter;
      const isDisabled = Boolean(counts && cnt === 0 && !isSelected);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'alpha-btn' + (isSelected ? ' is-active' : '');
      btn.textContent = letter;
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      if (counts) {
        btn.title = cnt + ' item' + (cnt === 1 ? '' : 's') + ' starting with ' + letter;
      }
      if (isDisabled) btn.disabled = true;
      btn.addEventListener('click', () => {
        if (isDisabled) return;
        onSelect(isSelected ? '' : letter);
      });
      btnsWrap.appendChild(btn);
    });

    bar.appendChild(btnsWrap);

    if (normSelected) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'alpha-clear-link';
      clearBtn.textContent = 'Clear';
      clearBtn.addEventListener('click', () => onSelect(''));
      bar.appendChild(clearBtn);
    }

    return bar;
  }

  const api = {
    LETTERS,
    normalizeAlpha,
    alphaInitial,
    matchesAlpha,
    filterByAlpha,
    applyAlphaBar,
  };

  window.NismAlphaFilter = api;
  window.NismHelpers = Object.assign(window.NismHelpers || {}, api);
})();
