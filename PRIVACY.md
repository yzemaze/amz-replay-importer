# Extension privacy

AMZ replay importer adds controls to Board Game Arena pages to open replays on AlphaMeeple Zero. It runs on HTTPS pages at `boardgamearena.com` and its subdomains, and on `alphameeplezero.com/bga`.

When you click Open on AMZ, the extension requests the selected replay from BGA using your existing BGA session. It may ask BGA to prepare that replay's archive. It reads the page's BGA request token only for those same-origin BGA requests. BGA credentials, session cookies, and request tokens are not included in the replay JSON.

The extension temporarily stores the BGA archive in extension storage, opens `https://alphameeplezero.com/bga` with a one-time transfer token, and supplies the JSON to the import page's file input. The replay data is removed from extension storage after the page receives it. Unfinished handoffs are discarded when they are more than ten minutes old and a later import is started or the importer page is opened. The import page requires you to be signed in; AlphaMeeple Zero's own data handling applies after import.

The extension does not add analytics, advertising, or background replay collection. It does not read unrelated sites. Build and test dependencies are development tools and are not shipped in the extension.

Uninstall the extension through your browser's extension settings to stop it running. Manage imported games and browser history separately in AlphaMeeple Zero and your browser.
