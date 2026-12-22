# RoboCraft demo recording plan (4-6 minutes)
Use an actual screen recording with narration, not slides. Set real LLM credentials and LLM_STRICT=1 if available; first verify the model's function calls. If absent, disclose offline mode visibly. Use a fresh demo database and check both service processes. Do not claim external third-party ordering: local supplier service records are test records.
1. 00:00-00:30: Explain problem: stockouts, near-expiry products, purchasing workload; clarify synthetic dataset.
2. 00:30-01:10: Open dashboard, click Inventory. Show a low stock item and its batch/observations.
3. 01:10-02:00: AI Agents. Enter an operational goal, e.g. "Review all inventory risks and prepare purchases." Set budget 200 JOD and target 14 days.
4. 02:00-03:00: Run both agents. Show actual planner and trace: /inventory, forecasting, structured handoff, /suppliers, optimization, approval gate. Explain numerical calculations.
5. 03:00-04:00: Review quantities, supplier cost and uncovered demand. Show no order record before approval. Approve, verify order receipt from separate service, export CSV.
6. 04:00-05:00: Submit an unseen goal or lower budget, review/reject resulting plan. Demonstrate no supplier action if rejected. State current limits and next pilot validation.
Keep video under 10 minutes, link code repository with judge permissions, and verify eligibility with committee.
