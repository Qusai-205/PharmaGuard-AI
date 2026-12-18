# RoboCraft 2.0.0 Phase Two compliance matrix
Source: supplied "RoboCraft_2.0.0_Guide_Phase_Two(3).pdf", pp. 2-10.
This is a technical readiness assessment, not an eligibility or scoring guarantee.

| Requirement | Status | Evidence / next step |
|---|---|---|
| Working goal-to-action MVP | PASS (tested demo) | Integration tests and browser workflow. |
| Goal decomposition at runtime | PASS offline / LIVE UNVERIFIED | Rule planner changes scope based on goal; optional LLM planner and independent function-calling loops implemented; verify real provider. |
| Two genuine external tools | CONDITIONAL | GET /inventory and GET /suppliers are real HTTP requests to an independent tool service backed by SQLite; no hardcoded response. Both are local and share service; ask jury if accepted as external, or configure authorized remote compatible tool service. |
| Verifiable action outside conversation | PASS local demo | POST /orders persists independent service record and reserves stock; separate GET read-back verifies receipt; CSV available. No real supplier transaction. |
| Human approval | PASS | Edit, approve/reject, budget validation, concurrency guard and no action before approval. |
| Complete source | PASS local | ZIP includes source, dependencies and prebuilt frontend; judge-accessible repository link not created. |
| README and reproducibility | PASS on Linux sandbox | Windows scripts included; team should clean-run on Windows before final recording. |
| Technical description <=2 pages | PROVIDED | docs/Technical_Overview.pdf |
| Data provenance | PROVIDED | docs/DATA_PROVENANCE.md |
| Actual system video <=10 minutes | PENDING FINAL LIVE RECORDING | Use docs/DEMO_SCRIPT.md; a screen-recording of offline demo is not proof of live LLM or real supplier integration. |
| Unseen input | PASS demo | Import unseen SKU, test changed budget and new offer, validation. |
| Error handling | PASS selected cases | Invalid data, authorization, duplicate approval, blocked order. Full provider failure/load testing pending. |
| No personal information or real keys | PASS package | Synthetic data, .env.example only; do not upload patient data. |
| Impact | PARTIAL | Stock/expiry exposure and uncovered demand are calculated; actual loss reduction needs real pharmacy pilot. |
| Same problem and track as Phase One | UNVERIFIED ELIGIBILITY | Obtain written approval if changed from original proposal. |
| Submission deadline | NOT VERIFIED/PASSED | Guide specified 15 Dec 2026 23:59; do not submit late without organizer authorization. |
| Six mandatory submission components | PARTIAL | App, code, README, overview and provenance supplied; final video + submission link/permissions still needed. |

Judging weights from guide: functioning/stability 30, agent depth 25, live quick check 25, documentation/data 10, impact 10. No numerical score claimed.

A silent real-browser recording of the tested offline workflow is provided in outputs/PharmaGuard_Offline_Demo.mp4. It shows real UI actions and a verified local record; it does not establish a live LLM execution or actual third-party procurement. Record a narrated final demonstration after verifying the chosen provider and competition eligibility.
