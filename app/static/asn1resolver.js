((root, factory) => {
  let core;
  if (typeof module === 'object' && module.exports) core = require('./asn1resolver-core.js');
  else core = root?.Asn1Resolver;

  const api = factory(root, core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Asn1ResolverViewer = api;
})(typeof globalThis !== 'undefined' ? globalThis : undefined, (root, core) => {
  'use strict';

  const VERSION = '0.1.1';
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
    const state = {
      sourceName: null,
      report: null,
      corpora: [{
        name: 'PkiComponents',
        sourceName: 'Built in',
        sourceText: core.pkiComponentDefinition,
        corpus: initialCorpus,
        builtin: true
      }],
      logs: [],
      selectedCandidate: null,
      candidateSelections: [],
      lastInput: null,
      lastParseOptions: null
    };

    mount.innerHTML = createShellMarkup(options.theme || 'light');
    const elements = collectElements(mount);
    const stopPaneResizers = initializePaneResizers(elements);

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

    async function analyze(input, sourceName, parseOptions = {}) {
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
        state.report = report;
        state.selectedCandidate = report.roots[0]?.candidates[0] || null;
        renderReport(elements, state);
        updateDocumentActions(elements, state);
        const candidateCount = report.roots.reduce((sum, reportRoot) => sum + reportRoot.candidates.length, 0);
        const elapsed = Math.max(0, performance.now() - startedAt).toFixed(1);
        setStatus(elements.status, `${candidateCount} root candidate(s) · ${elapsed} ms · local only`, 'success');
        addLog('success', 'candidate report', `${candidateCount} root candidate(s) in ${elapsed} ms`);
        return report;
      } catch (error) {
        state.report = null;
        state.selectedCandidate = null;
        elements.documentTree.innerHTML = `<p class="ar-empty ar-error">${escapeHtml(error.message)}</p>`;
        elements.candidates.innerHTML = '<p class="ar-empty">No candidates.</p>';
        elements.details.textContent = '';
        elements.detailSummary.textContent = 'None';
        updateDocumentActions(elements, state);
        setStatus(elements.status, error.message, 'error');
        addLog('error', 'analysis failed', error.message);
        throw error;
      }
    }

    async function refresh() {
      if (state.lastInput === null) return;
      await analyze(state.lastInput, state.sourceName || 'input', state.lastParseOptions || {});
    }

    function clearDocument() {
      state.sourceName = null;
      state.report = null;
      state.selectedCandidate = null;
      state.candidateSelections.length = 0;
      state.lastInput = null;
      state.lastParseOptions = null;
      elements.inputText.value = '';
      elements.inputFormat.value = 'auto';
      elements.inputFile.value = '';
      elements.documentTree.innerHTML = '<p class="ar-empty">Drop a local ASN.1 file here.</p>';
      elements.candidates.innerHTML = '<p class="ar-empty">No candidates yet.</p>';
      elements.details.textContent = 'Select a candidate to inspect its evidence and diagnostics.';
      elements.detailSummary.textContent = 'None';
      hideViewerMenus(elements);
      updateDocumentActions(elements, state);
      setStatus(elements.status, 'Document closed. Open a local file or paste ASN.1 data.', 'info');
      addLog('info', 'document closed');
    }

    async function loadClipboard(format) {
      hideViewerMenus(elements);
      try {
        const clipboard = root.navigator?.clipboard;
        if (!clipboard || typeof clipboard.readText !== 'function') {
          throw new Error('Clipboard reading is not available in this browser context.');
        }
        const text = (await clipboard.readText()).trim();
        if (!text) throw new Error('The clipboard is empty.');
        elements.inputText.value = text;
        elements.inputFormat.value = format;
        await analyze(text, `clipboard.${format}`, { format });
      } catch (error) {
        setStatus(elements.status, error.message, 'error');
        addLog('error', 'clipboard load failed', error.message);
      }
    }

    elements.loadMenuButton.addEventListener('click', () => {
      toggleViewerMenu(elements, elements.loadMenuButton, elements.loadMenu);
    });
    elements.saveMenuButton.addEventListener('click', () => {
      toggleViewerMenu(elements, elements.saveMenuButton, elements.saveMenu);
    });
    elements.toolsMenuButton.addEventListener('click', () => {
      toggleViewerMenu(elements, elements.toolsMenuButton, elements.toolsMenu);
    });
    elements.shell.addEventListener('click', (event) => {
      if (!event.target.closest('.ar-menu-group')) hideViewerMenus(elements);
    });
    elements.shell.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hideViewerMenus(elements);
    });

    elements.openButton.addEventListener('click', () => {
      hideViewerMenus(elements);
      elements.inputFile.value = '';
      elements.inputFile.click();
    });
    elements.loadClipboardPemButton.addEventListener('click', () => {
      void loadClipboard('pem');
    });
    elements.loadClipboardHexButton.addEventListener('click', () => {
      void loadClipboard('hex');
    });
    elements.closeDocumentButton.addEventListener('click', clearDocument);
    elements.expandAllButton.addEventListener('click', () => {
      const nodes = elements.documentTree.querySelectorAll('details.ar-node');
      for (const node of nodes) node.open = true;
      hideViewerMenus(elements);
      addLog('info', 'expand all', `${nodes.length} node(s)`);
    });
    elements.collapseAllButton.addEventListener('click', () => {
      const nodes = elements.documentTree.querySelectorAll('details.ar-node');
      for (const node of nodes) node.open = false;
      hideViewerMenus(elements);
      addLog('info', 'collapse all', `${nodes.length} node(s)`);
    });
    elements.aboutButton.addEventListener('click', () => {
      hideViewerMenus(elements);
      showDialog(elements.aboutDialog);
    });
    elements.closeAboutButton.addEventListener('click', () => closeDialog(elements.aboutDialog));

    elements.inputFile.addEventListener('change', () => {
      const file = elements.inputFile.files?.[0];
      if (!file) return;
      void file.arrayBuffer()
        .then((buffer) => analyze(new Uint8Array(buffer), file.name, { format: 'auto' }))
        .catch((error) => addLog('error', 'file open failed', error.message));
    });

    elements.analyzeButton.addEventListener('click', () => {
      const text = elements.inputText.value.trim();
      if (!text) {
        setStatus(elements.status, 'Paste PEM, Base64, or HEX input first.', 'error');
        return;
      }
      const format = elements.inputFormat.value;
      void analyze(text, `pasted.${format === 'auto' ? 'asn1' : format}`, { format })
        .catch(() => {});
    });

    for (const eventName of ['dragenter', 'dragover']) {
      elements.documentPane.addEventListener(eventName, (event) => {
        event.preventDefault();
        elements.documentPane.classList.add('ar-dragover');
      });
    }
    for (const eventName of ['dragleave', 'drop']) {
      elements.documentPane.addEventListener(eventName, (event) => {
        event.preventDefault();
        elements.documentPane.classList.remove('ar-dragover');
      });
    }
    elements.documentPane.addEventListener('drop', (event) => {
      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      void file.arrayBuffer()
        .then((buffer) => analyze(new Uint8Array(buffer), file.name, { format: 'auto' }))
        .catch((error) => addLog('error', 'drop failed', error.message));
    });

    elements.candidates.addEventListener('click', (event) => {
      const button = event.target.closest('[data-selection-index]');
      if (!button || !state.report) return;
      state.selectedCandidate = state.candidateSelections[Number(button.dataset.selectionIndex)] || null;
      renderCandidateDetails(elements.details, elements.detailSummary, state.selectedCandidate, state.sourceName);
      for (const candidateButton of elements.candidates.querySelectorAll('[data-selection-index]')) {
        const selected = candidateButton === button;
        candidateButton.classList.toggle('selected', selected);
        candidateButton.setAttribute('aria-pressed', String(selected));
      }
    });

    elements.corpusButton.addEventListener('click', () => {
      renderCorpusList(elements.corpusList, state.corpora);
      showDialog(elements.corpusDialog);
    });
    elements.closeCorpusButton.addEventListener('click', () => closeDialog(elements.corpusDialog));
    elements.corpusFileButton.addEventListener('click', () => {
      elements.corpusFile.value = '';
      elements.corpusFile.click();
    });
    elements.corpusFile.addEventListener('change', () => {
      const file = elements.corpusFile.files?.[0];
      if (!file) return;
      void file.text().then((source) => {
        elements.corpusName.value = file.name.replace(/\.[^.]+$/, '') || file.name;
        elements.corpusSource.value = source;
      }).catch((error) => setCorpusStatus(elements.corpusStatus, error.message, 'error'));
    });
    elements.addCorpusButton.addEventListener('click', () => {
      const name = elements.corpusName.value.trim();
      const sourceText = elements.corpusSource.value;
      try {
        if (!name) throw new Error('Corpus name is required.');
        if (!sourceText.trim()) throw new Error('ASN.1 definition source is required.');
        if (state.corpora.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
          throw new Error(`Corpus name ${name} is already in use.`);
        }
        const corpus = core.parseAsn1DefinitionCorpus(sourceText);
        state.corpora.push({ name, sourceName: 'Local input', sourceText, corpus, builtin: false });
        elements.corpusName.value = '';
        elements.corpusSource.value = '';
        renderCorpusList(elements.corpusList, state.corpora);
        setCorpusStatus(elements.corpusStatus, `Added ${name}.`, 'success');
        addLog('success', 'corpus added', `${name}; ${corpus.modules.length} module(s)`);
        void refresh().catch(() => {});
      } catch (error) {
        setCorpusStatus(elements.corpusStatus, error.message, 'error');
        addLog('error', 'corpus rejected', error.message);
      }
    });
    elements.corpusList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove-corpus]');
      if (!button) return;
      const index = Number(button.dataset.removeCorpus);
      const entry = state.corpora[index];
      if (!entry || entry.builtin) return;
      state.corpora.splice(index, 1);
      renderCorpusList(elements.corpusList, state.corpora);
      setCorpusStatus(elements.corpusStatus, `Removed ${entry.name}.`, 'success');
      addLog('info', 'corpus removed', entry.name);
      void refresh().catch(() => {});
    });
    elements.resetCorporaButton.addEventListener('click', () => {
      state.corpora.splice(1);
      renderCorpusList(elements.corpusList, state.corpora);
      setCorpusStatus(elements.corpusStatus, 'Restored the built-in PKI corpus.', 'success');
      addLog('info', 'corpora reset', 'Built-in PKI corpus only');
      void refresh().catch(() => {});
    });

    elements.saveButton.addEventListener('click', () => {
      hideViewerMenus(elements);
      if (!state.report) {
        setStatus(elements.status, 'Analyze an input before saving a report.', 'error');
        return;
      }
      const json = JSON.stringify(state.report, jsonReplacer, 2);
      downloadLocalFile(createReportFileName(state.sourceName), json, 'application/json');
      addLog('success', 'report saved', createReportFileName(state.sourceName));
    });

    elements.clearLogButton.addEventListener('click', () => {
      state.logs.length = 0;
      renderLogs(elements.log, state.logs);
    });

    const close = () => {
      stopPaneResizers();
      mount.innerHTML = '';
      state.report = null;
      state.lastInput = null;
    };

    updateDocumentActions(elements, state);
    setStatus(elements.status, 'Open a local file or paste ASN.1 data. No document data leaves this page.', 'info');
    addLog('info', 'viewer initialized', `ASN.1 Resolver ${VERSION}; Core ${core.VERSION}`);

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
      root: mount
    });
  }

  function createShellMarkup(theme) {
    return `
      <main class="ar-shell" data-theme="${escapeHtml(theme)}">
        <nav class="ar-toolbar" aria-label="Application toolbar">
          <div class="ar-brand"><strong>ASN.1 Resolver</strong><span>v${VERSION}</span></div>
          <button id="arCorpusButton" type="button">Corpora</button>
        </nav>
        <section class="ar-input-bar" aria-label="Pasted ASN.1 input">
          <textarea id="arInputText" rows="2" spellcheck="false" placeholder="Paste PEM, headerless Base64, or HEX"></textarea>
          <select id="arInputFormat" aria-label="Input format">
            <option value="auto">Auto</option>
            <option value="pem">PEM</option>
            <option value="base64">Base64</option>
            <option value="hex">HEX</option>
          </select>
          <button id="arAnalyzeButton" type="button">Analyze locally</button>
        </section>
        <section class="ar-workspace" aria-label="ASN.1 Resolver workspace">
          <section id="arDocumentPane" class="ar-pane ar-document-pane" aria-label="DER and TLV tree">
            <nav class="ar-pane-menu ar-viewer-menu" aria-label="Document actions">
              <div class="ar-menu-group">
                <button id="arLoadMenuButton" type="button" aria-haspopup="menu" aria-expanded="false">Load</button>
                <div id="arLoadMenu" class="ar-submenu" role="menu" hidden>
                  <button id="arOpenButton" type="button" role="menuitem">from File</button>
                  <button id="arLoadClipboardPemButton" type="button" role="menuitem">from Clipboard as PEM</button>
                  <button id="arLoadClipboardHexButton" type="button" role="menuitem">from Clipboard as HEX</button>
                </div>
              </div>
              <div class="ar-menu-group">
                <button id="arSaveMenuButton" type="button" aria-haspopup="menu" aria-expanded="false" disabled>Save</button>
                <div id="arSaveMenu" class="ar-submenu" role="menu" hidden>
                  <button id="arSaveButton" type="button" role="menuitem" disabled>to File as JSON</button>
                </div>
              </div>
              <button id="arCloseDocumentButton" type="button" disabled>Close</button>
              <div class="ar-menu-group">
                <button id="arToolsMenuButton" type="button" aria-haspopup="menu" aria-expanded="false">Tools</button>
                <div id="arToolsMenu" class="ar-submenu" role="menu" hidden>
                  <button id="arExpandAllButton" type="button" role="menuitem" disabled>Expand All</button>
                  <button id="arCollapseAllButton" type="button" role="menuitem" disabled>Collapse All</button>
                </div>
              </div>
              <button id="arAboutButton" type="button">About</button>
            </nav>
            <div id="arDocumentTree" class="ar-scroll"><p class="ar-empty">Drop a local ASN.1 file here.</p></div>
          </section>
          <div id="arWorkspaceResizer" class="ar-workspace-divider" role="separator" aria-label="Resize document and candidates" aria-controls="arDocumentPane arCandidatePane" aria-orientation="vertical" aria-valuemin="280" tabindex="0"></div>
          <section id="arCandidatePane" class="ar-pane ar-candidate-pane">
            <header class="ar-pane-menu"><h2>Candidates</h2></header>
            <div id="arCandidates" class="ar-scroll"><p class="ar-empty">No candidates yet.</p></div>
          </section>
        </section>
        <div id="arSelectedPaneResizer" class="ar-pane-divider" role="separator" aria-label="Resize selected candidate" aria-controls="arDetailPane" aria-orientation="horizontal" aria-valuemin="150" tabindex="0"></div>
        <section id="arDetailPane" class="ar-detail-pane" aria-label="Selected candidate details">
          <header class="ar-selected-header">
            <strong>Selected candidate</strong>
            <span id="arSelectedCandidateSummary">None</span>
          </header>
          <pre id="arDetails" class="ar-selected-detail">Select a candidate to inspect its evidence and diagnostics.</pre>
        </section>
        <div id="arLogPaneResizer" class="ar-pane-divider" role="separator" aria-label="Resize local API log" aria-controls="arLogPane" aria-orientation="horizontal" aria-valuemin="86" tabindex="0"></div>
        <section id="arLogPane" class="ar-log-pane" aria-label="Local API log">
          <header class="ar-log-menu"><strong>Local API log</strong><button id="arClearLogButton" type="button">Clear</button></header>
          <div id="arLog" class="ar-log"></div>
        </section>
        <footer id="arStatus" class="ar-status" role="status"></footer>
        <input id="arInputFile" type="file" accept=".der,.ber,.pem,.cer,.crt,.csr,.p7b,.p7c,.crl,.bin,.hex,text/plain,application/octet-stream" hidden>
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
          <section>
            <header><div><h2>Local corpora</h2><p>Definitions stay in this browser session.</p></div><button id="arCloseCorpusButton" type="button">Close</button></header>
            <div id="arCorpusList" class="ar-corpus-list"></div>
            <label>Name<input id="arCorpusName" type="text" autocomplete="off"></label>
            <label>ASN.1 definitions<textarea id="arCorpusSource" rows="12" spellcheck="false"></textarea></label>
            <div class="ar-dialog-actions">
              <button id="arCorpusFileButton" type="button">Read local definition file</button>
              <button id="arResetCorporaButton" type="button">Reset</button>
              <button id="arAddCorpusButton" type="button">Add corpus</button>
            </div>
            <p id="arCorpusStatus" class="ar-corpus-status" role="status"></p>
            <input id="arCorpusFile" type="file" accept=".asn,.asn1,.txt,text/plain" hidden>
          </section>
        </dialog>
      </main>`;
  }

  function collectElements(mount) {
    const get = (selector) => {
      const element = mount.querySelector(selector);
      if (!element) throw new Error(`Viewer element ${selector} is missing.`);
      return element;
    };
    return {
      shell: get('.ar-shell'), workspace: get('.ar-workspace'),
      openButton: get('#arOpenButton'), corpusButton: get('#arCorpusButton'),
      loadMenuButton: get('#arLoadMenuButton'), loadMenu: get('#arLoadMenu'),
      loadClipboardPemButton: get('#arLoadClipboardPemButton'),
      loadClipboardHexButton: get('#arLoadClipboardHexButton'),
      saveMenuButton: get('#arSaveMenuButton'), saveMenu: get('#arSaveMenu'),
      saveButton: get('#arSaveButton'), closeDocumentButton: get('#arCloseDocumentButton'),
      toolsMenuButton: get('#arToolsMenuButton'), toolsMenu: get('#arToolsMenu'),
      expandAllButton: get('#arExpandAllButton'), collapseAllButton: get('#arCollapseAllButton'),
      aboutButton: get('#arAboutButton'), aboutDialog: get('#arAboutDialog'),
      closeAboutButton: get('#arCloseAboutButton'), inputText: get('#arInputText'),
      inputFormat: get('#arInputFormat'), analyzeButton: get('#arAnalyzeButton'),
      documentPane: get('#arDocumentPane'), documentTree: get('#arDocumentTree'),
      candidatePane: get('#arCandidatePane'), candidates: get('#arCandidates'),
      workspaceResizer: get('#arWorkspaceResizer'), selectedPaneResizer: get('#arSelectedPaneResizer'),
      logPaneResizer: get('#arLogPaneResizer'), detailPane: get('#arDetailPane'),
      logPane: get('#arLogPane'), details: get('#arDetails'), log: get('#arLog'),
      detailSummary: get('#arSelectedCandidateSummary'),
      clearLogButton: get('#arClearLogButton'), status: get('#arStatus'),
      inputFile: get('#arInputFile'), corpusDialog: get('#arCorpusDialog'),
      closeCorpusButton: get('#arCloseCorpusButton'), corpusList: get('#arCorpusList'),
      corpusName: get('#arCorpusName'), corpusSource: get('#arCorpusSource'),
      corpusFileButton: get('#arCorpusFileButton'), resetCorporaButton: get('#arResetCorporaButton'),
      addCorpusButton: get('#arAddCorpusButton'), corpusStatus: get('#arCorpusStatus'),
      corpusFile: get('#arCorpusFile')
    };
  }

  function viewerMenus(elements) {
    return [
      [elements.loadMenuButton, elements.loadMenu],
      [elements.saveMenuButton, elements.saveMenu],
      [elements.toolsMenuButton, elements.toolsMenu]
    ];
  }

  function hideViewerMenus(elements) {
    for (const [button, menu] of viewerMenus(elements)) {
      button.setAttribute('aria-expanded', 'false');
      menu.hidden = true;
    }
  }

  function toggleViewerMenu(elements, button, menu) {
    const shouldOpen = menu.hidden;
    hideViewerMenus(elements);
    if (!shouldOpen || button.disabled) return;
    button.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
  }

  function updateDocumentActions(elements, state) {
    const hasReport = Boolean(state.report);
    const hasDocument = state.lastInput !== null;
    const hasNodes = Boolean(elements.documentTree.querySelector('details.ar-node'));
    elements.saveMenuButton.disabled = !hasReport;
    elements.saveButton.disabled = !hasReport;
    elements.closeDocumentButton.disabled = !hasDocument;
    elements.expandAllButton.disabled = !hasNodes;
    elements.collapseAllButton.disabled = !hasNodes;
    if (!hasReport && !elements.saveMenu.hidden) hideViewerMenus(elements);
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
    elements.documentTree.innerHTML = roots.map((reportRoot) => renderNode(reportRoot.node, `$[${reportRoot.index}]`)).join('');
    state.candidateSelections = [];
    elements.candidates.innerHTML = roots.map((reportRoot) => {
      const groups = [renderCandidateGroup(
        `Root ${reportRoot.index + 1} · ${reportRoot.features.tagName}`,
        reportRoot.candidates,
        state
      )];
      for (const subtree of reportRoot.subtrees || []) {
        if (subtree.candidates.length === 0) continue;
        groups.push(renderCandidateGroup(`${subtree.path} · ${subtree.features.tagName}`, subtree.candidates, state));
      }
      return groups.join('');
    }).join('');
    const firstButton = elements.candidates.querySelector('[data-selection-index]');
    if (firstButton) {
      firstButton.classList.add('selected');
      firstButton.setAttribute('aria-pressed', 'true');
    }
    if (!state.selectedCandidate) state.selectedCandidate = state.candidateSelections[0] || null;
    renderCandidateDetails(elements.details, elements.detailSummary, state.selectedCandidate, state.sourceName);
  }

  function renderCandidateGroup(label, candidates, state) {
    const buttons = candidates.map((candidate) => {
      const selectionIndex = state.candidateSelections.push(candidate) - 1;
      return `<button type="button" class="ar-candidate" data-selection-index="${selectionIndex}" aria-pressed="false">
        <span><strong>${escapeHtml(candidate.moduleName)}.${escapeHtml(candidate.typeName)}</strong><small>${candidate.confidence}</small></span>
        <data value="${candidate.score}">${candidate.score.toFixed(4)}</data>
      </button>`;
    }).join('');
    return `<section class="ar-root-candidates">
      <h3>${escapeHtml(label)}</h3>
      ${buttons || '<p class="ar-empty">No candidate above the score threshold.</p>'}
    </section>`;
  }

  function renderNode(node, path) {
    if (!node) return '';
    const children = node.children || [];
    const value = !node.constructed && node.value !== undefined ? ` · ${String(node.value)}` : '';
    const body = children.map((child, index) => renderNode(child, `${path}.${index}`)).join('');
    return `<details class="ar-node" open>
      <summary><span>${escapeHtml(path)}</span> <strong>${escapeHtml(core.getNodeTagName(node))}</strong><small>${escapeHtml(value)} · ${node.start ?? '?'}..${node.end ?? '?'}</small></summary>
      ${body ? `<div class="ar-node-children">${body}</div>` : ''}
    </details>`;
  }

  function renderCandidateDetails(target, summary, candidate, sourceName) {
    if (!candidate) {
      target.textContent = 'Select a candidate.';
      summary.textContent = 'None';
      return;
    }
    summary.textContent = `${candidate.moduleName}.${candidate.typeName} · ${candidate.confidence} · ${Math.round(candidate.score * 100)}%`;
    target.textContent = JSON.stringify({ sourceName, ...candidate }, null, 2);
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
    target.innerHTML = corpora.map((entry, index) => `
      <div class="ar-corpus-entry">
        <span><strong>${escapeHtml(entry.name)}</strong><small>${entry.corpus.modules.length} module(s) · ${entry.builtin ? 'built in' : 'session'}</small></span>
        ${entry.builtin ? '' : `<button type="button" data-remove-corpus="${index}">Remove</button>`}
      </div>`).join('');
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

  function jsonReplacer(_key, value) {
    if (value instanceof Uint8Array) return { hex: Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('') };
    return value;
  }

  function createReportFileName(sourceName) {
    const base = String(sourceName || 'asn1').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/\.[^.]+$/, '');
    return `${base || 'asn1'}-candidates.json`;
  }

  function downloadLocalFile(name, content, type) {
    const objectUrl = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(objectUrl);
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
