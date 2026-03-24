# CyberAnnotate — Product Requirements Document (PRD)

## Source of Truth for University of Washington RFP #1084381

> **This document is the single source of truth for building CyberAnnotate.**
> Every requirement listed here is extracted directly from the UW RFP #1084381,
> Amendments #1–#4, Q&A (Amendment #3), IT Security Terms, Data Processing Agreement (DPA),
> LTI Rider, UW General Terms and Conditions, and IT Accessibility Rider.
> Nothing has been omitted. Claude Code must implement ALL requirements below.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Architecture Overview](#3-architecture-overview)
4. [LTI 1.3 Canvas Integration (25% weight)](#4-lti-13-canvas-integration)
5. [Core Annotation Engine (15% weight — Feature Set)](#5-core-annotation-engine)
6. [Collaboration Features](#6-collaboration-features)
7. [Reporting & Analytics](#7-reporting--analytics)
8. [AI Capabilities](#8-ai-capabilities)
9. [User Experience & Accessibility (15% weight)](#9-user-experience--accessibility)
10. [Security & Compliance (20% weight)](#10-security--compliance)
11. [Support & Training (10% weight)](#11-support--training)
12. [Data Model](#12-data-model)
13. [API Specification](#13-api-specification)
14. [Infrastructure & DevOps](#14-infrastructure--devops)
15. [Performance Requirements](#15-performance-requirements)
16. [Data Retention & Backup](#16-data-retention--backup)
17. [Insurance & Legal Compliance](#17-insurance--legal-compliance)
18. [Implementation Timeline](#18-implementation-timeline)
19. [Environment Configuration](#19-environment-configuration)
20. [Testing Requirements](#20-testing-requirements)

---

## 1. Project Overview

### 1.1 What Is CyberAnnotate

CyberAnnotate is a cloud-based social annotation platform for higher education. It allows students and instructors to collaboratively annotate texts, PDFs, web pages, audio, and video content directly within the Canvas LMS environment.

### 1.2 Client

- **University of Washington (UW)**
- Three campuses: **Seattle, Bothell, Tacoma**
- LMS: **Canvas** (Instructure)
- Current tool: **Hypothesis** (being evaluated for replacement)

### 1.3 Scale

- **14,062 users** per year (from RFP Section 2.1, "Current Usage")
- **896 courses** per year
- **114 departments** across all 3 campuses
- Design for **20,000+ concurrent users** at peak (start of term)

### 1.4 Contract Structure

- Initial contract term to be negotiated post-award
- UW reserves right to extend month-by-month (RFP Section 2.1)
- Proposal valid for **120 business days** from due date (RFP Section 1.14)
- All information valid for minimum **180 days** (RFP Section 1.5)

### 1.5 Evaluation Criteria (100 points total)

These weights determine what to prioritize in development:

| Weight | Category | RFP Section |
|--------|----------|-------------|
| **25%** | Integration with Canvas LMS | 3.3 |
| **20%** | Compliance & Security (FERPA, GDPR, data security) | 3.3 |
| **15%** | Feature Set (annotation, collaboration, analytics) | 3.3 |
| **15%** | User Experience (accessibility, ease of use, interface) | 3.3 |
| **15%** | Cost (cost-effectiveness, sustainable licensing) | 3.3 |
| **10%** | Support & Training | 3.3 |

---

## 2. Technology Stack

### 2.1 Frontend

```
Framework:     React 18+ with TypeScript
State:         Redux Toolkit (RTK Query for API caching)
Styling:       Tailwind CSS + shadcn/ui component library
PDF Rendering: PDF.js (Mozilla) for in-browser PDF display
Rich Text:     TipTap (ProseMirror-based) for annotation editor
Media Player:  Video.js for audio/video annotation playback
Build:         Vite
Testing:       Vitest + React Testing Library + Playwright (E2E)
Accessibility: axe-core for automated WCAG 2.1 AA auditing
```

### 2.2 Backend

```
Runtime:       Node.js 20 LTS + TypeScript
Framework:     NestJS (modular, enterprise-grade, built-in DI)
ORM:           Prisma (type-safe database access)
Auth:          Passport.js (LTI 1.3, SAML 2.0, OAuth 2.0 strategies)
Validation:    class-validator + class-transformer
WebSocket:     Socket.io (real-time collaboration)
Queue:         BullMQ + Redis (background jobs, notifications)
Search:        OpenSearch (full-text annotation search)
AI/ML:         OpenAI API or AWS Bedrock (annotation quality scoring)
File Storage:  AWS S3 (document and media storage)
```

### 2.3 Database

```
Primary DB:    PostgreSQL 16 (RDS on AWS)
Cache:         Redis 7 (ElastiCache)
Search Index:  OpenSearch (managed, AWS)
Object Store:  AWS S3
```

### 2.4 Infrastructure

```
Cloud:         AWS (us-west-2, Oregon — closest region to Seattle)
Compute:       ECS Fargate (containerized, serverless containers)
CDN:           CloudFront (global content delivery)
DNS:           Route53
SSL:           ACM (AWS Certificate Manager) — TLS 1.3
Secrets:       AWS Secrets Manager
Monitoring:    CloudWatch + Datadog
CI/CD:         GitHub Actions → AWS ECR → ECS Fargate
IaC:           Terraform
Container:     Docker (multi-stage builds)
```

### 2.5 Why This Stack

- **React + NestJS**: Modern, TypeScript end-to-end, large ecosystem, great for LTI integrations
- **PostgreSQL**: Proven for education platforms, ACID compliant, JSONB for flexible annotation data
- **AWS us-west-2**: Lowest latency to UW Seattle, SOC 2 Type II certified, FedRAMP authorized
- **LTI 1.3 native**: NestJS has mature LTI libraries (`ltijs`), Canvas is the LTI reference platform
- **PDF.js**: Same renderer Canvas uses — ensures consistent PDF experience
- **Socket.io**: Real-time collaborative annotations without page refresh

---

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     CANVAS LMS (UW)                         │
│  ┌──────────┐  ┌───────────┐  ┌──────────────┐             │
│  │ LTI 1.3  │  │   NRPS    │  │     AGS      │             │
│  │ Launch   │  │ (Rosters) │  │ (Gradebook)  │             │
│  └────┬─────┘  └─────┬─────┘  └──────┬───────┘             │
│       │              │               │                      │
└───────┼──────────────┼───────────────┼──────────────────────┘
        │              │               │
        ▼              ▼               ▼
┌─────────────────────────────────────────────────────────────┐
│                   AWS CLOUDFRONT (CDN)                       │
└───────────────────────┬─────────────────────────────────────┘
                        │
                        ▼
┌─────────────────────────────────────────────────────────────┐
│              APPLICATION LOAD BALANCER (ALB)                 │
│              (TLS 1.3 termination, WAF attached)            │
└───────────────────────┬─────────────────────────────────────┘
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  API Service │ │  WebSocket   │ │  Worker      │
│  (NestJS)    │ │  Service     │ │  Service     │
│  ECS Fargate │ │  (Socket.io) │ │  (BullMQ)    │
└──────┬───────┘ └──────┬───────┘ └──────┬───────┘
       │                │                │
       ▼                ▼                ▼
┌──────────────────────────────────────────────┐
│           SHARED DATA LAYER                   │
│  ┌────────────┐ ┌───────┐ ┌──────────────┐  │
│  │ PostgreSQL │ │ Redis │ │  OpenSearch   │  │
│  │   (RDS)    │ │       │ │              │  │
│  └────────────┘ └───────┘ └──────────────┘  │
│  ┌────────────┐ ┌───────────────────────┐   │
│  │  AWS S3    │ │  AWS Secrets Manager  │   │
│  │ (files)    │ │                       │   │
│  └────────────┘ └───────────────────────┘   │
└──────────────────────────────────────────────┘
```

---

## 4. LTI 1.3 Canvas Integration

> **Weight: 25% of evaluation score — HIGHEST PRIORITY**

### 4.1 LTI 1.3 Advantage Compliance (REQUIRED)

CyberAnnotate MUST implement full LTI 1.3 Advantage, which includes three services:

#### 4.1.1 Core LTI 1.3 Launch

- Implement OIDC-based launch flow per IMS Global LTI 1.3 spec
- Support `LtiResourceLinkRequest` message type
- Support `LtiDeepLinkingRequest` for content selection
- Validate JWT tokens signed by Canvas platform
- Register as an LTI tool in Canvas Developer Keys
- Use library: `ltijs` (npm package) for Node.js LTI 1.3 implementation

#### 4.1.2 Assignment and Grade Services (AGS)

- **Auto-sync grades to Canvas gradebook** — this is a REQUIRED capability (RFP 2.2: "gradebook")
- Support `Score` and `Result` endpoints
- Push grades on annotation completion, manual instructor action, or AI auto-scoring
- Support Canvas SpeedGrader integration
- **NO manual resync required** (RFP 2.2 Preferred: "Seamless background integration with Canvas without requiring manual steps to resync gradebooks and rosters")

#### 4.1.3 Names and Role Provisioning Services (NRPS)

- **Auto-sync student rosters from Canvas** — REQUIRED (RFP 2.2: "student rosters")
- Pull enrollment data on each course launch
- Detect role changes (student, instructor, TA, designer, observer)
- Sync group memberships from Canvas
- **NO manual resync required** (RFP 2.2 Preferred)

#### 4.1.4 Deep Linking

- Allow instructors to select/create annotation assignments from within Canvas
- Return `LtiDeepLinkingResponse` with resource links
- Support assignment configuration (grading criteria, due dates, group settings)

### 4.2 SSO / Authentication

- **Primary**: LTI 1.3 launch flow (OIDC) — no separate login required
- **Fallback**: SAML 2.0 integration with UW's Shibboleth IdP (UW NetID)
- **API**: OAuth 2.0 for admin API access
- **Requirement**: Students and instructors MUST NOT need to create a separate account (RFP 2.2: "Cloud-based with SSO capabilities")
- Store only the minimum PII needed: LTI user ID, display name, email, role

### 4.3 Canvas-Native Experience

- CyberAnnotate launches as an **embedded iframe** within Canvas
- Must work within Canvas Modules, Assignments, and External Tools
- Must respect Canvas dark mode / theme settings where possible
- All annotation activity accessible without leaving Canvas
- Deep link support for direct links to specific annotations

### 4.4 LTI Rider Compliance (Attachment H)

Per the UW LTI Rider contract, CyberAnnotate MUST:

- Access only: course catalog info, rosters, student emails, assignment scores (LTI Rider §5)
- NOT read Canvas access logs (LTI Rider §6 — explicitly prohibited)
- Treat roster data, student emails, and scores as FERPA education records (LTI Rider §9)
- Act as a "school official" with "legitimate educational interest" under FERPA (LTI Rider §9)
- Prevent re-disclosure of FERPA data for any non-educational purpose (LTI Rider §9)
- Retain records per Washington State records retention laws (RCW 40.14) (LTI Rider §10)
- Cooperate with public records requests (RCW 42.56) (LTI Rider §10)

---

## 5. Core Annotation Engine

> **Weight: 15% of evaluation score — Feature Set**

### 5.1 Text Annotation (REQUIRED — RFP 2.2)

- Highlight text selections with configurable colors (minimum 6 colors)
- Add inline comments to any text selection
- Support rich text in comments (bold, italic, links, images, code blocks)
- Multiple overlapping annotations on the same text passage
- Anchor annotations to specific text positions (survive minor text edits)
- Support annotation on HTML content, EPUB, and plain text

### 5.2 PDF Annotation (REQUIRED — RFP 2.2)

- Render PDFs in-browser using PDF.js
- Text-layer annotation: select and highlight text within PDFs
- Area annotation: draw rectangles/freeform shapes on PDF pages to annotate images, charts, diagrams
- Page-level comments
- Multi-page navigation with annotation markers in sidebar/minimap
- Support PDF files up to 100MB
- Preserve annotation positions across PDF page zoom levels

### 5.3 Web Content Annotation (REQUIRED — RFP 2.2)

- Annotate any public web page by URL
- Proxy/snapshot approach: store a cached copy of the web page at annotation time
- Annotations anchored to DOM elements + text offsets
- Handle dynamic web pages with best-effort anchoring
- Web page preview within Canvas iframe

### 5.4 Multimedia Annotation (PREFERRED — RFP 2.2)

- **Audio annotation**: Time-stamped comments on audio files (MP3, WAV, OGG)
- **Video annotation**: Time-stamped comments on video files (MP4, WebM) and YouTube/Vimeo URLs
- Visual timeline with annotation density markers
- Playback jumps to annotation timestamp on click
- Support for instructor-uploaded media and externally hosted media (via URL)

### 5.5 Multimedia Annotations by Students (PREFERRED — RFP 2.2)

- Students can **record and post audio annotations** (voice comments)
- Students can **record and post video annotations** (webcam recordings)
- In-browser recording using MediaRecorder API
- Maximum recording length: 3 minutes (configurable by instructor)
- Recordings stored in S3, streamed on playback
- Transcription of audio annotations (accessibility requirement)

### 5.6 Annotation Layers (REQUIRED — RFP 2.2)

- **Public layer**: Visible to all course members — default for collaborative annotation
- **Private layer**: Visible only to the annotation author — for personal notes
- **Instructor layer**: Visible only to instructors/TAs — for assessment notes and feedback
- **Group layer**: Visible only to members of a specific Canvas group
- Users can toggle layer visibility
- Layer filtering in the annotation sidebar

---

## 6. Collaboration Features

> Part of Feature Set (15% weight)

### 6.1 Threaded Discussions (REQUIRED — RFP 2.2)

- Multi-level reply chains on each annotation (minimum 5 levels deep)
- Reply notifications (in-app + email digest)
- Ability to resolve/close threads (instructor action)
- Thread sorting: newest first, oldest first, most replies
- Unread indicator for new replies

### 6.2 Group Annotations (REQUIRED — RFP 2.2)

- Mirror Canvas course groups automatically via NRPS
- Instructor can create custom annotation groups within CyberAnnotate
- Private group annotation layers visible only to group members
- Group-level analytics (participation per group)
- Support for Canvas group sets (multiple grouping schemes)

### 6.3 User Tagging (REQUIRED — RFP 2.2)

- @mention functionality in annotation comments
- Auto-complete from course roster (synced via NRPS)
- Tagged user receives notification (in-app + optional email)
- @instructor shortcut to tag all instructors/TAs
- Clickable tags that navigate to user's annotation history in the document

### 6.4 Real-Time Collaboration

- WebSocket-based live updates via Socket.io
- See other users' annotations appear in real-time without page refresh
- Typing indicators when someone is composing a reply
- Presence indicators showing who is currently viewing the document
- Optimistic UI updates with server reconciliation

### 6.5 Notifications

- In-app notification center (bell icon)
- Email digest options: immediate, daily, weekly, off
- Notification types: new reply, @mention, instructor feedback, grade posted, thread resolved
- Configurable per-course notification preferences

---

## 7. Reporting & Analytics

> Part of Feature Set (15% weight)

### 7.1 Instructor Dashboard (REQUIRED — RFP 2.2: "Reporting and analytics features")

- Per-student annotation count and engagement metrics
- Annotation quality indicators (word count, evidence of critical thinking)
- Heatmap visualization: annotation density overlay on the document
- Participation timeline: when students annotated (useful for deadlines)
- Export reports as CSV and PDF
- Filter by assignment, date range, student, group
- At-a-glance view: who has/hasn't started annotating

### 7.2 Administration Panel (REQUIRED — RFP 2.2: "Administration panel for central troubleshooting of activities")

- **Central admin dashboard** for UW-IT administrators
- Institution-wide usage metrics across all courses
- Department-level and campus-level aggregation (Seattle, Bothell, Tacoma)
- License utilization tracking (active users vs. total)
- Activity monitoring: view annotation activity across all courses
- Troubleshooting tools: search by user, course, or assignment to diagnose issues
- System health status: uptime, error rates, latency metrics
- User management: view/deactivate users, role assignments
- LTI connection status monitoring

### 7.3 Student Analytics

- Personal annotation history across all courses
- Progress indicators for current assignments
- Peer comparison (anonymized): "You've made X annotations vs. class average of Y"
- Reading progress tracker

---

## 8. AI Capabilities

> **PREFERRED but strategically important (RFP 2.2)**

### 8.1 AI Coaching for Students (PREFERRED — RFP 2.2)

- Real-time feedback on annotation quality as students type
- Non-intrusive suggestions: "Consider providing evidence for your claim" / "Try connecting this to the main thesis"
- Quality scoring dimensions: depth of analysis, evidence use, engagement with peers, relevance
- AI suggestions appear as dismissible tooltips — never block submission
- Configurable by instructor: can enable/disable, adjust sensitivity
- Does NOT auto-generate annotations for students (academic integrity)

### 8.2 AI-Assisted Instructor Feedback (PREFERRED — RFP 2.2)

- Auto-scoring based on configurable rubric criteria (quantity, quality, timeliness, peer interaction)
- AI-generated summary of key discussion themes per document
- "Confusion report": identify passages where students expressed confusion or asked many questions
- Suggested feedback templates based on common annotation patterns
- Batch grading assistance: instructor reviews AI-suggested scores, approves/adjusts
- Grades sync to Canvas gradebook via AGS

### 8.3 AI Implementation Notes

- Use AWS Bedrock (Claude or equivalent) or OpenAI API for NLP
- All AI processing uses **only the annotation text** — no student PII sent to AI models
- AI features must be **opt-in per course** (instructor setting)
- AI model must NOT be trained on UW student data (per DPA: no secondary use of UPD)
- Provide transparency: students can see their AI quality score breakdown
- Log all AI interactions for auditability

---

## 9. User Experience & Accessibility

> **Weight: 15% of evaluation score**

### 9.1 Accessibility Compliance (REQUIRED — RFP 2.2 + Attachment F)

CyberAnnotate MUST meet:

- **WCAG 2.1 Level AA** compliance (minimum)
- **Section 508** of the Rehabilitation Act
- UW IT Accessibility Rider (Attachment F) requirements

Specific implementation requirements:

- Full keyboard navigation for ALL features (Tab, Enter, Escape, Arrow keys)
- Screen reader compatibility: ARIA labels, roles, live regions on all interactive elements
- Tested with JAWS, NVDA, and VoiceOver
- High-contrast mode toggle
- Customizable font size (75%–200% zoom without horizontal scroll)
- Alternative text for all images and visual elements
- Closed captions for all video content
- Transcripts for all audio content (including student audio annotations)
- Color is never the sole means of conveying information
- Focus management: visible focus indicators, logical tab order
- Skip navigation links
- Error messages associated with form fields via `aria-describedby`
- Minimum touch target size of 44x44px for mobile
- Automated accessibility testing in CI/CD pipeline using axe-core

### 9.2 Instructor UX (PREFERRED — RFP 2.2: "Ease of use for instructors")

- Assignment creation in **under 3 clicks** from Canvas
- Drag-and-drop document upload (PDF, DOCX, EPUB, HTML, URL)
- Template-based assignment creation (e.g., "Close Reading", "Peer Review", "Research Critique")
- Batch operations: apply settings across multiple sections
- Inline grading: grade annotations directly from the reading view
- SpeedGrader integration: navigate between students within CyberAnnotate
- Mobile-friendly instructor view for on-the-go monitoring
- Setup time: **under 5 minutes** for a new annotation assignment

### 9.3 Student UX (PREFERRED — RFP 2.2: "Ease of use for students")

- **Zero-click login** through Canvas LTI launch
- Clean, distraction-free reading environment (reader mode)
- Intuitive highlight → comment workflow (select text → popup appears)
- Mobile-responsive design optimized for touch annotation
- Offline reading capability with annotation sync upon reconnection (PWA)
- Dark mode support
- Annotation bookmarking and personal organization
- Onboarding: first-time guided tutorial (dismissible)

### 9.4 Modern User Interface (PREFERRED — RFP 2.2)

- Clean, contemporary design language (not dated or cluttered)
- Contextual toolbars: annotation tools appear only when relevant
- Responsive layout: desktop, tablet, and mobile breakpoints
- Animation and transitions for smooth interactions (respect `prefers-reduced-motion`)
- Customizable layout: sidebar position (left/right/bottom), width adjustable
- Document viewer fills available space — no unnecessary chrome

### 9.5 Mobile & Cross-Platform (REQUIRED — RFP 2.2)

- Full functionality on: Chrome, Firefox, Safari, Edge (latest 2 versions)
- Full functionality on: Windows, macOS, ChromeOS, iOS, Android
- Touch-optimized annotation tools for tablets and phones
- Responsive breakpoints: 320px, 768px, 1024px, 1440px
- Progressive Web App (PWA) for offline reading capability
- No native app required — fully browser-based

---

## 10. Security & Compliance

> **Weight: 20% of evaluation score — SECOND HIGHEST PRIORITY**

### 10.1 FERPA Compliance (REQUIRED — RFP 2.2 + LTI Rider §9)

- CyberAnnotate operates as a **"school official"** under FERPA
- Access student data only for **"legitimate educational interest"**
- **No re-disclosure** of FERPA-protected education records
- **No selling** of student data
- **No advertising** within the platform
- **No use of student data for marketing** purposes
- Students cannot be required to create accounts outside Canvas SSO
- Parents/eligible students can request access to their annotation data
- Annual FERPA training for all CyberAnnotate personnel with data access

### 10.2 GDPR Compliance (REQUIRED — RFP 2.2 + DPA)

- Support data portability: export all user data in machine-readable format (JSON/CSV)
- Right to erasure: delete all user data upon request (within 30 days)
- Data processing only for the stated educational purpose (DPA §4.1)
- No secondary use of University Personal Data (DPA §4.1)
- Data Processing Agreement compliance per UW DPA template (Attachment A)
- Consent mechanisms where required
- Breach notification within **72 hours** (DPA Incident Response provisions)
- Sub-processor management: maintain a list of sub-processors, notify UW of changes (DPA §3.3)

### 10.3 Data Processing Agreement Compliance (Attachment A — DPA)

CyberAnnotate MUST comply with ALL DPA provisions:

- **Standard of Care** (DPA §3): Personnel must be trained and vetted
- **Purpose Limitation** (DPA §4): Process UPD only for the stated Purpose
- **Non-Disclosure** (DPA §5): No disclosure to third parties without UW written permission
- **Compliance** (DPA §6): Full compliance with FERPA, HIPAA (if applicable), GDPR
- **Data Breach Response** (DPA §7): Notify UW without undue delay, cooperate in investigation
- **Data Return/Destruction** (DPA §8): On contract end, return or destroy all UPD per UW instructions
- **Audit Rights** (DPA §9): UW may audit CyberAnnotate's data handling practices
- **Sub-processor Obligations** (DPA §3.3): Any sub-processor must have equivalent DPA terms

### 10.4 IT Security Terms Compliance (Attachment G)

CyberAnnotate MUST comply with ALL IT Security Terms:

#### 10.4.1 Data Ownership (§II.1, §III.2)

- UW retains all ownership of University Data
- Markings on University Data must be preserved
- Least-privilege access to University Data

#### 10.4.2 Information Security Architecture (§III.6)

- **Defense in depth**: Controls at multiple layers (network, application, data)
- **Personnel vetting**: Background checks for employees with data access (§III.6.c)
- **Separation of duties**: No single person has unrestricted access (§III.6.c)
- **Change management**: Documented procedures for all system changes (§III.6.d)
- **SDLC with security**: Security baked into development lifecycle (§III.6.e)
- **Network segmentation**: Isolate CyberAnnotate from other systems (§III.6.f)
- **Perimeter monitoring**: Monitor for vulnerabilities, threats, and malicious code (§III.6.f)
- **Access control**: RBAC with principle of least privilege (§III.6.g)
- **Encryption**: AES-256 at rest, TLS 1.3 in transit (§III.6.h) — discontinue compromised methods
- **Backup and restoration**: Documented backup/restore process (§III.6.i)
- **Business continuity/DR plan**: Documented and tested (§III.6.i)
- **Physical protections**: AWS data centers meet this (§III.6.j)
- **Regular security assessments**: Testing effectiveness of all measures (§III.6.k)
- **Executive summary of assessments**: Provide to UW upon request (§III.6.k)
- **UW audit rights**: UW may conduct additional security tests (§III.6.k.i)

#### 10.4.3 Incident Response (§III.5)

- Maintain an incident response plan
- Notify UW **without undue delay** of any incident involving University Data
- Cooperate with UW to: investigate, preserve evidence, contain, remediate, mitigate
- If incident is CyberAnnotate's fault: provide notice and credit monitoring at own expense (§III.5.d)
- Participate in "lessons learned" activities (§III.5.a)

#### 10.4.4 Transition Services (§III.10)

- On contract end: follow UW instructions for data preservation, transfer, or destruction
- If UW doesn't provide instructions: transfer all University Data to UW
- On breach termination: continue service at contract rates while UW finds replacement

### 10.5 Encryption Requirements

```
In Transit:  TLS 1.3 (minimum TLS 1.2 fallback)
At Rest:     AES-256 (database, S3, backups)
Key Mgmt:    AWS KMS with customer-managed keys
Passwords:   bcrypt with minimum 12 rounds (if any local passwords exist)
Tokens:      JWT with RS256 signing, 1-hour expiry, refresh token rotation
```

### 10.6 Application Security

- OWASP Top 10 mitigation implemented and tested
- Automated SAST scanning (Snyk or SonarQube) in CI/CD
- Automated DAST scanning (OWASP ZAP) on staging
- Dependency vulnerability scanning (Dependabot / Snyk)
- Content Security Policy (CSP) headers
- CORS configured to allow only Canvas domains and CyberAnnotate domains
- Rate limiting on all API endpoints
- Input validation and sanitization on all user input
- SQL injection prevention via Prisma parameterized queries
- XSS prevention via React's default escaping + DOMPurify for rich text
- CSRF protection via SameSite cookies + CSRF tokens
- Secure cookie flags: HttpOnly, Secure, SameSite=Lax
- Clickjacking protection: X-Frame-Options configured for Canvas iframe embedding

### 10.7 Role-Based Access Control (RBAC)

```
Roles (mapped from Canvas LTI roles):
├── Super Admin (UW-IT administrators)
│   ├── Full system configuration
│   ├── Institution-wide analytics
│   ├── User management
│   └── LTI connection management
├── Instructor
│   ├── Create/manage annotation assignments
│   ├── View all annotations in their courses
│   ├── Grade annotations
│   ├── Configure AI features per course
│   └── View course-level analytics
├── Teaching Assistant (TA)
│   ├── View all annotations in assigned courses
│   ├── Grade annotations (if permitted by instructor)
│   └── Respond to student annotations
├── Student
│   ├── Create annotations (public and private)
│   ├── Reply to peer annotations
│   ├── View personal analytics
│   └── Export personal annotations
└── Observer
    ├── View-only access to course annotations
    └── No annotation creation privileges
```

### 10.8 Audit Logging

- Log ALL access to University Data (who, what, when, from where)
- Log all authentication events (success and failure)
- Log all administrative actions (configuration changes, role changes)
- Log all data exports and downloads
- Logs stored in CloudWatch with 7-year retention (exceeds 5-year requirement)
- Logs encrypted at rest
- Tamper-evident log storage (append-only, checksummed)
- Provide audit reports to UW upon request

---

## 11. Support & Training

> **Weight: 10% of evaluation score**

### 11.1 Dedicated Account Manager (REQUIRED — RFP 2.2)

- Single dedicated account manager / customer success manager
- Serves as primary contact for UW-IT
- Based in Seattle/Renton area for on-site coordination
- Available for regular check-ins with procurement team and stakeholders (RFP 2.2)

### 11.2 Customer Support (REQUIRED — RFP 2.2)

- **Email support**: Monday–Friday, 7:00 AM – 7:00 PM PST
- **Response times**: 4 hours for critical issues, 24 hours for standard
- **Emergency**: 24/7 phone and email for platform-down or data security incidents
- **Help center**: Searchable knowledge base with articles, FAQs, troubleshooting
- **Video tutorials**: Step-by-step guides for common tasks
- **In-app help**: Contextual tooltips and guided walkthroughs

### 11.3 Training (REQUIRED — RFP 2.2)

- **Administrator training**: Live sessions on platform config, LMS integration, troubleshooting
- **Instructor training**: Self-paced modules + live webinars + quick-start guides
- **Student orientation**: In-app tutorial (< 3 minutes), printable quick-reference card
- **Training sessions for administrators** (RFP 2.2 — explicitly required)
- **Implementation guidance** (RFP 2.2 — explicitly required)

### 11.4 Product Demonstrations (REQUIRED — RFP 2.2)

- Live product demonstrations for evaluation committee
- Individual test/sandbox environments for faculty and student evaluators
- Dedicated UW test instance for evaluation period (through end of May 2026)

### 11.5 Help Documentation (REQUIRED — RFP 2.2: "robust vendor support, including help documentation")

- Comprehensive online help center
- Video tutorials for instructors and students
- API documentation (OpenAPI/Swagger)
- Release notes for all platform updates
- Dedicated UW-branded support portal option

---

## 12. Data Model

### 12.1 Core Entities

```sql
-- Users (synced from Canvas via LTI/NRPS)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_user_id VARCHAR(255) NOT NULL UNIQUE,
  email VARCHAR(255),
  display_name VARCHAR(255) NOT NULL,
  avatar_url TEXT,
  institution_id UUID REFERENCES institutions(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Institutions
CREATE TABLE institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL, -- "University of Washington"
  canvas_url VARCHAR(255) NOT NULL, -- Canvas instance URL
  lti_client_id VARCHAR(255) NOT NULL,
  lti_deployment_id VARCHAR(255) NOT NULL,
  settings JSONB DEFAULT '{}', -- institution-wide settings
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Courses (synced from Canvas)
CREATE TABLE courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canvas_course_id VARCHAR(255) NOT NULL,
  institution_id UUID REFERENCES institutions(id),
  title VARCHAR(500) NOT NULL,
  campus VARCHAR(50), -- 'seattle', 'bothell', 'tacoma'
  department VARCHAR(255),
  term VARCHAR(50),
  settings JSONB DEFAULT '{}', -- course-level settings (AI on/off, etc.)
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Course Enrollments (synced from Canvas NRPS)
CREATE TABLE enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  course_id UUID REFERENCES courses(id),
  role VARCHAR(50) NOT NULL, -- 'instructor', 'ta', 'student', 'observer'
  canvas_enrollment_id VARCHAR(255),
  active BOOLEAN DEFAULT true,
  UNIQUE(user_id, course_id)
);

-- Documents (content to annotate)
CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES courses(id),
  created_by UUID REFERENCES users(id),
  title VARCHAR(500) NOT NULL,
  doc_type VARCHAR(50) NOT NULL, -- 'pdf', 'html', 'url', 'text', 'audio', 'video'
  source_url TEXT, -- original URL or S3 path
  s3_key TEXT, -- stored file path in S3
  file_size_bytes BIGINT,
  page_count INTEGER,
  duration_seconds INTEGER, -- for audio/video
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Assignments (LTI-linked)
CREATE TABLE assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES courses(id),
  document_id UUID REFERENCES documents(id),
  canvas_assignment_id VARCHAR(255), -- for AGS grade sync
  canvas_resource_link_id VARCHAR(255), -- from LTI launch
  title VARCHAR(500) NOT NULL,
  instructions TEXT,
  due_date TIMESTAMPTZ,
  points_possible DECIMAL(10,2),
  grading_type VARCHAR(50) DEFAULT 'manual', -- 'manual', 'ai_assisted', 'auto'
  ai_scoring_enabled BOOLEAN DEFAULT false,
  ai_coaching_enabled BOOLEAN DEFAULT false,
  min_annotations INTEGER, -- optional minimum
  annotation_layer VARCHAR(50) DEFAULT 'public', -- default layer
  group_set_id UUID, -- if group assignment
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Annotations (the core entity)
CREATE TABLE annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES documents(id),
  assignment_id UUID REFERENCES assignments(id),
  author_id UUID REFERENCES users(id),
  parent_id UUID REFERENCES annotations(id), -- for threaded replies
  layer VARCHAR(50) NOT NULL DEFAULT 'public', -- 'public', 'private', 'instructor', 'group'
  group_id UUID, -- if group layer
  
  -- Anchor data (where in the document)
  anchor_type VARCHAR(50) NOT NULL, -- 'text', 'area', 'page', 'timestamp'
  anchor_data JSONB NOT NULL,
  -- For text: { "startOffset": 100, "endOffset": 150, "quote": "selected text", "context": {...} }
  -- For area: { "page": 1, "x": 10, "y": 20, "width": 100, "height": 50 }
  -- For timestamp: { "startTime": 30.5, "endTime": 45.0 }
  -- For page: { "page": 3 }
  
  -- Content
  body TEXT NOT NULL, -- rich text (HTML sanitized)
  body_plain TEXT, -- plain text version for search/AI
  media_url TEXT, -- S3 URL if multimedia annotation
  media_type VARCHAR(50), -- 'audio', 'video' if multimedia
  media_duration_seconds INTEGER,
  
  -- Metadata
  highlight_color VARCHAR(20) DEFAULT '#FFEB3B',
  is_resolved BOOLEAN DEFAULT false,
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  word_count INTEGER,
  ai_quality_score DECIMAL(3,2), -- 0.00 to 1.00
  
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ -- soft delete
);

-- Annotation Tags (@mentions)
CREATE TABLE annotation_mentions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  annotation_id UUID REFERENCES annotations(id) ON DELETE CASCADE,
  mentioned_user_id UUID REFERENCES users(id),
  notified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Grades (synced to Canvas via AGS)
CREATE TABLE grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID REFERENCES assignments(id),
  student_id UUID REFERENCES users(id),
  score DECIMAL(10,2),
  max_score DECIMAL(10,2),
  graded_by UUID REFERENCES users(id), -- null if AI auto-graded
  grading_method VARCHAR(50), -- 'manual', 'ai_suggested', 'ai_auto'
  ai_score_breakdown JSONB, -- { "quantity": 0.8, "quality": 0.7, ... }
  canvas_synced BOOLEAN DEFAULT false,
  canvas_synced_at TIMESTAMPTZ,
  feedback TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(assignment_id, student_id)
);

-- Notifications
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  type VARCHAR(50) NOT NULL, -- 'reply', 'mention', 'grade', 'feedback', 'resolved'
  annotation_id UUID REFERENCES annotations(id),
  message TEXT NOT NULL,
  read BOOLEAN DEFAULT false,
  emailed BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audit Log
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL, -- 'annotation.create', 'grade.update', 'user.login', etc.
  resource_type VARCHAR(50), -- 'annotation', 'assignment', 'grade', 'user'
  resource_id UUID,
  ip_address INET,
  user_agent TEXT,
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX idx_annotations_document ON annotations(document_id);
CREATE INDEX idx_annotations_assignment ON annotations(assignment_id);
CREATE INDEX idx_annotations_author ON annotations(author_id);
CREATE INDEX idx_annotations_parent ON annotations(parent_id);
CREATE INDEX idx_annotations_created ON annotations(created_at);
CREATE INDEX idx_enrollments_user ON enrollments(user_id);
CREATE INDEX idx_enrollments_course ON enrollments(course_id);
CREATE INDEX idx_grades_assignment ON grades(assignment_id);
CREATE INDEX idx_grades_student ON grades(student_id);
CREATE INDEX idx_notifications_user ON notifications(user_id, read);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id, created_at);
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
```

---

## 13. API Specification

### 13.1 API Design Principles

- RESTful JSON API
- Versioned: `/api/v1/...`
- Authentication: JWT Bearer tokens (from LTI launch) or API keys (admin)
- Pagination: cursor-based for large result sets
- Rate limiting: 100 req/min per user, 1000 req/min per institution
- OpenAPI 3.0 documentation auto-generated

### 13.2 Core Endpoints

```
# LTI
POST   /lti/launch              # OIDC initiation
POST   /lti/callback             # LTI launch callback
POST   /lti/deep-linking         # Deep linking response

# Documents
GET    /api/v1/courses/:courseId/documents
POST   /api/v1/courses/:courseId/documents
GET    /api/v1/documents/:id
DELETE /api/v1/documents/:id

# Assignments
GET    /api/v1/courses/:courseId/assignments
POST   /api/v1/courses/:courseId/assignments
GET    /api/v1/assignments/:id
PUT    /api/v1/assignments/:id
DELETE /api/v1/assignments/:id

# Annotations
GET    /api/v1/documents/:docId/annotations?layer=public&assignment=:id
POST   /api/v1/documents/:docId/annotations
GET    /api/v1/annotations/:id
PUT    /api/v1/annotations/:id
DELETE /api/v1/annotations/:id
POST   /api/v1/annotations/:id/reply
POST   /api/v1/annotations/:id/resolve

# Grades
GET    /api/v1/assignments/:id/grades
PUT    /api/v1/assignments/:id/grades/:studentId
POST   /api/v1/assignments/:id/grades/sync  # Push to Canvas

# Analytics
GET    /api/v1/courses/:courseId/analytics
GET    /api/v1/assignments/:id/analytics
GET    /api/v1/admin/analytics?campus=seattle&department=english

# AI
POST   /api/v1/annotations/:id/ai-feedback   # Get AI coaching
POST   /api/v1/assignments/:id/ai-score       # AI auto-scoring

# Notifications
GET    /api/v1/notifications
PUT    /api/v1/notifications/:id/read
PUT    /api/v1/notifications/read-all

# Admin
GET    /api/v1/admin/institutions/:id/usage
GET    /api/v1/admin/health
GET    /api/v1/admin/audit-logs

# WebSocket Events (Socket.io)
annotation:created    # New annotation in document
annotation:updated    # Annotation edited
annotation:deleted    # Annotation removed
annotation:replied    # Reply added
user:presence         # User joined/left document
typing:start          # User started typing
typing:stop           # User stopped typing
```

---

## 14. Infrastructure & DevOps

### 14.1 Environment Setup

```
Environments:
├── Development  (dev.cyberannotate.com)
├── Staging      (staging.cyberannotate.com)
├── Production   (app.cyberannotate.com)
└── UW Test      (uw-test.cyberannotate.com)  # Dedicated UW evaluation instance
```

### 14.2 CI/CD Pipeline

```yaml
# GitHub Actions workflow
trigger: push to main / PR

steps:
  1. Lint (ESLint + Prettier)
  2. Type check (TypeScript)
  3. Unit tests (Vitest)
  4. Accessibility audit (axe-core)
  5. SAST scan (Snyk)
  6. Build Docker images
  7. Push to ECR
  8. Deploy to staging (auto)
  9. E2E tests (Playwright against staging)
  10. DAST scan (OWASP ZAP against staging)
  11. Deploy to production (manual approval)
```

### 14.3 Monitoring & Alerting

```
Uptime:        AWS Route53 health checks + Datadog synthetic monitors
APM:           Datadog APM for request tracing
Logs:          CloudWatch Logs → Datadog for centralized search
Metrics:       CloudWatch metrics + custom Datadog dashboards
Alerts:        PagerDuty integration for P1/P2 incidents
  - P1 (platform down): Page immediately, 24/7
  - P2 (degraded performance): Alert, business hours response
  - P3 (non-critical): Ticket, next business day
Error Tracking: Sentry for frontend and backend error capture
```

### 14.4 Disaster Recovery

```
RTO (Recovery Time Objective):  4 hours
RPO (Recovery Point Objective): 1 hour
Backup frequency:               Daily full + continuous WAL archival (PostgreSQL)
Backup retention:               30 days (hot) + 1 year (cold/glacier)
Multi-AZ:                       Yes (RDS Multi-AZ, ECS multi-AZ)
Cross-region:                   DR replica in us-east-1
DR testing:                     Annual (per IT Security Terms §III.6.i)
```

---

## 15. Performance Requirements

> **From RFP 2.2: "High system uptime and reliability", "Scalable infrastructure", "Low-latency interaction"**

### 15.1 Uptime

- **99.9% SLA** (8.76 hours max unplanned downtime per year)
- Maintenance windows: Saturday 2:00–6:00 AM PST (with 72-hour advance notice)

### 15.2 Latency

- API response time: **< 200ms** at p95 for reads, **< 500ms** for writes
- Page load (LTI launch to interactive): **< 3 seconds** on broadband
- PDF rendering: **< 2 seconds** for first page of 50-page document
- WebSocket message delivery: **< 100ms**
- Search results: **< 500ms**

### 15.3 Scalability

- Support **20,000 concurrent users** at peak (start of term)
- Auto-scaling: ECS Fargate scales from 2 to 20 tasks based on CPU/memory
- Database: RDS db.r6g.xlarge with read replicas for analytics
- CDN: CloudFront for static assets and PDF delivery
- Load tested to 2x expected peak before each academic term

### 15.4 Capacity

- Maximum document size: 100MB (PDF), 500MB (video)
- Maximum annotations per document: 10,000
- Maximum concurrent viewers per document: 500
- Storage: S3 Standard with lifecycle policies (IA after 1 year, Glacier after 5 years)

---

## 16. Data Retention & Backup

> **From RFP 2.2: "Retention of activities for 5+ years"**

### 16.1 Retention Policy

```
Annotation data:       5+ years (REQUIRED by RFP)
Audit logs:            7 years
User account data:     Duration of contract + 1 year
Uploaded documents:    5+ years (same as annotations)
Grades:                5+ years
Backups:               30 days hot, 1 year warm, 7 years cold
Notification history:  1 year
Session data:          30 days
```

### 16.2 Data Export

- UW can request full data export at any time (per DPA)
- Export formats: JSON, CSV, PDF
- Bulk export API for institutional data
- Individual student data export (GDPR right to portability)

### 16.3 Data Destruction

- On contract termination: follow UW instructions (IT Security Terms §III.10)
- Default: transfer all University Data to UW within 30 days
- Certified destruction with written confirmation if requested
- Ensure data is removed from backups within 90 days of destruction request

---

## 17. Insurance & Legal Compliance

> **From IT Security Terms — Cyber Liability Rider**

### 17.1 Required Insurance Coverage

Per the UW Cyber Liability Rider (Attachment G, §13):

- **Internet Professional Liability / E&O**: $2 million per occurrence / aggregate
- **Cyber Liability / ID Theft and Extortion**: $2 million per occurrence / aggregate
- **Umbrella Liability**: $1 million aggregate (if contract exceeds $25K)

### 17.2 Washington State Public Records

Per RFP Section 1.13 and LTI Rider §10:

- UW is subject to **RCW 42.56** (Public Records Act)
- CyberAnnotate must cooperate with public records requests
- Retain records per **RCW 40.14** (records retention)
- Clearly mark any proprietary information (but not entire sections)

---

## 18. Implementation Timeline

> **Evaluation must be complete by end of May 2026 (Amendment #3 Q&A)**

```
Phase 1 — Contract Award & Kickoff (Weeks 1–2)
  ├── Contract execution
  ├── Kickoff meeting with UW stakeholders
  ├── Requirements validation
  └── SSO + Canvas LTI setup in staging

Phase 2 — Integration & Testing (Weeks 3–6)
  ├── Canvas LTI 1.3 deployment + testing
  ├── SSO configuration with UW NetID
  ├── Data migration planning (from Hypothesis)
  └── UAT with UW-IT team

Phase 3 — Pilot & Evaluation (Weeks 7–12)
  ├── Faculty and student pilot testing
  ├── Training sessions
  ├── Feedback collection
  └── Evaluation report preparation

Phase 4 — Full Deployment (Weeks 13–16)
  ├── Campus-wide rollout (Seattle, Bothell, Tacoma)
  ├── Ongoing training and support
  └── Transition support from Hypothesis
```

---

## 19. Environment Configuration

### 19.1 Environment Variables

```env
# Application
NODE_ENV=production
PORT=3000
API_URL=https://app.cyberannotate.com
FRONTEND_URL=https://app.cyberannotate.com
CORS_ORIGINS=https://*.instructure.com,https://canvas.uw.edu

# Database
DATABASE_URL=postgresql://user:pass@host:5432/cyberannotate
REDIS_URL=redis://host:6379

# AWS
AWS_REGION=us-west-2
S3_BUCKET=cyberannotate-documents
S3_MEDIA_BUCKET=cyberannotate-media

# LTI 1.3
LTI_PLATFORM_URL=https://canvas.uw.edu
LTI_CLIENT_ID=<from Canvas Developer Keys>
LTI_DEPLOYMENT_ID=<from Canvas>
LTI_AUTH_ENDPOINT=https://canvas.uw.edu/api/lti/authorize_redirect
LTI_TOKEN_ENDPOINT=https://canvas.uw.edu/login/oauth2/token
LTI_KEYSET_ENDPOINT=https://canvas.uw.edu/api/lti/security/jwks
LTI_TOOL_KEYSET_URL=https://app.cyberannotate.com/.well-known/jwks.json

# AI (optional, instructor-enabled)
AI_PROVIDER=bedrock  # or 'openai'
AI_MODEL=anthropic.claude-sonnet-4-20250514
AI_API_KEY=<stored in Secrets Manager>

# OpenSearch
OPENSEARCH_URL=https://search-cyberannotate.us-west-2.es.amazonaws.com

# Monitoring
DATADOG_API_KEY=<stored in Secrets Manager>
SENTRY_DSN=<stored in Secrets Manager>
```

### 19.2 Canvas Developer Key Configuration

```json
{
  "title": "CyberAnnotate",
  "description": "Social Annotation Platform",
  "oidc_initiation_url": "https://app.cyberannotate.com/lti/launch",
  "target_link_uri": "https://app.cyberannotate.com/lti/callback",
  "scopes": [
    "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem",
    "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly",
    "https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly",
    "https://purl.imsglobal.org/spec/lti-ags/scope/score",
    "https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly"
  ],
  "extensions": [
    {
      "platform": "canvas.instructure.com",
      "settings": {
        "placements": [
          {
            "placement": "assignment_selection",
            "message_type": "LtiDeepLinkingRequest",
            "target_link_uri": "https://app.cyberannotate.com/lti/deep-linking"
          },
          {
            "placement": "course_navigation",
            "message_type": "LtiResourceLinkRequest",
            "target_link_uri": "https://app.cyberannotate.com/lti/callback",
            "default": "disabled"
          }
        ]
      }
    }
  ],
  "public_jwk_url": "https://app.cyberannotate.com/.well-known/jwks.json",
  "custom_fields": {
    "canvas_course_id": "$Canvas.course.id",
    "canvas_user_id": "$Canvas.user.id",
    "canvas_user_login_id": "$Canvas.user.loginId"
  }
}
```

---

## 20. Testing Requirements

### 20.1 Unit Tests

- Minimum **80% code coverage** for backend
- Minimum **70% code coverage** for frontend
- Test all API endpoints, business logic, and data transformations
- Test LTI launch flow, token validation, and grade sync

### 20.2 Integration Tests

- Test Canvas LTI 1.3 integration end-to-end
- Test NRPS roster sync
- Test AGS grade push
- Test SSO flow
- Test WebSocket real-time features
- Test PDF rendering and annotation anchoring

### 20.3 Accessibility Tests

- Automated: axe-core scan on every page/component (CI/CD gate)
- Manual: keyboard-only navigation testing
- Screen reader testing with JAWS, NVDA, VoiceOver
- Color contrast validation (4.5:1 minimum for normal text, 3:1 for large text)

### 20.4 Security Tests

- SAST: Every PR (Snyk)
- DAST: Weekly on staging (OWASP ZAP)
- Dependency audit: Daily (Dependabot)
- Penetration test: Annually (third-party)
- Provide executive summary to UW (IT Security Terms §III.6.k)

### 20.5 Performance Tests

- Load test: k6 or Artillery simulating 20,000 concurrent users
- Stress test: 2x peak load to find breaking points
- Soak test: 24-hour sustained load at expected normal usage
- Run before each academic term start

### 20.6 E2E Tests (Playwright)

```
Critical user flows to test:
├── LTI launch from Canvas → CyberAnnotate opens
├── Instructor creates assignment → students see it
├── Student highlights text → annotation saved
├── Student replies to peer → notification sent
├── Instructor grades → grade syncs to Canvas
├── AI coaching appears for student (when enabled)
├── Admin views institution-wide analytics
├── PDF upload → render → annotate → save
├── Audio/video annotation with timestamp
├── Group annotation visibility (group members only)
├── Private annotation visibility (author only)
├── Mobile responsive layout
└── Accessibility: full keyboard navigation flow
```

---

## Appendix A: RFP Document Cross-Reference

| Requirement | Source Document | Section |
|------------|----------------|---------|
| Annotate texts, PDFs, web content | RFP | 2.2 |
| Private and public annotation layers | RFP | 2.2 |
| Threaded discussions, group annotations, tagging | RFP | 2.2 |
| LTI integration with Canvas (rosters + gradebook) | RFP | 2.2 |
| Reporting and analytics | RFP | 2.2 |
| Administration panel for troubleshooting | RFP | 2.2 |
| Cloud-based with SSO | RFP | 2.2 |
| Compliance with privacy & security policies | RFP | 2.2 |
| Compliance with accessibility requirements | RFP | 2.2 |
| Mobile and cross-platform | RFP | 2.2 |
| Retention of activities 5+ years | RFP | 2.2 |
| High uptime and reliability | RFP | 2.2 |
| Scalable infrastructure | RFP | 2.2 |
| Low-latency interaction | RFP | 2.2 |
| Multimedia annotation (audio/video) | RFP | 2.2 (preferred) |
| Student multimedia annotations | RFP | 2.2 (preferred) |
| Modern user interface | RFP | 2.2 (preferred) |
| Ease of use (instructors + students) | RFP | 2.2 (preferred) |
| Seamless Canvas sync (no manual resync) | RFP | 2.2 (preferred) |
| AI feedback for instructors | RFP | 2.2 (preferred) |
| AI coaching for students | RFP | 2.2 (preferred) |
| Product demos + test environments | RFP | 2.2 |
| Single account manager | RFP | 2.2 |
| Training for administrators | RFP | 2.2 |
| 14,000+ users | RFP | 2.1 / Amendment #3 Q&A |
| Testing complete by May 2026 | Amendment #3 Q&A | — |
| FERPA school official designation | LTI Rider | §9 |
| No reading Canvas access logs | LTI Rider | §6 |
| No re-disclosure of FERPA data | LTI Rider | §9 |
| WA public records compliance | LTI Rider | §10 |
| Defense in depth architecture | IT Security Terms | §III.6.b |
| Encryption at rest + in transit | IT Security Terms | §III.6.h |
| Incident response plan | IT Security Terms | §III.5 |
| Personnel vetting | IT Security Terms | §III.6.c |
| SDLC with security | IT Security Terms | §III.6.e |
| Security assessment executive summary | IT Security Terms | §III.6.k |
| UW audit rights | IT Security Terms | §III.6.k.i |
| Transition/data return services | IT Security Terms | §III.10 |
| Data processing purpose limitation | DPA | §4 |
| Sub-processor obligations | DPA | §3.3 |
| Data breach notification | DPA | §7 |
| GDPR compliance | DPA | §6.1.c |
| Cyber liability insurance $2M | IT Security Terms | Cyber Rider §13 |
| UW General T&Cs compliance | RFP | 1.22 / Attachment D |

---

## Appendix B: Company Information (for configuration)

```
Company:         Cyber Safety LLC
Address:         304 Main Ave S, Ste 307, Renton, WA 98057-2758
UEI:             JXB4YLLF3445
CAGE:            9ZEJ7
DUNS:            12-064-5505
EIN:             88-2536564
WDVA Cert:       WDVACYS26
Certifications:  VOSB, SDVOSB, WDVA, MBE (pending)
Contact:         Sandeep Singh
Email:           sandeeps@cybersafetyllc.com
Phone:           206-805-9082
```

---

> **END OF REQUIREMENTS DOCUMENT**
> This document covers every requirement from RFP #1084381, Amendments #1–4,
> Q&A responses, IT Security Terms, DPA, LTI Rider, UW General T&Cs,
> and IT Accessibility Rider. Use this as the single source of truth
> for all CyberAnnotate development.
