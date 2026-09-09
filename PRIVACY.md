# Extension privacy

Carcassonne Lab — BGA Review adds controls to Board Game Arena pages. It runs only on HTTPS pages at `boardgamearena.com` and its subdomains.

When you click Review in Lab, the extension requests the selected replay from BGA using your existing BGA session. It may ask BGA to prepare that replay's archive. It reads the page's BGA request token only for those same-origin BGA requests. BGA credentials, session cookies, and request tokens are not included in the Lab URL.

The extension converts the replay's moves, player display names, and available player colors into a URL fragment and opens it at `https://www.carcassonnelab.com/`. URL fragments are read by the Lab application in your browser and are not included in the initial HTTP request. The opened URL may remain in browser history and is subject to your browser's history/sync settings. The Lab application's own data handling applies after opening it.

The extension does not add analytics, advertising, background replay collection, or extension storage. It does not read unrelated sites. Build and test dependencies are development tools and are not shipped in the extension.

Uninstall the extension through your browser's extension settings to stop it running. Manage imported games and browser history separately in Lab and your browser.
