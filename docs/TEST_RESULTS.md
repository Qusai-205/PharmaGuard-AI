# Local validation
- TypeScript strict type-check: PASS.
- Vite production build: PASS.
- Integration: 11 tests PASS using real HTTP requests and isolated service databases.
  - Auth; inventory; two tool calls; human gate and independent receipt; repeated approval rejection; budget/scope variation; invalid input; unseen CSV SKU; XLSX upload; saved settings; tool credential; supplier offer changes; import history.
- Actual Chromium browser: PASS (login, overview, goal submission, approval, verified receipt, all page navigation, RTL Arabic and mobile width/sidebar, no uncaught page errors).
- Technical PDF: two pages, rendered and inspected.
- Live LLM tool calling: implemented, unverified without API credentials.
- Official competition eligibility / judge acceptance / actual supplier integration: unverified.
- Windows setup: provided but not executed in this Linux environment.
