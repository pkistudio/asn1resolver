((root) => {
  'use strict';

  function init() {
    if (!root?.DerEditor?.init || !root?.Asn1Resolver?.oidResolver) {
      throw new Error('DerEditor and the local OID resolver must be loaded before the standalone Viewer.');
    }
    root.DerEditor.init({
      mount: '#dereditor',
      fullscreen: true,
      editable: true,
      oidResolver: root.Asn1Resolver.oidResolver,
      newWindowUrl: 'dereditor.html'
    });
  }

  if (root.document.readyState === 'loading') {
    root.document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : undefined);
