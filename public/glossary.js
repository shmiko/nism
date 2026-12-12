(function () {
  const API_BASE = window.API_BASE || '';
  const { escapeHtml, highlightText, fetchJson, renderPagination } = window.NismHelpers;

  // Adding terms and the AI tools need a signed-in user; reading stays public.
  function glossaryErrorText(err) {
    const msg = String((err && err.message) || err || '');
    if (/^Authentication required/i.test(msg)) {
      return 'Please sign in (GRC Workspace tab) to use the AI tools or add terms to the glossary.';
    }
    return msg;
  }

  const glossaryState = {
    initialized: false,
    listenersBound: false,
    terms: [],
    filteredTerms: [],
    categories: [],
    frameworks: [],
    search: '',
    selectedCategory: '',
    selectedFramework: '',
    selectedLetter: 'ALL',
    limit: 30,
    offset: 0,
    loading: false,
  };

  const ALPHABET = ['ALL', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '#'];

  async function loadGlossaryData() {
    glossaryState.loading = true;
    renderGlossaryStats();
    const listEl = document.getElementById('glossaryList');
    if (listEl) {
      listEl.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-muted);"><div class="spinner" style="margin:0 auto 12px;"></div>Loading Glossary repository...</div>';
    }

    try {
      const res = await fetchJson('/v1/glossary/terms');
      glossaryState.terms = Array.isArray(res.terms) ? res.terms : [];
      glossaryState.categories = Array.isArray(res.categories) ? res.categories : [];
      glossaryState.frameworks = Array.isArray(res.frameworks) ? res.frameworks : [];
      applyFilters();
      populateDropdowns();
      renderAlphabetBar();
      renderGlossaryStats();
    } catch (err) {
      console.error('[glossary] Failed to load terms:', err);
      if (listEl) {
        listEl.innerHTML = `<div class="dash-box" style="border-left:4px solid var(--danger);"><p style="color:var(--danger);font-weight:600;">Failed to load glossary</p><p class="meta-line">${escapeHtml(err.message)}</p></div>`;
      }
    } finally {
      glossaryState.loading = false;
    }
  }

  function applyFilters() {
    const q = glossaryState.search.trim().toLowerCase();
    const cat = glossaryState.selectedCategory;
    const fw = glossaryState.selectedFramework;
    const letter = glossaryState.selectedLetter;

    glossaryState.filteredTerms = glossaryState.terms.filter((t) => {
      // Letter filter
      if (letter !== 'ALL') {
        const firstChar = (t.term || '').charAt(0).toUpperCase();
        if (letter === '#') {
          if (/[A-Z]/.test(firstChar)) return false;
        } else if (firstChar !== letter) {
          return false;
        }
      }

      // Category filter
      if (cat && t.category !== cat) {
        return false;
      }

      // Framework filter
      if (fw) {
        const itemFws = Array.isArray(t.frameworks) ? t.frameworks : [];
        if (!itemFws.some((f) => f.toUpperCase().includes(fw.toUpperCase()))) {
          return false;
        }
      }

      // Search query
      if (q) {
        const termMatch = (t.term || '').toLowerCase().includes(q);
        const nameMatch = (t.expansion || t.fullName || '').toLowerCase().includes(q);
        const defMatch = (t.definition || '').toLowerCase().includes(q);
        const ctxMatch = (t.sampleContext || t.context || '').toLowerCase().includes(q);
        const fwMatch = Array.isArray(t.frameworks) && t.frameworks.some((f) => f.toLowerCase().includes(q));
        if (!termMatch && !nameMatch && !defMatch && !ctxMatch && !fwMatch) {
          return false;
        }
      }

      return true;
    });

    renderGlossaryStats();
    renderGlossaryList();
  }

  function renderGlossaryStats() {
    const statsEl = document.getElementById('glossaryStatsBar');
    if (!statsEl) return;

    const totalCount = glossaryState.terms.length;
    const visibleCount = glossaryState.filteredTerms.length;
    const categoriesCount = glossaryState.categories.length;
    const frameworksCount = glossaryState.frameworks.length;

    statsEl.innerHTML = `
      <div class="stat-card" style="background:var(--card);padding:10px 12px;">
        <div class="stat-val" style="color:var(--accent);">${visibleCount} <span style="font-size:0.78rem;font-weight:500;color:var(--muted);">/ ${totalCount}</span></div>
        <div class="stat-lbl" style="margin-top:3px;">Terms &amp; Acronyms</div>
      </div>
      <div class="stat-card" style="background:var(--card);padding:10px 12px;">
        <div class="stat-val">${categoriesCount}</div>
        <div class="stat-lbl" style="margin-top:3px;">Domain Categories</div>
      </div>
      <div class="stat-card" style="background:var(--card);padding:10px 12px;">
        <div class="stat-val">${frameworksCount}</div>
        <div class="stat-lbl" style="margin-top:3px;">Mapped Frameworks</div>
      </div>
    `;
  }

  function renderAlphabetBar() {
    const barEl = document.getElementById('glossaryAlphabetBar');
    if (!barEl) return;

    barEl.innerHTML = ALPHABET.map((letter) => {
      const isActive = glossaryState.selectedLetter === letter;
      return `<button type="button" class="btn btn-sm ${isActive ? 'btn-primary' : 'btn-ghost'}" data-letter="${letter}" style="padding:4px 8px;min-width:32px;font-weight:600;font-size:0.8rem;">${letter}</button>`;
    }).join('');

    barEl.querySelectorAll('button[data-letter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        glossaryState.selectedLetter = btn.dataset.letter;
        glossaryState.offset = 0;
        renderAlphabetBar();
        applyFilters();
      });
    });
  }

  function populateDropdowns() {
    const catSelect = document.getElementById('glossaryCategoryFilter');
    if (catSelect) {
      const current = catSelect.value;
      catSelect.innerHTML = '<option value="">All Categories</option>' +
        glossaryState.categories.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      catSelect.value = current;
    }

    const fwSelect = document.getElementById('glossaryFrameworkFilter');
    if (fwSelect) {
      const current = fwSelect.value;
      fwSelect.innerHTML = '<option value="">All Frameworks</option>' +
        glossaryState.frameworks.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
      fwSelect.value = current;
    }
  }

  function renderGlossaryList() {
    const listEl = document.getElementById('glossaryList');
    if (!listEl) return;

    const countEl = document.getElementById('glossaryCount');
    if (countEl) {
      countEl.textContent = `Showing ${glossaryState.filteredTerms.length} terms`;
    }

    if (!glossaryState.filteredTerms.length) {
      listEl.innerHTML = `
        <div class="dash-box" style="text-align:center;padding:40px 20px;">
          <p style="font-size:1.05rem;font-weight:600;color:var(--text);margin-bottom:8px;">No terms match the selected filters</p>
          <p class="meta-line" style="margin-bottom:16px;">Try clearing your search query or selecting a different alphabet letter.</p>
          <div style="display:flex;justify-content:center;gap:10px;">
            <button type="button" class="btn btn-secondary btn-sm" id="glossaryResetFiltersBtn">Reset All Filters</button>
            <button type="button" class="btn btn-primary btn-sm" id="glossaryOpenAiDefineBtn2">Define with AI</button>
          </div>
        </div>
      `;
      const rstBtn = document.getElementById('glossaryResetFiltersBtn');
      if (rstBtn) {
        rstBtn.addEventListener('click', resetFilters);
      }
      const defBtn = document.getElementById('glossaryOpenAiDefineBtn2');
      if (defBtn) {
        defBtn.addEventListener('click', openAiDefineModal);
      }
      renderPaginationControls(0);
      return;
    }

    const start = glossaryState.offset;
    const end = Math.min(start + glossaryState.limit, glossaryState.filteredTerms.length);
    const pageItems = glossaryState.filteredTerms.slice(start, end);
    const q = glossaryState.search.trim();

    listEl.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(360px, 1fr));gap:14px;">
        ${pageItems.map((t) => renderTermCard(t, q)).join('')}
      </div>
    `;

    // Attach card event listeners
    listEl.querySelectorAll('.btn-search-catalog').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const term = btn.dataset.term;
        searchInCatalogs(term);
      });
    });

    listEl.querySelectorAll('.btn-copy-term').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const term = btn.dataset.term;
        const name = btn.dataset.name;
        const def = btn.dataset.def;
        copyTermToClipboard(term, name, def, btn);
      });
    });

    renderPaginationControls(glossaryState.filteredTerms.length);
  }

  function renderTermCard(t, q) {
    const termSafe = escapeHtml(t.term || '');
    const termHighlighted = highlightText(termSafe, q);
    const expansionVal = t.expansion || t.fullName || '';
    const fullNameSafe = escapeHtml(expansionVal);
    const fullNameHighlighted = highlightText(fullNameSafe, q);
    const defSafe = escapeHtml(t.definition || '');
    const defHighlighted = highlightText(defSafe, q);
    const contextVal = t.sampleContext || t.context || '';
    const contextSafe = escapeHtml(contextVal);
    const categorySafe = escapeHtml(t.category || 'General');

    const fws = Array.isArray(t.frameworks) ? t.frameworks : [];

    return `
      <div class="dash-box" style="margin-bottom:0;display:flex;flex-direction:column;justify-content:space-between;border-top:3px solid var(--primary);transition:transform 0.15s ease,box-shadow 0.15s ease;">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
            <div>
              <span style="font-size:1.15rem;font-weight:700;color:var(--text);letter-spacing:-0.01em;">${termHighlighted}</span>
              ${expansionVal ? `<div style="font-size:0.86rem;font-weight:600;color:var(--primary);margin-top:2px;">${fullNameHighlighted}</div>` : ''}
            </div>
            <span class="meta-line" style="background:var(--bg-subtle);padding:2px 8px;border-radius:4px;font-size:0.75rem;font-weight:600;white-space:nowrap;">
              ${categorySafe}
            </span>
          </div>

          <div style="font-size:0.85rem;line-height:1.45;color:var(--text);margin-top:8px;">
            ${defHighlighted}
          </div>

          ${contextVal ? `
            <div style="margin-top:10px;padding:8px 10px;background:var(--bg-subtle);border-radius:4px;font-size:0.8rem;line-height:1.4;color:var(--text-muted);border-left:3px solid var(--border);">
              <strong style="color:var(--text);">GRC Application:</strong> ${contextSafe}
            </div>
          ` : ''}

          ${fws.length ? `
            <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;">
              <span class="meta-line" style="font-size:0.72rem;margin-right:2px;">Frameworks:</span>
              ${fws.map((f) => `<span class="meta-line" style="background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:3px;font-size:0.72rem;font-weight:600;">${escapeHtml(f)}</span>`).join('')}
            </div>
          ` : ''}
        </div>

        <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
          <button type="button" class="btn btn-ghost btn-sm btn-search-catalog" data-term="${escapeHtml(t.term)}" title="Find controls mentioning this term in Live Catalogs" style="font-size:0.78rem;padding:4px 8px;display:flex;align-items:center;gap:4px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            Search Controls
          </button>
          <button type="button" class="btn btn-ghost btn-sm btn-copy-term" data-term="${escapeHtml(t.term)}" data-name="${escapeHtml(expansionVal)}" data-def="${escapeHtml(t.definition)}" title="Copy term &amp; definition" style="font-size:0.78rem;padding:4px 8px;">
            Copy
          </button>
        </div>
      </div>
    `;
  }

  function renderPaginationControls(total) {
    const pagEl = document.getElementById('glossaryPagination');
    if (!pagEl) return;
    renderPagination(pagEl, {
      total,
      limit: glossaryState.limit,
      offset: glossaryState.offset,
      onPageChange: (newOffset) => {
        glossaryState.offset = newOffset;
        renderGlossaryList();
        const topEl = document.getElementById('glossarySearchInput');
        if (topEl) topEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });
  }

  function resetFilters() {
    glossaryState.search = '';
    glossaryState.selectedCategory = '';
    glossaryState.selectedFramework = '';
    glossaryState.selectedLetter = 'ALL';
    glossaryState.offset = 0;

    const sIn = document.getElementById('glossarySearchInput');
    if (sIn) sIn.value = '';
    const catSel = document.getElementById('glossaryCategoryFilter');
    if (catSel) catSel.value = '';
    const fwSel = document.getElementById('glossaryFrameworkFilter');
    if (fwSel) fwSel.value = '';

    renderAlphabetBar();
    applyFilters();
  }

  function searchInCatalogs(term) {
    if (!term) return;
    if (typeof window.openGlobalSearch === 'function') {
      window.openGlobalSearch(term);
    } else if (typeof window.openGlobalSearchModal === 'function') {
      window.openGlobalSearchModal(term);
    } else if (typeof window.triggerGlobalSearch === 'function') {
      window.triggerGlobalSearch(term);
    } else {
      const gsInput = document.getElementById('gsModalInput') || document.getElementById('globalSearchInput');
      if (gsInput) {
        gsInput.value = term;
        gsInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      alert(`Search "${term}" across all 14 Live Frameworks in Global Search (Press Ctrl+K)`);
    }
  }

  function copyTermToClipboard(term, name, def, btn) {
    const text = `${term}${name ? ' (' + name + ')' : ''}: ${def}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = orig; }, 1800);
      }).catch(() => {});
    }
  }

  // AI DETECTION MODAL
  function openAiDetectModal() {
    const modalEl = document.getElementById('glossaryAiDetectModal');
    if (!modalEl) return;
    modalEl.style.display = 'flex';
    document.getElementById('aiDetectResultsBox').innerHTML = '';
    document.getElementById('aiDetectStatusText').textContent = 'Ready to extract cybersecurity terms.';
  }

  function closeAiDetectModal() {
    const modalEl = document.getElementById('glossaryAiDetectModal');
    if (modalEl) modalEl.style.display = 'none';
  }

  async function runAiDetection() {
    const textInput = document.getElementById('aiDetectTextInput');
    const text = textInput ? textInput.value.trim() : '';
    const selectedFws = Array.from(document.querySelectorAll('.ai-detect-fw-cb:checked')).map((c) => c.value);

    const statusEl = document.getElementById('aiDetectStatusText');
    const resultsEl = document.getElementById('aiDetectResultsBox');
    const btn = document.getElementById('aiDetectSubmitBtn');

    if (btn) btn.disabled = true;
    if (statusEl) statusEl.innerHTML = '<span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px;"></span> Detecting terms with AI...';
    if (resultsEl) resultsEl.innerHTML = '';

    try {
      const res = await fetchJson('/v1/glossary/detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          frameworks: selectedFws.length ? selectedFws : ['ISO', 'CPS234', 'SOC2', 'ISM', 'NIST'],
        }),
      });

      const detected = Array.isArray(res.detectedTerms) ? res.detectedTerms : [];
      if (statusEl) {
        statusEl.textContent = `Detection complete! Found ${detected.length} terms & acronyms.`;
      }

      if (!detected.length) {
        resultsEl.innerHTML = '<p class="meta-line" style="padding:15px;text-align:center;">No new terms or acronyms identified in the provided text.</p>';
        return;
      }

      resultsEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="font-weight:600;font-size:0.88rem;">Detected Terms (${detected.length})</span>
          <button type="button" class="btn btn-primary btn-sm" id="aiAddAllDetectedBtn">Save All to Glossary</button>
        </div>
        <div style="max-height:300px;overflow-y:auto;border:1px solid var(--border);border-radius:4px;padding:8px;">
          ${detected.map((t, idx) => `
            <div style="padding:8px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
              <div style="flex:1;">
                <div style="font-weight:700;color:var(--text);font-size:0.9rem;">
                  ${escapeHtml(t.term)} <span style="font-weight:400;color:var(--primary);font-size:0.82rem;">${escapeHtml(t.expansion || t.fullName || '')}</span>
                </div>
                <div style="font-size:0.8rem;color:var(--text);margin-top:2px;">${escapeHtml(t.definition)}</div>
                <div class="meta-line" style="font-size:0.72rem;margin-top:3px;">
                  Category: <strong>${escapeHtml(t.category || 'General')}</strong> &bull; Frameworks: ${(t.frameworks || []).join(', ')}
                </div>
              </div>
              <button type="button" class="btn btn-ghost btn-sm btn-save-single-term" data-idx="${idx}" style="font-size:0.75rem;padding:3px 8px;white-space:nowrap;">
                + Save
              </button>
            </div>
          `).join('')}
        </div>
      `;

      // Wire save buttons
      resultsEl.querySelectorAll('.btn-save-single-term').forEach((b) => {
        b.addEventListener('click', async () => {
          const idx = parseInt(b.dataset.idx, 10);
          const termObj = detected[idx];
          if (!termObj) return;
          b.disabled = true;
          b.textContent = 'Saving...';
          try {
            await fetchJson('/v1/glossary/terms', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(termObj),
            });
            b.textContent = 'Saved!';
            await loadGlossaryData();
          } catch (e) {
            b.textContent = 'Failed';
            alert(`Could not save term: ${glossaryErrorText(e)}`);
          }
        });
      });

      const addAllBtn = document.getElementById('aiAddAllDetectedBtn');
      if (addAllBtn) {
        addAllBtn.addEventListener('click', async () => {
          addAllBtn.disabled = true;
          addAllBtn.textContent = 'Saving all...';
          let savedCount = 0;
          for (const item of detected) {
            try {
              await fetchJson('/v1/glossary/terms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(item),
              });
              savedCount++;
            } catch (_) {}
          }
          addAllBtn.textContent = `Saved ${savedCount} terms!`;
          await loadGlossaryData();
          setTimeout(() => {
            closeAiDetectModal();
          }, 1200);
        });
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `Error: ${glossaryErrorText(err)}`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // AI DEFINE SINGLE TERM MODAL
  function openAiDefineModal() {
    const modalEl = document.getElementById('glossaryAiDefineModal');
    if (!modalEl) return;
    modalEl.style.display = 'flex';
    const termIn = document.getElementById('aiDefineTermInput');
    if (termIn) {
      // If user has search input that isn't found, prefill it!
      if (glossaryState.search && !termIn.value) {
        termIn.value = glossaryState.search.trim().toUpperCase();
      }
      termIn.focus();
    }
    document.getElementById('aiDefineResultBox').innerHTML = '';
    document.getElementById('aiDefineStatusText').textContent = 'Enter an acronym or concept to generate a verified GRC definition.';
  }

  function closeAiDefineModal() {
    const modalEl = document.getElementById('glossaryAiDefineModal');
    if (modalEl) modalEl.style.display = 'none';
  }

  async function runAiDefine() {
    const termIn = document.getElementById('aiDefineTermInput');
    const ctxIn = document.getElementById('aiDefineContextInput');
    const term = termIn ? termIn.value.trim() : '';
    const context = ctxIn ? ctxIn.value.trim() : '';

    if (!term) {
      alert('Please enter a term or acronym to define.');
      return;
    }

    const statusEl = document.getElementById('aiDefineStatusText');
    const resultBox = document.getElementById('aiDefineResultBox');
    const btn = document.getElementById('aiDefineSubmitBtn');

    if (btn) btn.disabled = true;
    if (statusEl) statusEl.innerHTML = '<span class="spinner" style="display:inline-block;vertical-align:middle;margin-right:6px;"></span> Generating definition with AI...';
    if (resultBox) resultBox.innerHTML = '';

    try {
      const def = await fetchJson('/v1/glossary/define', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ term, context }),
      });

      if (statusEl) statusEl.textContent = 'Definition generated successfully:';

      const defExp = def.expansion || def.fullName || '';
      const defCtx = def.sampleContext || def.context || '';

      resultBox.innerHTML = `
        <div class="dash-box" style="margin-top:10px;border-top:3px solid var(--primary);">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;">
            <div>
              <div style="font-size:1.1rem;font-weight:700;">${escapeHtml(def.term)}</div>
              ${defExp ? `<div style="font-size:0.9rem;font-weight:600;color:var(--primary);">${escapeHtml(defExp)}</div>` : ''}
            </div>
            <span class="meta-line" style="background:var(--bg-subtle);padding:2px 8px;border-radius:4px;font-weight:600;">${escapeHtml(def.category || 'General')}</span>
          </div>

          <div style="font-size:0.86rem;margin-top:8px;line-height:1.45;">
            ${escapeHtml(def.definition)}
          </div>

          ${defCtx ? `
            <div style="margin-top:8px;font-size:0.8rem;color:var(--text-muted);background:var(--bg-subtle);padding:6px 10px;border-radius:4px;">
              <strong>GRC Context:</strong> ${escapeHtml(defCtx)}
            </div>
          ` : ''}

          <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="aiDefineCancelSaveBtn">Dismiss</button>
            <button type="button" class="btn btn-primary btn-sm" id="aiDefineSaveToGlossaryBtn">Save to Glossary</button>
          </div>
        </div>
      `;

      const cancelBtn = document.getElementById('aiDefineCancelSaveBtn');
      if (cancelBtn) cancelBtn.addEventListener('click', closeAiDefineModal);

      const saveBtn = document.getElementById('aiDefineSaveToGlossaryBtn');
      if (saveBtn) {
        saveBtn.addEventListener('click', async () => {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving...';
          try {
            await fetchJson('/v1/glossary/terms', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(def),
            });
            saveBtn.textContent = 'Saved!';
            await loadGlossaryData();
            setTimeout(() => {
              closeAiDefineModal();
            }, 1000);
          } catch (e) {
            saveBtn.textContent = 'Save Failed';
            alert(`Error saving term: ${glossaryErrorText(e)}`);
          }
        });
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `Error: ${glossaryErrorText(err)}`;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function exportJson() {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(glossaryState.filteredTerms, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute('href', dataStr);
    dlAnchorElem.setAttribute('download', 'cybersecurity-grc-glossary.json');
    dlAnchorElem.click();
  }

  function bindEvents() {
    if (glossaryState.listenersBound) return;
    glossaryState.listenersBound = true;

    // Search input
    const searchIn = document.getElementById('glossarySearchInput');
    if (searchIn) {
      let debounceTimer = null;
      searchIn.addEventListener('input', () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          glossaryState.search = searchIn.value;
          glossaryState.offset = 0;
          applyFilters();
        }, 200);
      });
    }

    // Category select
    const catSel = document.getElementById('glossaryCategoryFilter');
    if (catSel) {
      catSel.addEventListener('change', () => {
        glossaryState.selectedCategory = catSel.value;
        glossaryState.offset = 0;
        applyFilters();
      });
    }

    // Framework select
    const fwSel = document.getElementById('glossaryFrameworkFilter');
    if (fwSel) {
      fwSel.addEventListener('change', () => {
        glossaryState.selectedFramework = fwSel.value;
        glossaryState.offset = 0;
        applyFilters();
      });
    }

    // Clear search button
    const clearBtn = document.getElementById('glossaryClearSearchBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', resetFilters);
    }

    // Export CSV
    const csvBtn = document.getElementById('glossaryExportCsvBtn');
    if (csvBtn) {
      csvBtn.addEventListener('click', () => {
        const cat = encodeURIComponent(glossaryState.selectedCategory || '');
        const fw = encodeURIComponent(glossaryState.selectedFramework || '');
        const q = encodeURIComponent(glossaryState.search || '');
        window.location.href = `${API_BASE}/v1/glossary/export.csv?category=${cat}&framework=${fw}&q=${q}`;
      });
    }

    // Export JSON
    const jsonBtn = document.getElementById('glossaryExportJsonBtn');
    if (jsonBtn) {
      jsonBtn.addEventListener('click', exportJson);
    }

    // Modal open buttons
    const openDetectBtn = document.getElementById('glossaryOpenAiDetectBtn');
    if (openDetectBtn) openDetectBtn.addEventListener('click', openAiDetectModal);

    const openDefineBtn = document.getElementById('glossaryOpenAiDefineBtn');
    if (openDefineBtn) openDefineBtn.addEventListener('click', openAiDefineModal);

    // Modal close buttons
    const closeDetectBtn = document.getElementById('glossaryCloseAiDetectBtn');
    if (closeDetectBtn) closeDetectBtn.addEventListener('click', closeAiDetectModal);

    const closeDefineBtn = document.getElementById('glossaryCloseAiDefineBtn');
    if (closeDefineBtn) closeDefineBtn.addEventListener('click', closeAiDefineModal);

    // Modal submit buttons
    const runDetectBtn = document.getElementById('aiDetectSubmitBtn');
    if (runDetectBtn) runDetectBtn.addEventListener('click', runAiDetection);

    const runDefineBtn = document.getElementById('aiDefineSubmitBtn');
    if (runDefineBtn) runDefineBtn.addEventListener('click', runAiDefine);

    // Sample text insertion for AI detection
    const insertSampleBtn = document.getElementById('aiDetectInsertSampleBtn');
    if (insertSampleBtn) {
      insertSampleBtn.addEventListener('click', () => {
        const textIn = document.getElementById('aiDetectTextInput');
        if (textIn) {
          textIn.value = `Organisations shall implement Multi-Factor Authentication (MFA) across all remote access entry points, privileged IAM accounts, and cloud management consoles in accordance with ISO/IEC 27001 Annex A.5.15 and APRA CPS 234 para 28. Endpoint Detection and Response (EDR) sensors must stream telemetry into a centralized SIEM / SOAR platform with a maximum Mean Time to Detect (MTTD) of 15 minutes. All cryptographically sensitive data at rest shall be protected using AES-256 and TLS 1.3 in transit with Hardware Security Module (HSM) backed PKI keys. In the event of a critical security breach, incident response teams must enact the BCP/DRP plans and report to APRA within 72 hours.`;
        }
      });
    }
  }

  function initGlossaryTab() {
    bindEvents();
    if (!glossaryState.initialized) {
      glossaryState.initialized = true;
      loadGlossaryData();
    }
  }

  // Export to window
  window.initGlossaryTab = initGlossaryTab;
  window.loadGlossaryData = loadGlossaryData;

  // Close buttons on the AI modals (no inline onclick, so a strict CSP can apply).
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-close-modal]') : null;
    if (!btn) return;
    const modal = document.getElementById(btn.getAttribute('data-close-modal'));
    if (modal) modal.style.display = 'none';
  });
})();
