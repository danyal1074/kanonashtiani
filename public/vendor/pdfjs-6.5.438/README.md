Mozilla PDF.js 6.5.438, Apache-2.0, used only for the in-panel exam PDF reader.
The minified legacy browser modules are from the pinned pdfjs-dist npm distribution:
https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/
The standard fonts, JavaScript image decoder fallbacks and their licenses are from:
https://github.com/mozilla/pdf.js/releases/tag/v6.5.438
The JS modules are stored with deterministic gzip compression and served as JS
from this same origin. PDF files are fetched via the existing authenticated
endpoints, never sent to any external service. No PDF scripting or interactive
annotations are enabled.
