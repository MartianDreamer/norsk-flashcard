/* Slide-Up Add Word Sheet, Gemini Auto-Fill & Similar Word Check */
let pendingWordPayload = null;
let isCheckingSimilar = false;

const ADD_SAVE_BTN_HTML =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polyline points="20 6 9 17 4 12"></polyline></svg><span>Save Word</span>';

const AI_FILL_BTN_HTML =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"></path></svg><span>Fill</span>';

const FIELD_SPEAKER_SVG =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>' +
  '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>';

const TOAST_ICON_ERROR =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
const TOAST_ICON_OK =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

/* Single Source of Truth for Vocabulary Category Form & Column Mapping */
const CATEGORY_LAYOUTS = Object.freeze({
  noun: {
    fieldCount: 7,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. developer', required: true },
      { index: 1, label: 'Indefinite Singular', placeholder: 'e.g. en utvikler', required: true, audioPreview: true }
    ],
    formsTitle: 'Noun Forms',
    forms: [
      { index: 2, label: 'Def. Singular', placeholder: 'utvikleren' },
      { index: 3, label: 'Indef. Plural', placeholder: 'utviklere' },
      { index: 4, label: 'Def. Plural', placeholder: 'utviklerne', span2: true }
    ],
    ipaIndex: 5,
    ipaPlaceholder: 'e.g. /ˈʉːt.vɪk.lər/',
    exampleIndex: 6,
    exampleNoPlaceholder: 'Oslo er en stor og fin by.',
    exampleEnPlaceholder: 'Oslo is a big and nice city.'
  },
  verb: {
    fieldCount: 7,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. to develop', required: true },
      { index: 1, label: 'Infinitive', placeholder: 'e.g. å utvikle', required: true, audioPreview: true }
    ],
    formsTitle: 'Verb Forms',
    forms: [
      { index: 2, label: 'Present', placeholder: 'utvikler' },
      { index: 3, label: 'Past', placeholder: 'utviklet' },
      { index: 4, label: 'Present Perfect', placeholder: 'har utviklet', span2: true }
    ],
    ipaIndex: 5,
    ipaPlaceholder: 'e.g. /oː ˈʉːt.vɪk.lə/',
    exampleIndex: 6,
    exampleNoPlaceholder: 'Vi snakker norsk sammen hver dag.',
    exampleEnPlaceholder: 'We speak Norwegian together every day.'
  },
  adjective: {
    fieldCount: 7,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. fast', required: true },
      { index: 1, label: 'Base (m/f)', placeholder: 'e.g. rask', required: true, audioPreview: true }
    ],
    formsTitle: 'Adjective Forms',
    forms: [
      { index: 2, label: 'Neuter (-t)', placeholder: 'raskt' },
      { index: 3, label: 'Plural / Def. (-e)', placeholder: 'raske' },
      { index: 4, label: 'Comparative / Superlative', placeholder: 'raskere / raskest', span2: true }
    ],
    ipaIndex: 5,
    ipaPlaceholder: 'e.g. /rɑsk/',
    exampleIndex: 6,
    exampleNoPlaceholder: 'Toget til flyplassen er veldig raskt.',
    exampleEnPlaceholder: 'The train to the airport is very fast.'
  },
  misc: {
    fieldCount: 6,
    core: [
      { index: 0, label: 'English', placeholder: 'e.g. maybe', required: true },
      { index: 1, label: 'Norwegian', placeholder: 'e.g. Kanskje', required: true, audioPreview: true }
    ],
    formsTitle: 'Usage',
    forms: [
      { index: 2, label: 'Category / Usage', placeholder: 'e.g. Adverb, Politeness', span2: true },
      { index: 5, label: 'Note', placeholder: 'e.g. Used for seasons (om vinteren)', span2: true }
    ],
    ipaIndex: 4,
    ipaPlaceholder: 'e.g. /ˈkɑn.ʃə/',
    exampleIndex: 3,
    exampleNoPlaceholder: 'Kanskje vi kan møtes i morgen?',
    exampleEnPlaceholder: 'Maybe we can meet tomorrow?'
  }
});

/** Layout for a category name, or undefined for unknown names (avoids prototype keys). */
const getLayout = (cat) => (Object.hasOwn(CATEGORY_LAYOUTS, cat) ? CATEGORY_LAYOUTS[cat] : undefined);

const SINGLE_FIELD_SELECTOR = '#dynamic-fields input[data-field-index]';

const openAddWordSheet = ({ word, sentence, language } = {}) => {
  const sheet = document.getElementById('add-word-sheet');
  if (!sheet) return;
  isAddSheetOpen = true;
  syncSheetOpenBodyClass();
  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.classList.remove('hidden');

  const dynEl = document.getElementById('dynamic-fields');
  if (dynEl && dynEl.children.length === 0) {
    renderCategoryFields();
  }

  if (word) {
    resetAddWordForm(false);
    document.getElementById('gemini-word-input').value = sentence
      ? `the word "${word}" in the sentence "${sentence}". Use this sentence as the example.`
      : word;
    const english = language === 'english';
    document.getElementById(english ? 'f-0' : 'f-1').value = word;
    if (sentence) document.getElementById(english ? 'f-ex-en' : 'f-ex-no').value = sentence;
    updatePreviewSpeakBtn();
  }

  updateGeminiClearBtn();
  const bodyEl = document.getElementById('add-sheet-body');
  if (bodyEl) bodyEl.scrollTop = 0;

  // Focus AI input on desktop; avoid popping the keyboard unexpectedly on touch devices
  if (window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
    document.getElementById('gemini-word-input')?.focus();
  }
};

const closeAddWordSheet = () => {
  const sheet = document.getElementById('add-word-sheet');
  if (!sheet) return;
  isAddSheetOpen = false;
  syncSheetOpenBodyClass();
  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.classList.add('hidden');
};

const openAddFromEmptyDeck = () => {
  switchTab('words');
  openAddWordSheet();
};

const showAddToast = (msg, isErr) => {
  const toast = document.getElementById('add-toast');
  if (!toast) return;
  const icon = isErr ? TOAST_ICON_ERROR : TOAST_ICON_OK;
  toast.className = `add-toast ${isErr ? 'toast-err' : 'toast-ok'}`;
  toast.innerHTML = `${icon}<span>${escapeHtml(msg)}</span>`;
  toast.classList.remove('hidden');
};

const hideAddToast = () => {
  document.getElementById('add-toast')?.classList.add('hidden');
};

const updateGeminiClearBtn = () => {
  const inputEl = document.getElementById('gemini-word-input');
  const clearBtn = document.getElementById('gemini-clear-btn');
  if (!inputEl || !clearBtn) return;
  clearBtn.classList.toggle('hidden', !inputEl.value.trim());
};

const clearGeminiInput = () => {
  const inputEl = document.getElementById('gemini-word-input');
  if (inputEl) {
    inputEl.value = '';
    inputEl.focus();
  }
  updateGeminiClearBtn();
};

const syncCategoryButtons = (cat) => {
  const catInput = document.getElementById('word-category');
  if (catInput) catInput.value = cat;
  for (const btn of document.querySelectorAll('#category-segmented .cat-seg-btn')) {
    const active = btn.getAttribute('data-cat') === cat;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  }
};

const selectAddCategory = (cat) => {
  if (!getLayout(cat)) return;
  const catInput = document.getElementById('word-category');
  const prev = catInput ? catInput.value : '';
  syncCategoryButtons(cat);
  if (prev !== cat || document.getElementById('dynamic-fields').children.length === 0) {
    // The word and example from the reader apply to every part of speech.
    const shared = currentTab === 'read'
      ? Array.from(document.querySelectorAll('#f-0, #f-1, #f-ex-no, #f-ex-en'), input => [input.id, input.value])
      : [];
    renderCategoryFields();
    for (const [id, value] of shared) document.getElementById(id).value = value;
    updatePreviewSpeakBtn();
  }
};

const updatePreviewSpeakBtn = () => {
  const inp = document.getElementById('f-1');
  const btn = document.getElementById('preview-speak-btn');
  if (!btn) return;
  btn.disabled = !(inp && inp.value.trim());
};

const previewNewWordAudio = () => {
  const inp = document.getElementById('f-1');
  const btn = document.getElementById('preview-speak-btn');
  const val = inp ? inp.value.trim() : '';
  if (!val) return;
  speakText(val, btn);
};

const hideSimilarWordBox = () => {
  pendingWordPayload = null;
  const box = document.getElementById('similar-word-box');
  const list = document.getElementById('similar-word-list');
  if (box) box.classList.add('hidden');
  if (list) list.innerHTML = '';
};

const cancelSimilarWordSave = () => {
  hideSimilarWordBox();
  document.getElementById('f-0')?.focus();
};

const similarWordHtml = (m) => [
  '<div class="similar-item">',
  '<div class="similar-item-main">',
  `${escapeHtml(m.english || '—')} <span class="similar-item-norsk">→ ${escapeHtml(m.norsk || '—')}</span>`,
  '</div>',
  '<div class="similar-item-meta">',
  `<span class="badge ${getCategoryBadgeClass(m.sheet)}" style="font-size:9px; padding:2px 6px;">${escapeHtml(m.sheet)}</span>`,
  `<span>Row ${m.row} · ${escapeHtml(m.reason)}</span>`,
  '</div>',
  '</div>'
].join('');

const renderSimilarWords = (matches) => {
  const box = document.getElementById('similar-word-box');
  const list = document.getElementById('similar-word-list');
  if (!box || !list) return;

  list.innerHTML = (matches || []).map(similarWordHtml).join('');
  box.classList.remove('hidden');
  setTimeout(() => {
    box.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, 40);
};

const resetAddWordForm = (keepToast) => {
  const aiInput = document.getElementById('gemini-word-input');
  if (aiInput) aiInput.value = '';
  updateGeminiClearBtn();

  for (const inp of document.querySelectorAll('#dynamic-fields input, #dynamic-fields textarea')) {
    inp.value = '';
    inp.classList.remove('is-invalid', 'field-just-filled');
  }
  const imperativeInput = document.getElementById('f-imperative');
  if (imperativeInput) delete imperativeInput.dataset.calculated;
  updatePreviewSpeakBtn();

  hideSimilarWordBox();
  if (!keepToast) hideAddToast();
  const bodyEl = document.getElementById('add-sheet-body');
  if (bodyEl) bodyEl.scrollTop = 0;
};

const buildSingleFieldHtml = (f) => {
  const spanCls = f.span2 ? ' field-span-2' : '';
  const reqMark = f.required ? '<span class="req-dot">*</span>' : '';
  const inputCls = f.audioPreview ? ' class="has-trailing-btn"' : '';
  const onInputAttr = f.audioPreview
    ? ' oninput="this.classList.remove(\'is-invalid\'); updatePreviewSpeakBtn();"'
    : ' oninput="this.classList.remove(\'is-invalid\')"';
  const speakBtn = f.audioPreview
    ? `<button type="button" id="preview-speak-btn" class="btn-field-speak" onclick="previewNewWordAudio()" title="Listen to pronunciation" aria-label="Listen to pronunciation" disabled>${FIELD_SPEAKER_SVG}</button>`
    : '';

  return [
    `<div class="field-group${spanCls}">`,
    `<label for="f-${f.index}">${escapeHtml(f.label)}${reqMark}</label>`,
    '<div class="field-input-wrap">',
    `<input id="f-${f.index}" type="text" data-field-index="${f.index}"${inputCls}`,
    ` placeholder="${escapeHtml(f.placeholder)}" autocomplete="off"${f.required ? ' required' : ''}${onInputAttr} />`,
    speakBtn,
    '</div>',
    '</div>'
  ].join('');
};

const updateCalculatedImperative = (input, infinitive) => {
  const calculated = AppApi.calculateImperative(infinitive);
  if (!input.value.trim() || input.value === input.dataset.calculated) {
    input.value = calculated;
  }
  input.dataset.calculated = calculated;
};

const renderCategoryFields = () => {
  const catEl = document.getElementById('word-category');
  const cat = getLayout(catEl?.value) ? catEl.value : 'noun';
  syncCategoryButtons(cat);
  const layout = getLayout(cat);

  const coreHtml = [
    '<div class="form-section-card">',
    '<div class="form-section-head">',
    '<span class="form-section-title">Core Word</span>',
    '<span class="form-section-badge is-required">Required</span>',
    '</div>',
    layout.core.map(buildSingleFieldHtml).join(''),
    '</div>'
  ].join('');

  const formsHtml = [
    '<div class="form-section-card">',
    '<div class="form-section-head">',
    `<span class="form-section-title">${escapeHtml(layout.formsTitle)}</span>`,
    '<span class="form-section-badge">Optional</span>',
    '</div>',
    '<div class="form-grid-2">',
    layout.forms.map(buildSingleFieldHtml).join(''),
    cat === 'verb'
      ? '<div class="field-group field-span-2"><label for="f-imperative">Imperative</label>' +
        '<input id="f-imperative" type="text" placeholder="e.g. utvikle" autocomplete="off" /></div>'
      : '',
    '</div>',
    '</div>'
  ].join('');

  const extrasHtml = [
    '<div class="form-section-card">',
    '<div class="form-section-head">',
    '<span class="form-section-title">Pronunciation &amp; Example</span>',
    '<span class="form-section-badge">Optional</span>',
    '</div>',
    '<div class="field-group">',
    `<label for="f-${layout.ipaIndex}">Pronunciation (IPA)</label>`,
    `<input id="f-${layout.ipaIndex}" type="text" data-field-index="${layout.ipaIndex}"`,
    ` placeholder="${escapeHtml(layout.ipaPlaceholder)}" autocomplete="off" />`,
    '</div>',
    '<div class="field-group">',
    '<label for="f-ex-no">Example Sentence</label>',
    '<div class="example-pair">',
    '<div class="example-row">',
    '<span class="example-lang-tag is-no">NO</span>',
    `<input id="f-ex-no" type="text" data-example-index="${layout.exampleIndex}" data-example-part="no"`,
    ` placeholder="${escapeHtml(layout.exampleNoPlaceholder)}" autocomplete="off" />`,
    '</div>',
    '<div class="example-row">',
    '<span class="example-lang-tag">EN</span>',
    `<input id="f-ex-en" type="text" data-example-index="${layout.exampleIndex}" data-example-part="en"`,
    ` placeholder="${escapeHtml(layout.exampleEnPlaceholder)}" autocomplete="off" />`,
    '</div>',
    '</div>',
    '</div>',
    '</div>'
  ].join('');

  document.getElementById('dynamic-fields').innerHTML = coreHtml + formsHtml + extrasHtml;
  const imperativeInput = document.getElementById('f-imperative');
  if (imperativeInput) {
    document.getElementById('f-1').addEventListener('change', event => {
      updateCalculatedImperative(imperativeInput, event.target.value);
    });
  }
  updatePreviewSpeakBtn();
  hideAddToast();
  hideSimilarWordBox();
};

const collectAddWordValues = (cat) => {
  const layout = getLayout(cat);
  const values = Array.from({ length: layout ? layout.fieldCount : 0 }, () => '');

  for (const inp of document.querySelectorAll(SINGLE_FIELD_SELECTOR)) {
    const idx = Number(inp.getAttribute('data-field-index'));
    if (!Number.isNaN(idx) && idx >= 0 && idx < values.length) {
      values[idx] = inp.value.trim();
    }
  }

  const exNo = document.getElementById('f-ex-no');
  const exEn = document.getElementById('f-ex-en');
  if (exNo) {
    const exIdx = Number(exNo.getAttribute('data-example-index'));
    const noVal = exNo.value.trim();
    const enVal = exEn ? exEn.value.trim() : '';
    if (!Number.isNaN(exIdx) && exIdx >= 0 && exIdx < values.length) {
      values[exIdx] = (noVal && enVal) ? `${noVal}\n${enVal}` : (noVal || enVal);
    }
  }
  return values;
};

const flashField = (el) => {
  el.classList.remove('field-just-filled');
  void el.offsetWidth;
  el.classList.add('field-just-filled');
};

const populateAddWordFields = (cat, fields, flash) => {
  const layout = getLayout(cat);
  if (!layout || !Array.isArray(fields)) return;

  for (const inp of document.querySelectorAll(SINGLE_FIELD_SELECTOR)) {
    const idx = Number(inp.getAttribute('data-field-index'));
    const val = (!Number.isNaN(idx) && fields[idx]) ? String(fields[idx]) : '';
    inp.value = val;
    inp.classList.remove('is-invalid');
    if (flash && val) flashField(inp);
  }

  const exParsed = parseExampleField(fields[layout.exampleIndex] || '');
  const exNo = document.getElementById('f-ex-no');
  const exEn = document.getElementById('f-ex-en');
  if (exNo) {
    exNo.value = exParsed.norsk;
    if (flash && exParsed.norsk) flashField(exNo);
  }
  if (exEn) {
    exEn.value = exParsed.translation;
    if (flash && exParsed.translation) flashField(exEn);
  }
  updatePreviewSpeakBtn();
};

const autoFillWithGemini = () => {
  const inputEl = document.getElementById('gemini-word-input');
  const btn = document.getElementById('gemini-fill-btn');
  const query = inputEl ? inputEl.value.trim() : '';

  if (!query) {
    showAddToast('Enter a word or phrase to auto-fill.', true);
    inputEl?.focus();
    return;
  }

  hideSimilarWordBox();
  hideAddToast();
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span><span>Filling...</span>';
  }

  const fillTab = currentTab || 'words';
  setSyncBadge('syncing', 'Auto-filling...', fillTab);

  AppApi.generateWordWithGemini(query)
    .then((result) => {
      setSyncBadge('saved', 'Synced', fillTab);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = AI_FILL_BTN_HTML;
      }
      if (!result?.category || !Array.isArray(result.fields)) return;

      if (getLayout(result.category)) {
        syncCategoryButtons(result.category);
        renderCategoryFields();
      }

      populateAddWordFields(result.category, result.fields, true);
      const imperativeInput = document.getElementById('f-imperative');
      if (result.category === 'verb' && imperativeInput) {
        imperativeInput.value = typeof result.imperative === 'string' ? result.imperative.trim() : '';
        updateCalculatedImperative(imperativeInput, result.fields[1]);
        if (imperativeInput.value) flashField(imperativeInput);
      }
      showAddToast(`Filled ${result.category} fields — review and tap Save Word.`, false);
    })
    .catch((err) => {
      setSyncBadge('error', 'Auto-fill failed', fillTab);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = AI_FILL_BTN_HTML;
      }
      showAddToast(err?.message || 'Auto-fill failed.', true);
    });
};

const persistNewWord = (payload) => {
  if (!payload) return;
  const { cat, values, imperativeOptions } = payload;
  const btn = document.getElementById('save-word-btn');
  const saveTab = currentTab || 'words';

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span><span>Saving...</span>';
  hideAddToast();
  setSyncBadge('syncing', 'Saving', saveTab);

  AppApi.addNewVocabularyWord(cat, values, imperativeOptions)
    .then(() => {
      setSyncBadge('saved', 'Saved', saveTab);
      btn.disabled = false;
      btn.innerHTML = ADD_SAVE_BTN_HTML;
      invalidateWordsCache();
      clearPrefetchedNextDeck();
      if (!hasStartedStudySession || !deck.length) loadDeck();
      refreshAchievements();
      const message = `Added "${values[0]} → ${values[1]}" to ${cat}!`;
      resetAddWordForm(true);
      if (saveTab === 'read') {
        closeAddWordSheet();
        showReadToast(message, 'ok', 2200);
      } else {
        showAddToast(message, false);
      }
      if (currentTab === 'words') {
        loadWordsPage(1, true);
      }
      if (typeof onWordAddedInReadTab === 'function') {
        onWordAddedInReadTab();
      }
    })
    .catch((err) => {
      setSyncBadge('error', 'Save error', saveTab);
      btn.disabled = false;
      btn.innerHTML = ADD_SAVE_BTN_HTML;
      showAddToast(err?.message || 'Failed to save word.', true);
    });
};

const confirmSaveWordAnyway = () => {
  if (!pendingWordPayload) return;
  const payload = pendingWordPayload;
  hideSimilarWordBox();
  persistNewWord(payload);
};

const submitNewWord = (e) => {
  e.preventDefault();
  if (isCheckingSimilar) return;

  const cat = document.getElementById('word-category').value;
  const layout = getLayout(cat);
  const values = collectAddWordValues(cat);
  const btn = document.getElementById('save-word-btn');

  // Validate required core fields
  const coreFields = layout ? layout.core : [];
  const missing = coreFields.find((f) => f.required && !values[f.index]);
  if (missing) {
    const missingEl = document.getElementById(`f-${missing.index}`);
    if (missingEl) {
      missingEl.classList.add('is-invalid');
      missingEl.focus();
      missingEl.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }
    showAddToast('Please fill in both English and Norwegian fields.', true);
    return;
  }

  hideSimilarWordBox();
  hideAddToast();
  isCheckingSimilar = true;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span><span>Checking...</span>';

  const imperativeInput = document.getElementById('f-imperative');
  const payload = { cat, values, imperativeOptions: { imperative: imperativeInput?.value } };

  const checkTab = currentTab || 'words';
  setSyncBadge('syncing', 'Checking...', checkTab);

  AppApi.findSimilarVocabularyWords(cat, values)
    .then((matches) => {
      isCheckingSimilar = false;
      if (Array.isArray(matches) && matches.length > 0) {
        setSyncBadge('saved', 'Synced', checkTab);
        btn.disabled = false;
        btn.innerHTML = ADD_SAVE_BTN_HTML;
        pendingWordPayload = payload;
        renderSimilarWords(matches);
        return;
      }
      persistNewWord(payload);
    })
    .catch(() => {
      isCheckingSimilar = false;
      persistNewWord(payload);
    });
};
