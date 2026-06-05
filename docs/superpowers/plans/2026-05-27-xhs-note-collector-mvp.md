# XHS Note Collector MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local MVP for collecting manually selected Xiaohongshu notes into Feishu Bitable from a Chrome Side Panel.

**Architecture:** A Manifest V3 Chrome extension opens as a right-side Side Panel, injects note-level checkboxes into Xiaohongshu pages, and sends only selected notes to a local Python HTTP service. The service normalizes note fields, handles Feishu Bitable API calls, and accepts runtime Feishu configuration from the extension.

**Tech Stack:** Vanilla Chrome Extension MV3, Python standard library HTTP server, pytest for backend unit tests.

---

### Task 1: Backend Core

**Files:**
- Create: `backend/xhs_note_mvp/models.py`
- Create: `backend/xhs_note_mvp/config.py`
- Create: `backend/xhs_note_mvp/normalizer.py`
- Create: `backend/tests/test_normalizer.py`

- [x] Write tests for note ID extraction, field mapping, and duplicate keys.
- [x] Run tests and confirm they fail before implementation.
- [x] Implement minimal model and normalizer code.
- [x] Run tests and confirm they pass.

### Task 2: Feishu Client And Server

**Files:**
- Create: `backend/xhs_note_mvp/feishu.py`
- Create: `backend/xhs_note_mvp/server.py`
- Create: `backend/config.example.json`
- Create: `backend/run_server.py`

- [x] Add tests for request payload mapping without calling the network.
- [x] Implement Feishu client using `urllib.request`.
- [x] Implement `/api/health`, `/api/notes/collect`, and `/api/notes/pending-upload`.
- [x] Verify Python tests pass.

### Task 3: Chrome Extension Side Panel Collection

**Files:**
- Create: `extension/manifest.json`
- Create: `extension/sidepanel.html`
- Create: `extension/sidepanel.css`
- Create: `extension/sidepanel.js`
- Create: `extension/content.js`
- Create: `extension/background.js`

- [x] Add MV3 manifest permissions for active tab, scripting, storage, sidePanel, Xiaohongshu, and local backend.
- [x] Implement right-side navigation tabs for collection and future upload.
- [x] Implement collapsed Feishu config fields on the collection page.
- [x] Implement page-level note checkboxes and selected-note collection.
- [x] Verify JavaScript syntax with Node.

### Task 4: Documentation

**Files:**
- Create: `README.md`

- [x] Document Feishu app setup.
- [x] Document loading unpacked Chrome extension.
- [x] Document running local backend.
- [x] Document MVP limitations.
