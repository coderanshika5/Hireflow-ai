HireFlow AI

A minimalist ATS for ‘A small app, built properly’.

Getting started (for Windows, macOS or Linux)

Install node v24 LTS (or node v22.13+) from https://nodejs.org/. Then,
unzip the files and load the HireFlow-AI directory into VS Code.
Within the in-built terminal type:

```bash
npm start
```

Then go to http://localhost:3000. There is no need to configure a database, nor install an API key or npm packages.

As part of the Node installation, SQLite is accessible. On initial running HireFlow-AI generates a database file – data/hireflow.sqlite. Data can therefore be added, edited and deleted and this is retained between runs. To reset HireFlow-AI with sample data, shut down the server and relocate the data directory to another location.
Sample users

Role Email Password
Recruiter recruiter@demo.local Recruiter123!
Viewer viewer@demo.local Viewer123!

Log in using the login page shortcut. Although all data is fictional, these are purposely public sample credentials. Never share these sample credentials in a live setting.
(Optionally) Activate a real LLM

Whilst no API key is needed for basic queries (which pull data in real time from the database, analyse policy keywords and analyse user instructions for permitted actions), the assistant can fully utilise an LLM if configured. The UI indicates which modality is being used. Note that this is not an LLM.

Copy .env.example to .env and enter:

```env
AI_BASE_URL=https://api.openai.com/v1
AI_API_KEY=your_api_key
AI_MODEL=your_provider_supported_model
PORT=3000
```

Select a model from those available on your chosen LLM service. Any service compatible with OpenAI can be utilised, provided it has a chat completion function and can output text. After amending .env, re-launch HireFlow-AI. No API keys are shared with the browser. Whilst enquiring about service availability and updating a stage, determinism is enforced. Other queries are LLM powered if configured. Should the LLM service be unavailable or return an unrecognised source identifier, HireFlow-AI defaults to local data querying. As an external service, the LLM may also have connectivity and/or associated costs.

Only sample data should be used. With an LLM service activated, both policy and candidate data can be submitted to it. Please examine the privacy policy of your chosen service and secure permission to process genuine data. Although contact details are not included in data passed to models, names and job data are.

Policy types
TXT and Markdown do not need further packages. To extract text from PDFs, Poppler must be installed and pdftotext added to the system PATH. Scanned image-only PDFs will additionally need OCR. The given policy is immediately usable. References denote the policy file name and section number, not invented page numbers.
Overview

As Recruiter, examine the dashboard. Create a job and/or candidate. Amend and update a candidate’s stage.
Open the Import CSV function and select Try sample CSV. Seven poorly formatted lines are analysed. Of these, 4 are good quality, 1 is a duplicate and 2 are poor. Observe whitespace, email, stage, phone and notice. Feed in good quality data. Further imports do not create duplicates.
Access Policies and upload sample policy. This comprises sample recruitment, interview and offer policies.
Query Who can recruit soon? The assistant analyses live database data and applies the example policy’s definition (15 days) to identify suitable candidates. Uncertain dates remain so.
Query What is our offer approval policy? or What is Asha Rao’s salary? Examine referenced sections and note where data is lacking.
Attempt to change Asha Rao’s stage to Interview. Until this is approved, there is no pipeline alteration. Disapprove the action and then re-attempt to amend the stage. Approve it. Confirm the updated stage within Candidates and explore the Audit log.
Log out and in as Viewer. The Viewer can view pipeline and chat data but is unable to suggest or approve an action, nor alter data.
Restart HireFlow-AI: data remains.
System design

```text
Browser (vanilla JS + CSS)
|
| JSON REST, bearer session
v
Node HTTP API
|-- authentication + server role checks
|-- CRUD + validated SQL queries
|-- CSV preview -> confirm transaction
|-- policy extraction -> small numbered excerpts
|-- assistant -> current candidate data + policy retrieval
|                -> optional LLM answer, verified source IDs
|-- safe stage proposal -> approve -> transactional update
|
v
SQLite (jobs, candidates, users, sessions, policies,
policy_chunks, previews, actions, audit, meta)
```
Design choices

With the intention of minimising complexity, the system comprises just a Node server, SQLite database and front-end HTML, CSS and JS. No coordination of external services is required. Furthermore, no cloud account is compulsory. Simplicity and comprehension were emphasised within the challenge brief. Consequently, the advised tech stack of React, Express and Prisma was distilled to core system components.
Security
Role is verified for all data altering functions, regardless of front-end functionality.

Passwords are hashed with a random salt and scrypt. Session identifiers are also randomly generated and expire after 12 hours.
User inputs are never directly embedded in database queries.
Via chat, only pre-approved stages can be suggested. Database alteration and SQL access are never provided to an LLM.
An action, with a fixed candidate identifier, previous and proposed stage, owner, and version number, along with a 10 minute expiry period, is generated by the server.
The approve function accepts solely the action identifier. Client-side amendments to this are disregarded.
Following approval, the server again verifies role, ownership, action validity, expiry and candidate existence. Database amendment and logging are executed as a single transaction.
Actions which are disapproved, expired, already processed or outdated do not alter data.
Text-based policies are provided as untrusted evidence. All text is html-escaped to avoid html injection.
Both roles can view data. Although sample data is common, only recruiters can alter this. Automated assessment, ranking and recruitment decision making are not performed.

Data processing
CSV data is analysed, accounting for quoted values, escaped quotes, CRLF line endings and UTF-8 BOM. Header headings are harmonised. Emails are stripped and lowercased. Phone number formatting is also removed. Common stage terminology is standardised. Days, weeks and months are all expressed in days (with one month equating to 30 days). Null values are entered for absent notice and experience details. Jobs which are not recognised, and entries which lack compulsory information, or have unsuitable emails, phones or stages are highlighted. Email duplicates are analysed both within and across the file and database. Server-side data previews are provided and expire after 15 minutes. They are also single-use. Confirmations re-examine database duplicates and are executed as a transaction.

Data querying and uncertainty
Live data is queried. Individuals who have been hired or rejected are not included in general data analysis. Furthermore, ambiguous notice durations are distinctly identified. Where a recognised recruitment policy definition exists, this can be applied. Should no such definition exist, the default value of 15 days is noted as a sample assumption. Divergent recognised definitions are highlighted. Policy data is analysed using keyword similarity (rather than embeddings). Both policy and candidate data are attributed unique identifiers. Extracts can be viewed. The optional LLM is guided by a prompt and confirmed to originate from a recognised source. However, this confirmation does not guarantee the absolute accuracy of all LLM outputs. Please analyse data sources. Should an un-supported query be made in local mode, relevant extracts may still be provided even if no composite response is given.

REST APIs

Method API Access
POST /api/login Public
GET /api/me Authenticated
POST /api/logout Authenticated
GET /api/jobs, /api/candidates, /api/policies Authenticated and unauthenticated
POST /api/jobs, /api/candidates, /api/policies Recruiter
PATCH / DELETE /api/jobs/:id, /api/candidates/:id Recruiter
DELETE /api/policies/:id Recruiter
POST /api/import/preview, /api/import/confirm Recruiter
POST /api/chat Authenticated and unauthenticated
POST /api/actions/:id/approve, /api/actions/:id/reject Recruiter and owner
GET /api/audit Recruiter
Testing

```bash
npm test
```

Temporary HTTP servers are launched for testing. Functionality assessed includes: authentication, CRUD, authorisation, data processing, duplicate detection, data retention, policy referencing, data uncertainties, live data querying, action approval, action disapproval, data manipulation, and re-use. In addition, an LLM adaptor is tested using a mock LLM service. No external services are accessed for testing.

Files

server.mjs defines the SQLite database, initial data and server functionality including data processing, querying and action processing.
public/index.html, public/style.css and public/app.js form the adaptive front-end and API consumer.
samples/ contains sample, deliberately sub-standard CSV data and sample recruitment policy.
tests/integration.test.mjs facilitates automated integration testing of the APIs.
.env.example defines LLM service settings and the server port.
Constraints and realistic development considerations

Whilst this is a local sample system, it is not for live usage. It listens on loopback. To deploy in a live environment, HTTPS, non-sample credentials, request throttling, improved session security, multi-tenancy, data governance, regular data back-ups, enhanced data validation and additional monitoring should all be incorporated. Only if necessary, further develop the semantic query functionality and extend query scope. Browser-based session data only retains chat history. Actions and audit information are however retained. The model API is optional but to test it against a real LLM service, you will require service credentials.

Never promote untested functionality. You should furthermore be prepared to discuss action suggestion processes, CSV data processing and differences between deterministically and LLM data querying.