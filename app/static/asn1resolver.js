((root, factory) => {
  let core;
  if (typeof module === 'object' && module.exports) core = require('./asn1resolver-core.js');
  else core = root?.Asn1Resolver;

  const api = factory(root, core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Asn1ResolverViewer = api;
})(typeof globalThis !== 'undefined' ? globalThis : undefined, (root, core) => {
  'use strict';

  const VERSION = '0.1.2';
  let defaultInstance;

  function requireBrowserDom() {
    if (!root?.document || !root?.window) {
      throw new Error('ASN.1 Resolver viewer requires a browser DOM. Importing the viewer is supported, but init() must run in a browser.');
    }
    if (!core) throw new Error('Load asn1resolver-core.js before asn1resolver.js.');
  }

  function init(options = {}) {
    requireBrowserDom();
    const mount = resolveMount(options.mount);
    const initialCorpus = core.createPkiComponentCorpus();
    const initialCorpora = [{
      id: 'builtin-pki-components',
      name: 'PkiComponents',
      sourceName: 'Built-in PkiComponents',
      sourceText: core.pkiComponentDefinition,
      corpus: initialCorpus,
      builtin: true
    }];
    let nextCorpusId = 1;
    const state = {
      sourceName: null,
      report: null,
      corpora: cloneCorpora(initialCorpora),
      editingCorpusId: null,
      logs: [],
      selectedCandidate: null,
      selectedSelection: null,
      candidateSelections: [],
      selectedRootCandidates: new Map(),
      selectedSubtreeCandidates: new Map(),
      lastInput: null,
      lastParseOptions: null
    };

    mount.innerHTML = createShellMarkup(options.theme || 'light');
    const elements = collectElements(mount);
    const derEditorApi = options.derEditor || root.DerEditor;
    if (!derEditorApi || typeof derEditorApi.init !== 'function') {
      throw new Error('Load the DerEditor Viewer before initializing ASN.1 Resolver.');
    }
    const derEditorInstance = derEditorApi.init({
      mount: elements.derEditorMount,
      editable: true,
      oidResolver: core.oidResolver,
      newWindowUrl: 'dereditor.html'
    });
    const stopPaneResizers = initializePaneResizers(elements);
    let analysisSequence = 0;
    let pendingSourceName = '';
    let synchronizationQueued = false;

    function addLog(level, label, detail = '') {
      state.logs.push({ time: new Date().toISOString(), level, label, detail });
      if (state.logs.length > 200) state.logs.shift();
      renderLogs(elements.log, state.logs);
    }

    function schemaCorpus() {
      return {
        modules: state.corpora.flatMap((entry) => entry.corpus.modules)
      };
    }

    async function analyzeReport(input, sourceName, parseOptions = {}) {
      const sequence = ++analysisSequence;
      const startedAt = performance.now();
      setStatus(elements.status, `Analyzing ${sourceName} locally…`, 'info');
      state.sourceName = sourceName;
      state.lastInput = input;
      state.lastParseOptions = parseOptions;
      addLog('info', 'analyze', `${sourceName}; ${state.corpora.length} corpus/corpora`);
      try {
        const report = await core.createCandidateReport(input, {
          parseOptions,
          schemaCorpus: schemaCorpus(),
          includeNodes: true,
          includeSubtrees: true,
          includeEmptySubtrees: true,
          maxSubtreeDepth: 5,
          maxSubtreeReports: 100,
          maxResults: 10,
          minScore: 0.2
        });
        if (sequence !== analysisSequence) return report;
        state.report = report;
        state.selectedCandidate = report.roots[0]?.candidates[0] || null;
        state.selectedSelection = null;
        state.selectedRootCandidates.clear();
        state.selectedSubtreeCandidates.clear();
        renderReport(elements, state);
        const candidateCount = report.roots.reduce((sum, reportRoot) => sum + reportRoot.candidates.length, 0);
        const elapsed = Math.max(0, performance.now() - startedAt).toFixed(1);
        setStatus(elements.status, `${candidateCount} root candidate(s) · ${elapsed} ms · local only`, 'success');
        addLog('success', 'candidate report', `${candidateCount} root candidate(s) in ${elapsed} ms`);
        return report;
      } catch (error) {
        if (sequence !== analysisSequence) return null;
        state.report = null;
        state.selectedCandidate = null;
        state.selectedSelection = null;
        elements.candidates.innerHTML = '<p class="ar-empty">No candidates.</p>';
        elements.candidateNotice.textContent = error.message;
        elements.details.textContent = '';
        elements.detailSummary.textContent = 'None';
        setStatus(elements.status, error.message, 'error');
        addLog('error', 'analysis failed', error.message);
        throw error;
      }
    }

    async function refresh() {
      if (state.lastInput === null) return;
      await analyzeReport(state.lastInput, state.sourceName || 'DerEditor document', state.lastParseOptions || {});
    }

    function clearResolverDocument(message = 'Document closed. Load DER or PEM with DerEditor.') {
      analysisSequence += 1;
      state.sourceName = null;
      state.report = null;
      state.selectedCandidate = null;
      state.selectedSelection = null;
      state.candidateSelections.length = 0;
      state.selectedRootCandidates.clear();
      state.selectedSubtreeCandidates.clear();
      state.lastInput = null;
      state.lastParseOptions = null;
      elements.candidates.innerHTML = '<p class="ar-empty">No candidates yet.</p>';
      elements.candidateNotice.textContent = 'Candidate results will appear after input is loaded.';
      elements.details.textContent = 'Select a candidate to inspect its evidence and diagnostics.';
      elements.detailSummary.textContent = 'None';
      setStatus(elements.status, message, 'info');
      addLog('info', 'document closed');
    }

    async function synchronizeDerEditorDocument(sourceName = '') {
      synchronizationQueued = false;
      const bytes = getDerEditorDocumentBytes(derEditorInstance);
      if (!bytes) {
        if (state.lastInput !== null) clearResolverDocument();
        const editorError = derEditorInstance.root.querySelector('#viewer .error')?.textContent?.trim();
        if (editorError) setStatus(elements.status, editorError, 'error');
        return null;
      }

      if (bytesEqual(bytes, state.lastInput)) return state.report;
      const nextSourceName = sourceName || pendingSourceName || state.sourceName || 'DerEditor document';
      pendingSourceName = '';
      return analyzeReport(bytes, nextSourceName, {});
    }

    function queueDerEditorSynchronization() {
      if (synchronizationQueued) return;
      synchronizationQueued = true;
      Promise.resolve().then(() => synchronizeDerEditorDocument().catch(() => {}));
    }

    function rememberDerEditorSource(event) {
      const file = event.target.closest('#fileInput')?.files?.[0] || event.dataTransfer?.files?.[0];
      if (file) pendingSourceName = file.name;
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'load-clipboard-pem') pendingSourceName = 'clipboard.pem';
      if (action === 'load-clipboard-hex') pendingSourceName = 'clipboard.hex';
    }

    async function analyze(input, sourceName = 'input', parseOptions = {}) {
      try {
        const document = core.parseInput(input, parseOptions);
        pendingSourceName = sourceName;
        derEditorInstance.loadBytes(document.encodedBytes, `Loaded ${sourceName}.`);
        return synchronizeDerEditorDocument(sourceName);
      } catch (error) {
        setStatus(elements.status, error.message, 'error');
        addLog('error', 'document load failed', error.message);
        throw error;
      }
    }

    derEditorInstance.root.addEventListener('change', rememberDerEditorSource, true);
    derEditorInstance.root.addEventListener('click', rememberDerEditorSource, true);
    derEditorInstance.root.addEventListener('drop', rememberDerEditorSource, true);
    const derEditorObserver = new root.MutationObserver(queueDerEditorSynchronization);
    derEditorObserver.observe(derEditorInstance.root, { childList: true, subtree: true });
    queueDerEditorSynchronization();

    elements.aboutButton.addEventListener('click', () => {
      showDialog(elements.aboutDialog);
    });
    elements.closeAboutButton.addEventListener('click', () => closeDialog(elements.aboutDialog));

    elements.candidates.addEventListener('click', (event) => {
      const menuToggle = event.target.closest('[data-alternative-menu]');
      if (menuToggle) {
        event.preventDefault();
        event.stopPropagation();
        toggleCandidateAlternativeMenu(elements.candidates, menuToggle);
        return;
      }

      const selectable = event.target.closest('[data-selection-index]');
      if (!selectable || !state.report) return;
      const selection = state.candidateSelections[Number(selectable.dataset.selectionIndex)] || null;
      if (!selection) return;
      if (selectable.dataset.candidateAlternative === 'root') {
        state.selectedRootCandidates.set(Number(selectable.dataset.rootIndex), candidateKey(selection.candidate));
        state.selectedCandidate = selection.candidate;
        renderReport(elements, state);
        return;
      }
      if (selectable.dataset.candidateAlternative === 'subtree') {
        state.selectedSubtreeCandidates.set(selectable.dataset.subtreePath, candidateKey(selection.candidate));
        state.selectedCandidate = selection.candidate;
        renderReport(elements, state);
        return;
      }
      selectCandidate(elements, state, selection, selectable);
    });

    elements.candidates.addEventListener('keydown', (event) => {
      const menuToggle = event.target.closest('[data-alternative-menu]');
      if (!menuToggle || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      toggleCandidateAlternativeMenu(elements.candidates, menuToggle);
    });

    elements.corpusButton.addEventListener('click', () => {
      renderCorpusList(elements.corpusList, state.corpora);
      setCorpusStatus(elements.corpusStatus, `${state.corpora.length} corpus/corpora active.`);
      showDialog(elements.corpusDialog);
    });
    elements.closeCorpusButton.addEventListener('click', () => closeDialog(elements.corpusDialog));
    elements.saveCorporaButton.addEventListener('click', () => {
      const contents = JSON.stringify(createSavedCorporaFile(state.corpora), null, 2);
      void saveTextAsFile('corpora.json', contents).then((fileName) => {
        setCorpusStatus(elements.corpusStatus, `Saved ${state.corpora.length} corpus/corpora to ${fileName}.`, 'success');
        addLog('success', 'corpora saved', `${fileName}; ${state.corpora.length} corpus/corpora`);
      }).catch((error) => {
        if (error?.name === 'AbortError') {
          setCorpusStatus(elements.corpusStatus, 'Save canceled.');
          return;
        }
        setCorpusStatus(elements.corpusStatus, error.message, 'error');
        addLog('error', 'corpora save failed', error.message);
      });
    });
    elements.loadCorporaButton.addEventListener('click', () => {
      elements.corporaJsonFile.value = '';
      elements.corporaJsonFile.click();
    });
    elements.corporaJsonFile.addEventListener('change', () => {
      const file = elements.corporaJsonFile.files?.[0];
      if (!file) return;
      void file.text().then((source) => {
        state.corpora = parseSavedCorporaFile(source, file.name, () => `corpus-${nextCorpusId++}`);
        renderCorpusList(elements.corpusList, state.corpora);
        setCorpusStatus(elements.corpusStatus, `Loaded ${state.corpora.length} corpus/corpora from ${file.name}.`, 'success');
        addLog('success', 'corpora loaded', `${file.name}; ${state.corpora.length} corpus/corpora`);
        return refresh();
      }).catch((error) => {
        setCorpusStatus(elements.corpusStatus, error.message, 'error');
        addLog('error', 'corpora load failed', error.message);
      });
    });
    elements.addCorpusButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const willOpen = elements.addCorpusMenu.hidden;
      closeCorpusAddMenu(elements);
      elements.addCorpusMenu.hidden = !willOpen;
      elements.addCorpusButton.setAttribute('aria-expanded', String(willOpen));
    });
    elements.addCorpusFromFileButton.addEventListener('click', () => {
      closeCorpusAddMenu(elements);
      elements.corpusFile.value = '';
      elements.corpusFile.click();
    });
    elements.corpusFile.addEventListener('change', () => {
      const file = elements.corpusFile.files?.[0];
      if (!file) return;
      void file.text().then((source) => {
        return addCorpusFromSource(file.name.replace(/\.[^.]+$/, '') || file.name, file.name, source);
      }).catch((error) => {
        setCorpusStatus(elements.corpusStatus, error.message, 'error');
        addLog('error', 'corpus file failed', error.message);
      });
    });
    elements.addCorpusFromClipboardButton.addEventListener('click', () => {
      closeCorpusAddMenu(elements);
      void readClipboardText(root).then((source) => {
        return addCorpusFromSource('Clipboard Corpus', 'Clipboard', source);
      }).catch((error) => {
        setCorpusStatus(elements.corpusStatus, error.message, 'error');
        addLog('error', 'corpus clipboard failed', error.message);
      });
    });
    elements.corpusDialog.addEventListener('click', (event) => {
      if (!event.target.closest('.ar-corpus-add')) closeCorpusAddMenu(elements);
    });
    elements.corpusList.addEventListener('click', (event) => {
      const editButton = event.target.closest('[data-edit-corpus]');
      if (editButton) {
        openCorpusEditDialog(editButton.dataset.editCorpus);
        return;
      }
      const removeButton = event.target.closest('[data-remove-corpus]');
      if (!removeButton) return;
      const index = state.corpora.findIndex((entry) => entry.id === removeButton.dataset.removeCorpus);
      if (index < 0) return;
      const [entry] = state.corpora.splice(index, 1);
      renderCorpusList(elements.corpusList, state.corpora);
      setCorpusStatus(elements.corpusStatus, `Removed ${entry.name}.`, 'success');
      addLog('info', 'corpus removed', entry.name);
      void refresh().catch(() => {});
    });
    elements.revertCorporaButton.addEventListener('click', () => {
      state.corpora = cloneCorpora(initialCorpora);
      renderCorpusList(elements.corpusList, state.corpora);
      setCorpusStatus(elements.corpusStatus, 'Restored the initial built-in corpora.', 'success');
      addLog('info', 'corpora reverted', 'Built-in PkiComponents corpus only');
      void refresh().catch(() => {});
    });
    elements.cancelCorpusEditButton.addEventListener('click', closeCorpusEditDialog);
    elements.cancelCorpusEditHeaderButton.addEventListener('click', closeCorpusEditDialog);
    elements.corpusEditForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const entry = state.corpora.find((corpusEntry) => corpusEntry.id === state.editingCorpusId);
      if (!entry) return;
      const name = elements.corpusName.value.trim();
      const sourceText = elements.corpusSource.value;
      try {
        if (!name) throw new Error('Corpus name is required.');
        if (!sourceText.trim()) throw new Error('ASN.1 definition source is required.');
        if (state.corpora.some((corpusEntry) => corpusEntry.id !== entry.id && corpusEntry.name.toLowerCase() === name.toLowerCase())) {
          throw new Error(`Corpus name ${name} is already in use.`);
        }
        const corpus = core.parseAsn1DefinitionCorpus(sourceText);
        Object.assign(entry, { name, sourceText, corpus });
        renderCorpusList(elements.corpusList, state.corpora);
        setCorpusStatus(elements.corpusStatus, `Saved ${name}.`, 'success');
        addLog('success', 'corpus edited', `${name}; ${formatCorpusStats(entry)}`);
        closeCorpusEditDialog();
        void refresh().catch(() => {});
      } catch (error) {
        setCorpusStatus(elements.corpusEditStatus, error.message, 'error');
        addLog('error', 'corpus edit failed', error.message);
      }
    });

    async function addCorpusFromSource(name, sourceName, sourceText) {
      name = name.trim();
      if (!name) throw new Error('Corpus name is required.');
      if (!sourceText.trim()) throw new Error('ASN.1 definition source is required.');
      if (state.corpora.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`Corpus name ${name} is already in use.`);
      }
      const corpus = core.parseAsn1DefinitionCorpus(sourceText);
      const entry = { id: `corpus-${nextCorpusId++}`, name, sourceName, sourceText, corpus, builtin: false };
      state.corpora.push(entry);
      renderCorpusList(elements.corpusList, state.corpora);
      setCorpusStatus(elements.corpusStatus, `Added ${name}.`, 'success');
      addLog('success', 'corpus added', `${name}; ${formatCorpusStats(entry)} from ${sourceName}`);
      await refresh();
    }

    function openCorpusEditDialog(id) {
      const entry = state.corpora.find((corpusEntry) => corpusEntry.id === id);
      if (!entry) return;
      state.editingCorpusId = id;
      elements.corpusEditTitle.textContent = `Edit ${entry.name}`;
      elements.corpusName.value = entry.name;
      elements.corpusSource.value = entry.sourceText;
      setCorpusStatus(elements.corpusEditStatus, `${formatCorpusStats(entry)} from ${entry.sourceName}.`);
      showDialog(elements.corpusEditDialog);
      elements.corpusName.focus();
    }

    function closeCorpusEditDialog() {
      state.editingCorpusId = null;
      closeDialog(elements.corpusEditDialog);
    }

    elements.clearLogButton.addEventListener('click', () => {
      state.logs.length = 0;
      renderLogs(elements.log, state.logs);
    });

    const close = () => {
      derEditorObserver.disconnect();
      derEditorInstance.close();
      stopPaneResizers();
      mount.innerHTML = '';
      state.report = null;
      state.lastInput = null;
    };

    setStatus(elements.status, 'Load DER or PEM with DerEditor. Resolver analysis runs locally after each change.', 'info');
    addLog('info', 'viewer initialized', `ASN.1 Resolver ${VERSION}; Core ${core.VERSION}; DerEditor ${derEditorApi.version}`);

    return Object.freeze({
      get report() {
        return state.report;
      },
      get sourceName() {
        return state.sourceName;
      },
      get corpora() {
        return state.corpora.map((entry) => ({ name: entry.name, builtin: entry.builtin }));
      },
      analyze,
      close,
      derEditor: derEditorInstance,
      root: mount
    });
  }

  function createShellMarkup(theme) {
    return `
      <main class="ar-shell" data-theme="${escapeHtml(theme)}">
        <nav class="ar-toolbar" aria-label="Application toolbar">
          <div class="ar-brand"><strong>ASN.1 Resolver</strong></div>
          <button id="arCorpusButton" type="button">Corpora</button>
          <button id="arAboutButton" type="button">About</button>
        </nav>
        <section class="ar-workspace" aria-label="ASN.1 Resolver workspace">
          <section id="arDocumentPane" class="ar-pane ar-document-pane" aria-label="DerEditor Viewer">
            <div id="arDerEditorMount" class="ar-dereditor-host" data-dereditor-theme="${escapeHtml(theme)}"></div>
          </section>
          <div id="arWorkspaceResizer" class="ar-workspace-divider" role="separator" aria-label="Resize document and candidates" aria-controls="arDocumentPane arCandidatePane" aria-orientation="vertical" aria-valuemin="280" tabindex="0"></div>
          <section id="arCandidatePane" class="ar-pane ar-candidate-pane">
            <header class="ar-pane-menu"><h2>Candidates</h2></header>
            <div class="ar-candidate-split">
              <div id="arCandidates" class="ar-scroll ar-candidate-tree" aria-label="Candidate tree"><p class="ar-empty">No candidates yet.</p></div>
            </div>
            <div id="arCandidateNotice" class="ar-notice" role="status">Candidate results will appear after input is loaded.</div>
          </section>
        </section>
        <div id="arSelectedPaneResizer" class="ar-pane-divider" role="separator" aria-label="Resize selected candidate" aria-controls="arDetailPane" aria-orientation="horizontal" aria-valuemin="150" tabindex="0"></div>
        <section id="arDetailPane" class="ar-detail-pane" aria-label="Selected candidate details">
          <header class="ar-selected-header">
            <strong>Selected candidate</strong>
            <span id="arSelectedCandidateSummary">None</span>
          </header>
          <div id="arDetails" class="ar-selected-detail">Select a candidate to inspect evidence, diagnostics, ambiguities, matched paths, and bytes.</div>
        </section>
        <div id="arLogPaneResizer" class="ar-pane-divider" role="separator" aria-label="Resize local API log" aria-controls="arLogPane" aria-orientation="horizontal" aria-valuemin="86" tabindex="0"></div>
        <section id="arLogPane" class="ar-log-pane" aria-label="Local API log">
          <header class="ar-log-menu"><strong>Local API log</strong><button id="arClearLogButton" type="button">Clear</button></header>
          <div id="arLog" class="ar-log"></div>
        </section>
        <footer id="arStatus" class="ar-status" role="status"></footer>
        <dialog id="arAboutDialog" class="ar-about-dialog">
          <section>
            <div>
              <p class="ar-dialog-name">ASN.1 Resolver</p>
              <p class="ar-dialog-detail">Version ${VERSION} · Core ${escapeHtml(core.VERSION)}</p>
            </div>
            <p class="ar-dialog-description">Resolve ASN.1 definition candidates locally with deterministic evidence and no document upload.</p>
            <form method="dialog"><button id="arCloseAboutButton" type="button">Close</button></form>
          </section>
        </dialog>
        <dialog id="arCorpusDialog" class="ar-corpus-dialog">
          <section class="ar-corpora-panel">
            <header class="ar-corpora-header">
              <div>
                <p class="ar-corpora-name">Corpora</p>
                <p class="ar-corpora-detail">Manage the ASN.1 definition corpora used for candidate resolution.</p>
              </div>
              <div class="ar-corpora-header-actions">
                <button id="arLoadCorporaButton" type="button">Load</button>
                <button id="arSaveCorporaButton" type="button">Save</button>
                <button id="arCloseCorpusButton" type="button" aria-label="Close Corpora">Close</button>
              </div>
            </header>
            <div class="ar-corpora-actions">
              <div class="ar-corpus-add">
                <button id="arAddCorpusButton" type="button" aria-haspopup="true" aria-expanded="false">Add</button>
                <div id="arAddCorpusMenu" class="ar-corpus-add-menu" role="menu" hidden>
                  <button id="arAddCorpusFromFileButton" type="button" role="menuitem">from File</button>
                  <button id="arAddCorpusFromClipboardButton" type="button" role="menuitem">from Clipboard</button>
                </div>
              </div>
              <button id="arRevertCorporaButton" type="button">Revert</button>
            </div>
            <div id="arCorpusList" class="ar-corpus-list" aria-label="Managed corpora"></div>
            <p id="arCorpusStatus" class="ar-corpus-status" role="status"></p>
            <input id="arCorpusFile" type="file" accept=".asn,.asn1,.txt,text/plain" hidden>
            <input id="arCorporaJsonFile" type="file" accept=".json,application/json" hidden>
          </section>
        </dialog>
        <dialog id="arCorpusEditDialog" class="ar-corpus-edit-dialog">
          <form id="arCorpusEditForm" class="ar-corpus-edit-panel" method="dialog">
            <header class="ar-corpora-header">
              <div>
                <p id="arCorpusEditTitle" class="ar-corpora-name">Edit Corpus</p>
                <p class="ar-corpora-detail">Save validates the ASN.1 definitions before applying them.</p>
              </div>
              <button id="arCancelCorpusEditHeaderButton" type="button" aria-label="Cancel editing">Close</button>
            </header>
            <label class="ar-corpus-field">
              <span>Name</span>
              <input id="arCorpusName" type="text" autocomplete="off" required>
            </label>
            <label class="ar-corpus-field ar-corpus-source-field">
              <span>ASN.1 definitions</span>
              <textarea id="arCorpusSource" spellcheck="false" required></textarea>
            </label>
            <p id="arCorpusEditStatus" class="ar-corpus-status" role="status"></p>
            <footer class="ar-corpus-edit-actions">
              <button id="arCancelCorpusEditButton" type="button">Cancel</button>
              <button id="arSaveCorpusEditButton" type="submit">Save</button>
            </footer>
          </form>
        </dialog>
      </main>`;
  }

  function getDerEditorDocumentBytes(instance) {
    const tree = instance.root.querySelector('#viewer > .tree');
    if (!tree) return null;
    const chunks = Array.from(tree.children).map((details) => {
      const icon = details.querySelector('summary .icon[data-node-id]');
      return icon ? instance.getNodeBytes(icon.dataset.nodeId) : new Uint8Array();
    }).filter((bytes) => bytes.length > 0);
    if (chunks.length === 0) return null;
    const result = new Uint8Array(chunks.reduce((total, bytes) => total + bytes.length, 0));
    let offset = 0;
    for (const bytes of chunks) {
      result.set(bytes, offset);
      offset += bytes.length;
    }
    return result;
  }

  function bytesEqual(left, right) {
    if (!(left instanceof Uint8Array) || !(right instanceof Uint8Array) || left.length !== right.length) return false;
    return left.every((value, index) => value === right[index]);
  }

  function collectElements(mount) {
    const get = (selector) => {
      const element = mount.querySelector(selector);
      if (!element) throw new Error(`Viewer element ${selector} is missing.`);
      return element;
    };
    return {
      shell: get('.ar-shell'), workspace: get('.ar-workspace'),
      corpusButton: get('#arCorpusButton'),
      aboutButton: get('#arAboutButton'), aboutDialog: get('#arAboutDialog'),
      closeAboutButton: get('#arCloseAboutButton'),
      documentPane: get('#arDocumentPane'), derEditorMount: get('#arDerEditorMount'),
      candidatePane: get('#arCandidatePane'), candidates: get('#arCandidates'),
      candidateNotice: get('#arCandidateNotice'),
      workspaceResizer: get('#arWorkspaceResizer'), selectedPaneResizer: get('#arSelectedPaneResizer'),
      logPaneResizer: get('#arLogPaneResizer'), detailPane: get('#arDetailPane'),
      logPane: get('#arLogPane'), details: get('#arDetails'), log: get('#arLog'),
      detailSummary: get('#arSelectedCandidateSummary'),
      clearLogButton: get('#arClearLogButton'), status: get('#arStatus'),
      corpusDialog: get('#arCorpusDialog'),
      loadCorporaButton: get('#arLoadCorporaButton'), saveCorporaButton: get('#arSaveCorporaButton'),
      closeCorpusButton: get('#arCloseCorpusButton'), corpusList: get('#arCorpusList'),
      addCorpusButton: get('#arAddCorpusButton'), addCorpusMenu: get('#arAddCorpusMenu'),
      addCorpusFromFileButton: get('#arAddCorpusFromFileButton'),
      addCorpusFromClipboardButton: get('#arAddCorpusFromClipboardButton'),
      revertCorporaButton: get('#arRevertCorporaButton'), corpusStatus: get('#arCorpusStatus'),
      corpusFile: get('#arCorpusFile'), corporaJsonFile: get('#arCorporaJsonFile'),
      corpusEditDialog: get('#arCorpusEditDialog'), corpusEditForm: get('#arCorpusEditForm'),
      corpusEditTitle: get('#arCorpusEditTitle'), corpusName: get('#arCorpusName'),
      corpusSource: get('#arCorpusSource'), corpusEditStatus: get('#arCorpusEditStatus'),
      cancelCorpusEditButton: get('#arCancelCorpusEditButton'),
      cancelCorpusEditHeaderButton: get('#arCancelCorpusEditHeaderButton')
    };
  }

  function initializePaneResizers(elements) {
    const stopResizers = [
      initializeWorkspaceResizer(elements),
      initializeSelectedPaneResizer(elements),
      initializeLogPaneResizer(elements)
    ];
    return () => {
      for (const stopResizer of stopResizers) stopResizer();
    };
  }

  function initializeWorkspaceResizer(elements) {
    return initializeResizableSeparator({
      separator: elements.workspaceResizer,
      shell: elements.shell,
      resizingClass: 'ar-resizing-columns',
      pointerAxis: 'clientX',
      pointerDirection: 1,
      decreaseKey: 'ArrowLeft',
      increaseKey: 'ArrowRight',
      getValue: () => {
        const pane = elements.documentPane.getBoundingClientRect();
        const separator = elements.workspaceResizer.getBoundingClientRect();
        return separator.left - pane.left;
      },
      getBounds: () => {
        const style = root.window.getComputedStyle(elements.workspace);
        const padding = parseCssPixels(style.paddingLeft) + parseCssPixels(style.paddingRight);
        const available = elements.workspace.clientWidth - padding - elements.workspaceResizer.offsetWidth;
        return { min: 280, max: Math.max(280, available - 320) };
      },
      setValue: (value) => elements.shell.style.setProperty('--ar-document-width', `${Math.round(value)}px`)
    });
  }

  function initializeSelectedPaneResizer(elements) {
    return initializeResizableSeparator({
      separator: elements.selectedPaneResizer,
      shell: elements.shell,
      resizingClass: 'ar-resizing-rows',
      pointerAxis: 'clientY',
      pointerDirection: -1,
      decreaseKey: 'ArrowDown',
      increaseKey: 'ArrowUp',
      getValue: () => elements.detailPane.offsetHeight,
      getBounds: () => {
        const minimums = getPaneMinimums();
        const occupied = elements.workspace.offsetTop + minimums.workspace
          + elements.selectedPaneResizer.offsetHeight + elements.logPaneResizer.offsetHeight
          + elements.logPane.offsetHeight + elements.status.offsetHeight;
        return { min: minimums.selected, max: Math.max(minimums.selected, elements.shell.clientHeight - occupied) };
      },
      setValue: (value) => elements.shell.style.setProperty('--ar-selected-height', `${Math.round(value)}px`)
    });
  }

  function initializeLogPaneResizer(elements) {
    return initializeResizableSeparator({
      separator: elements.logPaneResizer,
      shell: elements.shell,
      resizingClass: 'ar-resizing-rows',
      pointerAxis: 'clientY',
      pointerDirection: -1,
      decreaseKey: 'ArrowDown',
      increaseKey: 'ArrowUp',
      getValue: () => elements.logPane.offsetHeight,
      getBounds: () => {
        const minimums = getPaneMinimums();
        const occupied = elements.workspace.offsetTop + minimums.workspace
          + elements.selectedPaneResizer.offsetHeight + elements.detailPane.offsetHeight
          + elements.logPaneResizer.offsetHeight + elements.status.offsetHeight;
        return { min: minimums.log, max: Math.max(minimums.log, elements.shell.clientHeight - occupied) };
      },
      setValue: (value) => elements.shell.style.setProperty('--ar-log-height', `${Math.round(value)}px`)
    });
  }

  function initializeResizableSeparator(options) {
    const { separator, shell } = options;
    const ownerDocument = separator.ownerDocument;
    let currentValue = null;
    let stopDragging = null;
    let animationFrame = null;

    const updateAria = (value, bounds) => {
      separator.setAttribute('aria-valuemin', String(Math.round(bounds.min)));
      separator.setAttribute('aria-valuemax', String(Math.round(bounds.max)));
      separator.setAttribute('aria-valuenow', String(Math.round(value)));
    };
    const applyValue = (requestedValue) => {
      const bounds = options.getBounds();
      const value = clampNumber(requestedValue, bounds.min, bounds.max);
      currentValue = value;
      options.setValue(value);
      updateAria(value, bounds);
    };
    const synchronize = () => {
      if (separator.getClientRects().length === 0) return;
      if (currentValue !== null) {
        applyValue(currentValue);
        return;
      }
      const bounds = options.getBounds();
      updateAria(clampNumber(options.getValue(), bounds.min, bounds.max), bounds);
    };
    const onKeyDown = (event) => {
      const bounds = options.getBounds();
      const value = options.getValue();
      let nextValue;
      if (event.key === options.decreaseKey) nextValue = value - 16;
      else if (event.key === options.increaseKey) nextValue = value + 16;
      else if (event.key === 'Home') nextValue = bounds.min;
      else if (event.key === 'End') nextValue = bounds.max;
      else return;
      event.preventDefault();
      applyValue(nextValue);
    };
    const onPointerDown = (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      if (stopDragging) stopDragging();
      const startPosition = event[options.pointerAxis];
      const startValue = options.getValue();
      shell.classList.add(options.resizingClass);
      const onPointerMove = (moveEvent) => {
        const delta = (moveEvent[options.pointerAxis] - startPosition) * options.pointerDirection;
        applyValue(startValue + delta);
      };
      const finish = () => {
        ownerDocument.removeEventListener('pointermove', onPointerMove);
        ownerDocument.removeEventListener('pointerup', finish);
        ownerDocument.removeEventListener('pointercancel', finish);
        shell.classList.remove(options.resizingClass);
        stopDragging = null;
      };
      stopDragging = finish;
      ownerDocument.addEventListener('pointermove', onPointerMove);
      ownerDocument.addEventListener('pointerup', finish);
      ownerDocument.addEventListener('pointercancel', finish);
    };

    separator.addEventListener('pointerdown', onPointerDown);
    separator.addEventListener('keydown', onKeyDown);
    root.window.addEventListener('resize', synchronize);
    animationFrame = root.window.requestAnimationFrame(synchronize);

    return () => {
      if (stopDragging) stopDragging();
      if (animationFrame !== null) root.window.cancelAnimationFrame(animationFrame);
      separator.removeEventListener('pointerdown', onPointerDown);
      separator.removeEventListener('keydown', onKeyDown);
      root.window.removeEventListener('resize', synchronize);
    };
  }

  function getPaneMinimums() {
    if (root.window.matchMedia('(max-height: 720px)').matches) {
      return { workspace: 180, selected: 110, log: 72 };
    }
    return { workspace: 220, selected: 150, log: 86 };
  }

  function parseCssPixels(value) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function clampNumber(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function renderReport(elements, state) {
    const roots = state.report?.roots || [];
    state.candidateSelections = [];
    elements.candidates.innerHTML = roots.length === 0
      ? '<p class="ar-empty">No root TLV nodes were parsed.</p>'
      : roots.map((reportRoot) => renderRootCandidateNode(reportRoot, state)).join('');

    const selectedSelection = state.candidateSelections.find((selection) => selection.candidate === state.selectedCandidate)
      || state.candidateSelections[0]
      || null;
    const selectedElement = selectedSelection
      ? elements.candidates.querySelector(`[data-selection-index="${selectedSelection.index}"]`)
      : null;
    if (selectedSelection && selectedElement) selectCandidate(elements, state, selectedSelection, selectedElement);
    else renderCandidateDetails(elements.details, elements.detailSummary, null);

    const rootCandidateCount = roots.reduce((sum, reportRoot) => sum + reportRoot.candidates.length, 0);
    const subtreeCount = roots.reduce((sum, reportRoot) => sum + (reportRoot.subtrees || []).length, 0);
    elements.candidateNotice.textContent = `Resolved ${rootCandidateCount} root candidate(s) across ${roots.length} root node(s); ${subtreeCount} subtree report(s) using ${state.corpora.length} corpus/corpora.`;
  }

  function renderRootCandidateNode(reportRoot, state) {
    const subtrees = buildCandidateSubtreeTree(reportRoot.subtrees || []);
    const candidate = selectMappedCandidate(reportRoot.candidates, state.selectedRootCandidates.get(reportRoot.index));
    if (!candidate) {
      return `<details class="ar-tree-node" open>
        ${renderCandidateSummary(`Root ${reportRoot.index + 1}`, 'No candidates', null, subtrees.length > 0)}
        ${renderCandidateChildren(subtrees, state)}
      </details>`;
    }

    const context = `Root ${reportRoot.index + 1}`;
    const selection = registerCandidateSelection(state, candidate, context, reportRoot.node?.encodedBytes);
    const alternatives = renderCandidateAlternatives(reportRoot.candidates, candidate, state, {
      kind: 'root',
      rootIndex: reportRoot.index,
      context,
      bytes: reportRoot.node?.encodedBytes,
      menuId: `ar-root-alternatives-${reportRoot.index}`
    });
    const hasChildren = subtrees.length > 0;
    const note = `${context} · ${formatCandidateScore(candidate.score)} · ${candidate.confidence}`;
    return `<details class="ar-tree-node ar-candidate-node">
      ${renderCandidateSummary(formatCandidateName(candidate), note, selection.index, hasChildren, alternatives)}
      ${renderCandidateChildren(subtrees, state)}
    </details>`;
  }

  function renderCandidateChildren(nodes, state) {
    if (nodes.length === 0) return '';
    return `<div class="ar-tree-children">${nodes.map((node) => renderSubtreeCandidateNode(node, state)).join('')}</div>`;
  }

  function renderSubtreeCandidateNode(node, state) {
    const { subtree, children } = node;
    const candidate = selectMappedCandidate(subtree.candidates, state.selectedSubtreeCandidates.get(subtree.path));
    if (!candidate) {
      return `<details class="ar-tree-node ar-subtree-node" open>
        ${renderCandidateSummary(subtree.features.tagName, `${subtree.path} · No candidates`, null, children.length > 0)}
        ${renderCandidateChildren(children, state)}
      </details>`;
    }

    const context = `Subtree ${subtree.path}`;
    const selection = registerCandidateSelection(state, candidate, context, subtree.node?.encodedBytes);
    const menuId = `ar-subtree-alternatives-${state.candidateSelections.length}-${safeDomId(subtree.path)}`;
    const alternatives = renderCandidateAlternatives(subtree.candidates, candidate, state, {
      kind: 'subtree',
      subtreePath: subtree.path,
      context,
      bytes: subtree.node?.encodedBytes,
      menuId
    });
    const note = `${subtree.path} · ${formatCandidateScore(candidate.score)} · ${candidate.confidence}`;
    return `<details class="ar-tree-node ar-subtree-node">
      ${renderCandidateSummary(formatCandidateName(candidate), note, selection.index, children.length > 0, alternatives)}
      ${renderCandidateChildren(children, state)}
    </details>`;
  }

  function renderCandidateSummary(label, note, selectionIndex, hasChildren, alternatives = '') {
    const selectionAttributes = selectionIndex === null
      ? ''
      : ` data-selection-index="${selectionIndex}" tabindex="0"`;
    const leafClass = hasChildren ? '' : ' ar-tree-leaf';
    return `<summary class="${leafClass.trim()}"${selectionAttributes}>
      <span class="ar-disclosure${hasChildren ? '' : ' ar-disclosure-hidden'}" aria-hidden="true"></span>
      ${renderCandidateIcon(hasChildren, alternatives)}
      <span class="ar-tree-label">${escapeHtml(label)}</span>
      <span class="ar-tree-note">${escapeHtml(note)}</span>
      ${alternatives}
    </summary>`;
  }

  function renderCandidateIcon(hasChildren, alternatives) {
    const icon = `<span class="ar-tree-icon ar-tree-icon-${hasChildren ? 'branch' : 'leaf'}" aria-hidden="true"></span>`;
    if (!alternatives) return `<span class="ar-tree-icon-slot">${icon}</span>`;
    const menuId = alternatives.match(/id="([^"]+)"/)?.[1] || '';
    return `<span class="ar-tree-icon-action" role="button" tabindex="0" aria-label="Choose another candidate" aria-controls="${menuId}" aria-expanded="false" data-alternative-menu="${menuId}">${icon}</span>`;
  }

  function renderCandidateAlternatives(candidates, selectedCandidate, state, options) {
    const alternatives = candidates.filter((candidate) => candidate !== selectedCandidate);
    if (alternatives.length === 0) return '';
    const items = alternatives.map((candidate) => {
      const selection = registerCandidateSelection(state, candidate, options.context, options.bytes);
      const location = options.kind === 'root'
        ? `data-candidate-alternative="root" data-root-index="${options.rootIndex}"`
        : `data-candidate-alternative="subtree" data-subtree-path="${escapeHtml(options.subtreePath)}"`;
      return `<button type="button" class="ar-tree-item ar-candidate-item" role="menuitem" data-selection-index="${selection.index}" ${location} aria-pressed="false">
        <span class="ar-tree-checkmark" aria-hidden="true"></span>
        <span class="ar-tree-label">${escapeHtml(formatCandidateName(candidate))}</span>
        <span class="ar-tree-note">${formatCandidateScore(candidate.score)}</span>
      </button>`;
    }).join('');
    return `<div id="${options.menuId}" class="ar-tree-alternatives" role="menu" hidden>${items}</div>`;
  }

  function registerCandidateSelection(state, candidate, context, bytes) {
    const selection = {
      index: state.candidateSelections.length,
      candidate,
      context,
      bytes: bytes instanceof Uint8Array ? bytes : null
    };
    state.candidateSelections.push(selection);
    return selection;
  }

  function selectCandidate(elements, state, selection, selectedElement) {
    state.selectedCandidate = selection.candidate;
    state.selectedSelection = selection;
    renderCandidateDetails(elements.details, elements.detailSummary, selection);
    for (const candidateElement of elements.candidates.querySelectorAll('[data-selection-index]')) {
      const selected = candidateElement === selectedElement;
      candidateElement.classList.toggle('ar-tree-selected', selected);
      if (candidateElement.matches('button')) candidateElement.setAttribute('aria-pressed', String(selected));
      else if (selected) candidateElement.setAttribute('aria-current', 'true');
      else candidateElement.removeAttribute('aria-current');
    }
    closeCandidateAlternativeMenus(elements.candidates);
  }

  function toggleCandidateAlternativeMenu(container, toggle) {
    const menu = container.querySelector(`#${toggle.dataset.alternativeMenu}`);
    if (!menu) return;
    const willOpen = menu.hidden;
    closeCandidateAlternativeMenus(container, menu);
    menu.hidden = !willOpen;
    toggle.setAttribute('aria-expanded', String(willOpen));
  }

  function closeCandidateAlternativeMenus(container, except = null) {
    for (const menu of container.querySelectorAll('.ar-tree-alternatives')) {
      if (menu === except) continue;
      menu.hidden = true;
      const toggle = container.querySelector(`[data-alternative-menu="${menu.id}"]`);
      toggle?.setAttribute('aria-expanded', 'false');
    }
  }

  function buildCandidateSubtreeTree(subtrees) {
    const nodes = new Map(subtrees.map((subtree) => [subtree.path, { subtree, children: [] }]));
    const roots = [];
    for (const node of nodes.values()) {
      const parent = nodes.get(parentCandidatePath(node.subtree.path));
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    const prune = (node) => {
      node.children = node.children.map(prune).filter(Boolean).sort(compareSubtreeNodes);
      return node.subtree.candidates.length > 0 || node.children.length > 0 ? node : null;
    };
    return roots.map(prune).filter(Boolean).sort(compareSubtreeNodes);
  }

  function parentCandidatePath(path) {
    const separator = path.lastIndexOf('.');
    return separator > 0 ? path.slice(0, separator) : '';
  }

  function compareSubtreeNodes(left, right) {
    return left.subtree.path.localeCompare(right.subtree.path, undefined, { numeric: true });
  }

  function selectMappedCandidate(candidates, key) {
    return candidates.find((candidate) => candidateKey(candidate) === key) || candidates[0] || null;
  }

  function candidateKey(candidate) {
    return `${candidate.moduleName}.${candidate.typeName}`;
  }

  function formatCandidateName(candidate) {
    return `${candidate.moduleName}.${candidate.typeName}`;
  }

  function formatCandidateScore(score) {
    return `${Math.round(score * 100)}%`;
  }

  function safeDomId(value) {
    return String(value).replace(/[^a-zA-Z0-9_-]+/g, '-');
  }

  function renderCandidateDetails(target, summary, selection) {
    target.innerHTML = '';
    if (!selection) {
      target.textContent = 'Select a candidate to inspect evidence, diagnostics, ambiguities, matched paths, and bytes.';
      summary.textContent = 'None';
      return;
    }
    const { candidate } = selection;
    summary.textContent = `${selection.context} · ${formatCandidateName(candidate)} · ${formatCandidateScore(candidate.score)} · ${candidate.confidence}`;
    target.append(
      createCandidateDetailCard('Evidence', candidate.evidence.slice(0, 8).join('\n') || 'No evidence.'),
      createCandidateDetailCard('Diagnostics', candidate.diagnostics.slice(0, 8).map((diagnostic) => `${diagnostic.severity}: ${diagnostic.message}`).join('\n') || 'No diagnostics.'),
      createCandidateDetailCard('Ambiguities', candidate.ambiguities.slice(0, 8).join('\n') || 'No ambiguities.'),
      createCandidateDetailCard('Matched paths', candidate.matchedPaths.slice(0, 12).map((path) => `${path.nodePath} -> ${path.schemaPath}`).join('\n') || 'No matched paths.'),
      createCandidateDetailCard('Selected bytes', formatSelectedCandidateBytes(selection), true)
    );
  }

  function createCandidateDetailCard(label, value, bytes = false) {
    const section = root.document.createElement('section');
    section.className = `ar-key-value${bytes ? ' ar-key-value-bytes' : ''}`;
    const heading = root.document.createElement('h3');
    heading.textContent = label;
    const content = root.document.createElement('pre');
    content.textContent = value;
    section.append(heading, content);
    return section;
  }

  function formatSelectedCandidateBytes(selection) {
    if (!selection.bytes || selection.bytes.length === 0) return `${selection.context}: encoded bytes are not available.`;
    return Array.from(selection.bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function renderLogs(target, logs) {
    target.innerHTML = logs.length === 0 ? '<p class="ar-empty">Log cleared.</p>' : logs.map((entry) => `
      <div class="ar-log-row" data-level="${entry.level}">
        <time>${escapeHtml(entry.time.slice(11, 23))}</time>
        <strong>${escapeHtml(entry.label)}</strong>
        <span>${escapeHtml(entry.detail)}</span>
      </div>`).join('');
    target.scrollTop = target.scrollHeight;
  }

  function renderCorpusList(target, corpora) {
    if (corpora.length === 0) {
      target.innerHTML = '<p class="ar-corpus-empty">No corpora are active. Revert restores the built-in PkiComponents corpus.</p>';
      return;
    }
    target.innerHTML = corpora.map((entry) => `
      <article class="ar-corpus-row">
        <div class="ar-corpus-row-summary">
          <strong>${escapeHtml(entry.name)}</strong>
          <span>${entry.builtin ? 'Built-in' : 'Custom'} · ${escapeHtml(formatCorpusStats(entry))} · ${escapeHtml(entry.sourceName)}</span>
        </div>
        <div class="ar-corpus-row-actions">
          <button type="button" data-edit-corpus="${escapeHtml(entry.id)}">Edit</button>
          <button type="button" data-remove-corpus="${escapeHtml(entry.id)}">Remove</button>
        </div>
      </article>`).join('');
  }

  function formatCorpusStats(entry) {
    const modules = entry.corpus.modules.length;
    const types = entry.corpus.modules.reduce((sum, module) => sum + module.types.length, 0);
    return `${modules} module(s) · ${types} type(s)`;
  }

  function cloneCorpora(corpora) {
    return corpora.map((entry) => ({ ...entry }));
  }

  function createSavedCorporaFile(corpora) {
    return {
      version: 1,
      corpora: corpora.map((entry) => ({
        name: entry.name,
        sourceName: entry.sourceName,
        sourceText: entry.sourceText,
        builtin: entry.builtin
      }))
    };
  }

  function parseSavedCorporaFile(source, sourceName, createId) {
    let parsed;
    try {
      parsed = JSON.parse(source);
    } catch (error) {
      throw new Error(`Could not parse ${sourceName} as JSON: ${error.message}`);
    }
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !Array.isArray(parsed.corpora)) {
      throw new Error(`${sourceName} is not a supported corpora JSON file.`);
    }
    const corpora = [];
    for (const [index, saved] of parsed.corpora.entries()) {
      if (!saved || typeof saved !== 'object') throw new Error(`Corpus entry ${index + 1} is not an object.`);
      const name = typeof saved.name === 'string' ? saved.name.trim() : '';
      const sourceText = typeof saved.sourceText === 'string' ? saved.sourceText : '';
      const entrySourceName = typeof saved.sourceName === 'string' && saved.sourceName.trim()
        ? saved.sourceName.trim()
        : sourceName;
      if (!name) throw new Error(`Corpus entry ${index + 1} is missing a name.`);
      if (!sourceText.trim()) throw new Error(`Corpus ${name} is missing ASN.1 definitions.`);
      if (corpora.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`Corpus name ${name} is already in use.`);
      }
      corpora.push({
        id: createId(),
        name,
        sourceName: entrySourceName,
        sourceText,
        corpus: core.parseAsn1DefinitionCorpus(sourceText),
        builtin: Boolean(saved.builtin)
      });
    }
    return corpora;
  }

  async function readClipboardText(context) {
    if (!context.navigator?.clipboard?.readText) throw new Error('Clipboard reading is not available in this browser.');
    const source = await context.navigator.clipboard.readText();
    if (!source.trim()) throw new Error('Clipboard does not contain ASN.1 definitions.');
    return source;
  }

  async function saveTextAsFile(fileName, text) {
    if (typeof root.showSaveFilePicker === 'function') {
      const handle = await root.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: 'JSON files', accept: { 'application/json': ['.json'] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(new root.Blob([text], { type: 'application/json' }));
      await writable.close();
      return handle.name;
    }
    const url = root.URL.createObjectURL(new root.Blob([text], { type: 'application/json' }));
    const link = root.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.hidden = true;
    root.document.body.append(link);
    link.click();
    link.remove();
    root.URL.revokeObjectURL(url);
    return fileName;
  }

  function closeCorpusAddMenu(elements) {
    elements.addCorpusMenu.hidden = true;
    elements.addCorpusButton.setAttribute('aria-expanded', 'false');
  }

  function setStatus(target, message, level) {
    target.textContent = message;
    target.dataset.level = level;
  }

  function setCorpusStatus(target, message, level) {
    target.textContent = message;
    target.dataset.level = level;
  }

  function showDialog(dialog) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  function resolveMount(value) {
    const mount = typeof value === 'string'
      ? document.querySelector(value)
      : value || document.querySelector('[data-asn1resolver], #app');
    if (!mount) throw new Error('ASN.1 Resolver viewer mount was not found.');
    return mount;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function autoInit() {
    if (!root?.document) return null;
    if (defaultInstance) return defaultInstance;
    if (document.querySelector('script[data-asn1resolver-auto-init="false"]')) return null;
    const mount = document.querySelector('[data-asn1resolver], #app');
    if (!mount) return null;
    defaultInstance = init({ mount });
    return defaultInstance;
  }

  const api = Object.freeze({ version: VERSION, core, init, autoInit });

  if (root?.document) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoInit, { once: true });
    else autoInit();
  }

  return api;
});
