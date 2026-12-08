# Submission note — HOPn technical evaluation

**What I built.** A multi-tenant MERN application: sign-up and login with hashed passwords and revocable sessions, organisations with strictly separated data, three roles enforced on the server, an admin panel (users, audit log, quality thresholds) and a supplier CSV connector. Each row is scored 0–100 with reason codes and routed to Pass, Pass with flag, Quarantine or Reject using the thresholds from the settings page. Quarantined rows wait in a queue for an Admin decision, and every record keeps its source file and upload time. It is designed to run with `docker compose up` and can be built as a single-container image for deployment.

**Late additions.** The dashboard and the GLEIF dataset import were added late in the project.

**Decisions I would like to discuss.** The organisation id always comes from the session, never from the request, and every id lookup also filters by organisation, so a guessed id from another customer is a 404. Sessions are a JWT in an httpOnly cookie backed by a database row, so logout and deactivation take effect at once. The scoring rules are one small pure module, so the code, the tests, the UI tooltips and the README describe the same thing. I chose a smaller scope on purpose: no email flows, no MFA.

**What I would improve next.** Invitation links and password reset by email; MFA for Admins; an append-only or hash-chained audit log; Redis for rate limits; re-scoring existing records when thresholds change; per-column mapping for CSV files with different headers; UI tests and a CI pipeline with dependency and image scanning. The security note in the README lists every known gap.

**Where I used AI tools.** I used Claude and Copilot as development assistants during the project, mainly to help with the initial implementation of the server, React interface, Docker configuration and tests. The architecture, design decisions and requirements were defined by me.

I then worked through the implementation myself, reviewing the project structure, checking the server configuration, debugging deployment issues and inspecting how the frontend, backend and MongoDB fit together. I also used Git and Bash to manage and inspect the project.

For deployment, I used Docker and MongoDB Atlas and started setting up the application through Infrlo. I encountered a build-detection issue caused by the repository structure and added a root-level `package.json` to address it. The public deployment is not yet confirmed as successful, so I have not claimed that the live application is working.

I can explain the architecture, configuration and deployment decisions made during the project.

## Late addition: dashboard and dataset import

The Dashboard page and the GLEIF dataset import were added after the main build. Names,
countries and last_updated dates are real GLEIF records (CC0). Emails and tiers are generated
placeholders. No synthetic defects were added. See the README for the source, sampling and
how to verify a record.
