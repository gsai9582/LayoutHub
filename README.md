# LayoutHub for Windows

Extract the ZIP first. Use Node.js 24.24 or later. Double-click Start-LayoutHub.cmd or run node server.mjs in this directory and visit http://127.0.0.1:4178/ in Edge or Chrome. Keep the terminal open. Stop with Ctrl+C. No package installation, environment variables or seed credentials are required.

The Live · SQLite label indicates the connected dashboard. Opening index.html directly uses the separate browser-only inventory. Browser data is not automatically migrated. Scan folders again in the connected app to create a new inventory. File names, relative paths, review decisions, theme, tasks and reusable checklists stay on the laptop. No files are moved or deleted. Review matching names and sizes yourself before removal.

Database location on Windows is %LOCALAPPDATA%\\LayoutHub\\organizer.sqlite. Stop the server before copying the LayoutHub data directory for backup. Keep this directory private. This is a single-user local utility. Any local process able to connect can obtain a session. Do not forward the port or expose it publicly.

GET / sets a local session cookie. GET /api/workspace returns the current revision and workspace. PUT /api/workspace accepts the same JSON structure and requires a matching Origin and application/json. Supply decision equal to the item ID for approval or removal. HTTP 409 means another write won. HTTP 422 means invalid data or a forbidden transition. The full workspace must fit within 32 MiB per request. GET /api/events streams revision notifications. GET /api/history returns the latest 100 revisions and decision IDs.

Run node --test test.mjs from this directory to check syntax, storage, permissions and event delivery. The Node server runs locally. A hosted Sites backend would require a separate Worker and D1 deployment.

## GitHub Pages

GitHub Pages publishes docs/index.html from main. Keep Pages pointed at /docs so only the dashboard is published. Copy any changes from index.html to docs/index.html before deploying. Inventory stays in IndexedDB in the current browser. The Node server and SQLite database run separately on your computer.

