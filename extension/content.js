(() => {
  if (window.__xhsNoteMvpLoadedV5) {
    window.__xhsNoteMvpRefresh?.();
    return;
  }
  document.querySelectorAll(".xhs-note-mvp-select-box").forEach((node) => node.remove());
  document.getElementById("xhs-note-mvp-style")?.remove();
  window.__xhsNoteMvpLoadedV5 = true;

  const BOX_CLASS = "xhs-note-mvp-select-box";
  const MARK_ATTR = "data-xhs-note-mvp-key";
  const NOTE_KEY_ATTR = "data-note-key";
  const boxByKey = new Map();

  function textOf(root, selectors) {
    for (const selector of selectors) {
      const node = root.querySelector(selector);
      const text = node?.innerText?.trim() || node?.textContent?.trim();
      if (text) return text;
    }
    return "";
  }

  function attrOf(root, selectors, attr) {
    for (const selector of selectors) {
      const node = root.querySelector(selector);
      const value = node?.getAttribute(attr);
      if (value) return value;
    }
    return "";
  }

  function absoluteUrl(url) {
    if (!url) return "";
    try {
      return new URL(url, location.href).toString();
    } catch {
      return "";
    }
  }

  function extractNoteId(noteUrl) {
    const match = noteUrl.match(/\/(?:explore|discovery\/item)\/([^/?#]+)/);
    return match ? match[1] : "";
  }

  function cleanNoteUrl(url) {
    const absolute = absoluteUrl(url);
    if (!absolute) return "";
    try {
      const parsed = new URL(absolute);
      parsed.hash = "";
      return parsed.toString();
    } catch {
      return absolute;
    }
  }

  function findBestNoteLink(root) {
    const links = Array.from(root.querySelectorAll?.('a[href*="/explore/"], a[href*="/discovery/item/"]') || []);
    if (root.matches?.('a[href*="/explore/"], a[href*="/discovery/item/"]')) {
      links.unshift(root);
    }
    const urls = links.map((link) => cleanNoteUrl(link.getAttribute("href"))).filter(Boolean);
    return (
      urls.find((url) => /[?&]xsec_token=/.test(url)) ||
      urls.find((url) => /[?&](xsec_source|source)=/.test(url)) ||
      urls[0] ||
      ""
    );
  }

  function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function extractDateLike(text) {
    const value = cleanText(text);
    return (value.match(/(?:\d{4}-)?\d{1,2}-\d{1,2}|(?:\d+\s*)?(?:分钟前|小时前|天前|周前|月前)|昨天|今天/) || [])[0] || "";
  }

  function cleanAuthor(value) {
    let text = cleanText(value);
    text = text.replace(/(?:\d{4}-)?\d{1,2}-\d{1,2}.*/, "");
    text = text.replace(/(?:\d+\s*)?(?:分钟前|小时前|天前|周前|月前).*/, "");
    text = text.replace(/\s*(点赞|收藏|评论)\s*[:：]?\s*[\d.万wWkK]+.*/, "");
    return cleanText(text);
  }

  function extractTopics(root) {
    const topics = new Set();
    Array.from(root.querySelectorAll("a, span, div")).forEach((node) => {
      const text = cleanText(node.innerText || node.textContent || "");
      const href = node.getAttribute?.("href") || "";
      if (href.includes("search_result") || href.includes("hashtag")) {
        text.split(/\s+/).forEach((part) => {
          if (part.startsWith("#") && part.length > 1) topics.add(part);
        });
      }
      for (const match of text.matchAll(/#[^\s#，,。；;！!？?]+/g)) {
        topics.add(match[0]);
      }
    });
    return Array.from(topics);
  }

  function stripTopics(text) {
    return cleanText(String(text || "").replace(/#[^\s#，,。；;！!？?]+/g, ""));
  }

  function extractBodyText(root) {
    const selectors = [
      "#detail-desc",
      "#detail-desc .note-text",
      "#detail-desc span",
      "#detail-desc div",
      ".note-content",
      ".desc"
    ];
    for (const selector of selectors) {
      const node = root.querySelector(selector);
      const text = cleanText(node?.innerText || node?.textContent || "");
      if (text && text.length > 8 && !/首页|直播|发布|消息|当前笔记暂时无法浏览|请打开小红书App扫码查看/.test(text)) {
        return stripTopics(text);
      }
    }
    return "";
  }

  function compactMetric(text) {
    return (text || "").replace(/\s+/g, "").replace(/[赞藏评论]/g, "");
  }

  function metricFromText(text, label) {
    const match = text.match(new RegExp(`${label}\\s*[:：]?\\s*([\\d.万wWkK]+)`));
    return compactMetric(match?.[1] || "");
  }

  function visibleTextWithAttrs(root) {
    return Array.from(root.querySelectorAll("span, div, button, a"))
      .flatMap((node) => [
        node.innerText || node.textContent || "",
        node.getAttribute("aria-label") || "",
        node.getAttribute("title") || ""
      ])
      .map(cleanText)
      .filter(Boolean)
      .join(" ");
  }

  function metricByClass(root, keywords) {
    for (const keyword of keywords) {
      const node = root.querySelector(`[class*="${keyword}"], [aria-label*="${keyword}"], [title*="${keyword}"]`);
      const text = visibleTextWithAttrs(node || root);
      const labeled = metricFromText(text, keyword);
      if (labeled) return labeled;
      const number = (text.match(/[\d.]+[万wWkK]?/) || [])[0] || "";
      if (number) return compactMetric(number);
    }
    return "";
  }

  function fallbackLikedCount(card) {
    const candidates = Array.from(card.querySelectorAll("span, div"))
      .map((node) => cleanText(node.innerText || node.textContent || ""))
      .filter((text) => /^[\d.]+[万wWkK]?$/.test(text));
    return candidates.at(-1) || "";
  }

  function noteFromCard(card) {
    const noteUrl = findBestNoteLink(card) || cleanNoteUrl(location.href);
    const img = card.querySelector("img");
    const title = cleanText(textOf(card, [".title", ".note-title", "[class*='title']", "a[href*='/explore/'], a[href*='/discovery/item/']"]));
    const rawAuthor = textOf(card, [
      ".author .name",
      ".user .name",
      "[class*='author'] [class*='name']",
      "[class*='user'] [class*='name']",
      ".author",
      "[class*='author']"
    ]);
    const metrics = visibleTextWithAttrs(card);

    return {
      noteUrl,
      linkHasToken: /[?&]xsec_token=/.test(noteUrl),
      noteId: extractNoteId(noteUrl),
      title,
      author: cleanAuthor(rawAuthor),
      body: extractBodyText(card),
      coverUrl: absoluteUrl(img?.currentSrc || img?.src || ""),
      topics: extractTopics(card),
      publishTime: extractDateLike(textOf(card, ["time", "[class*='time']", "[class*='date']", ".author", "[class*='author']"])),
      likedCount: metricFromText(metrics, "点赞") || metricByClass(card, ["like", "点赞"]) || fallbackLikedCount(card),
      collectedCount: metricFromText(metrics, "收藏") || metricByClass(card, ["collect", "收藏"]),
      commentCount: metricFromText(metrics, "评论") || metricByClass(card, ["comment", "评论"])
    };
  }

  function detailLooksUnavailable(note) {
    return /\/404\b/.test(note.noteUrl || "") || /无法浏览|404|扫码查看/.test(`${note.title || ""} ${note.body || ""}`);
  }

  function detailNote() {
    const root = document.body;
    const rawAuthor = textOf(root, [".author", ".username", ".name", "[class*='author']", "[class*='user']"]);
    return {
      noteUrl: cleanNoteUrl(location.href),
      linkHasToken: /[?&]xsec_token=/.test(location.href),
      noteId: extractNoteId(location.href),
      title: cleanText(textOf(root, ["#detail-title", ".title", "[class*='title']", "h1"])),
      author: cleanAuthor(rawAuthor),
      body: extractBodyText(root),
      coverUrl: absoluteUrl(attrOf(root, ["img"], "src")),
      topics: extractTopics(root),
      publishTime: extractDateLike(textOf(root, ["time", "[class*='time']", "[class*='date']", ".author", "[class*='author']"])),
      likedCount: metricByClass(root, ["like", "点赞"]) || metricFromText(visibleTextWithAttrs(root), "点赞"),
      collectedCount: metricByClass(root, ["collect", "收藏"]) || metricFromText(visibleTextWithAttrs(root), "收藏"),
      commentCount: metricByClass(root, ["comment", "评论"]) || metricFromText(visibleTextWithAttrs(root), "评论")
    };
  }

  function candidateCards() {
    const detailUrl = location.href.includes("/explore/") || location.href.includes("/discovery/item/");
    if (detailUrl) return [document.body];

    const links = Array.from(document.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/item/"]'));
    const seen = new Set();
    const cards = [];
    for (const link of links) {
      const noteUrl = cleanNoteUrl(link.getAttribute("href"));
      const noteId = extractNoteId(noteUrl);
      const key = noteId || noteUrl;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      cards.push(link.closest('section, article, div[class*="note"], div[class*="card"]') || link);
    }
    return cards;
  }

  function noteKeyFor(card, index) {
    if (card === document.body) return `detail:${location.href}`;
    const note = noteFromCard(card);
    return note.noteId || note.noteUrl || `card:${index}`;
  }

  function injectStyles() {
    if (document.getElementById("xhs-note-mvp-style")) return;
    const style = document.createElement("style");
    style.id = "xhs-note-mvp-style";
    style.textContent = `
      .${BOX_CLASS} {
        position: fixed;
        display: grid;
        align-items: center;
        justify-content: center;
        width: 22px !important;
        height: 22px !important;
        min-width: 22px !important;
        min-height: 22px !important;
        max-width: 22px !important;
        max-height: 22px !important;
        padding: 0;
        border: 2px solid #ffffff !important;
        border-radius: 999px;
        color: #ffffff !important;
        background: rgba(211, 58, 49, 0.92) !important;
        font: 700 14px/1 Arial, sans-serif !important;
        box-shadow: 0 3px 12px rgba(0, 0, 0, 0.28);
        cursor: pointer;
        z-index: 2147483647 !important;
        pointer-events: auto !important;
        user-select: none;
        overflow: hidden;
        opacity: 0.9;
      }
      .${BOX_CLASS}[data-selected="1"] {
        background: #16a34a !important;
      }
      .${BOX_CLASS}[data-selected="1"]::before {
        content: "✓";
      }
      .${BOX_CLASS}:not([data-selected="1"])::before {
        content: "+";
      }
    `;
    document.documentElement.appendChild(style);
  }

  function createBox(noteKey) {
    const box = document.createElement("button");
    box.type = "button";
    box.className = BOX_CLASS;
    box.dataset.noteKey = noteKey;
    box.dataset.selected = "0";
    box.title = "采集此笔记";
    box.setAttribute("role", "checkbox");
    box.setAttribute("aria-label", "采集此笔记");
    box.setAttribute("aria-checked", "false");
    box.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const selected = box.dataset.selected !== "1";
      box.dataset.selected = selected ? "1" : "0";
      box.setAttribute("aria-checked", selected ? "true" : "false");
      notifySelectionChanged();
    });
    document.body.appendChild(box);
    boxByKey.set(noteKey, box);
    return box;
  }

  function positionBox(card, box) {
    if (card === document.body) {
      box.style.left = "";
      box.style.top = "";
      box.style.right = "18px";
      box.style.bottom = "86px";
      box.style.display = "grid";
      return;
    }

    const rect = card.getBoundingClientRect();
    const visible = rect.width > 60 && rect.height > 60 && rect.bottom > 0 && rect.top < window.innerHeight;
    if (!visible) {
      box.style.display = "none";
      return;
    }
    box.style.display = "grid";
    box.style.left = `${Math.max(8, rect.left + 6)}px`;
    box.style.top = `${Math.max(8, rect.top + 6)}px`;
    box.style.right = "";
    box.style.bottom = "";
  }

  function ensureNoteCheckboxes() {
    injectStyles();
    const cards = candidateCards();
    const activeKeys = new Set();

    cards.forEach((card, index) => {
      const noteKey = noteKeyFor(card, index);
      activeKeys.add(noteKey);
      card.setAttribute(MARK_ATTR, noteKey);
      const box = boxByKey.get(noteKey) || createBox(noteKey);
      positionBox(card, box);
    });

    for (const [noteKey, box] of boxByKey.entries()) {
      if (!activeKeys.has(noteKey)) {
        box.remove();
        boxByKey.delete(noteKey);
      }
    }

    return selectedCount();
  }

  function selectedCount() {
    return document.querySelectorAll(`.${BOX_CLASS}[data-selected="1"]`).length;
  }

  function selectedNotes() {
    ensureNoteCheckboxes();
    const selected = Array.from(document.querySelectorAll(`.${BOX_CLASS}[data-selected="1"]`));
    const notes = selected.map((box) => {
      const noteKey = box.dataset.noteKey;
      const card = noteKey?.startsWith("detail:")
        ? document.body
        : document.querySelector(`[${MARK_ATTR}="${CSS.escape(noteKey || "")}"]`);
      if (!card) return null;
      const note = card === document.body ? detailNote() : noteFromCard(card);
      return { ...note, noteKey };
    }).filter((note) => note?.noteUrl);

    const unique = new Map();
    for (const note of notes) unique.set(note.noteId || note.noteUrl, note);
    return Array.from(unique.values());
  }

  function selectedCards() {
    ensureNoteCheckboxes();
    return Array.from(document.querySelectorAll(`.${BOX_CLASS}[data-selected="1"]`)).map((box) => {
      const noteKey = box.dataset.noteKey;
      const card = noteKey?.startsWith("detail:")
        ? document.body
        : document.querySelector(`[${MARK_ATTR}="${CSS.escape(noteKey || "")}"]`);
      if (!card) return null;
      const note = card === document.body ? detailNote() : noteFromCard(card);
      return { box, card, note: { ...note, noteKey } };
    }).filter(Boolean);
  }

  function findSelectedCard(noteKey) {
    if (noteKey?.startsWith("detail:")) return document.body;
    return document.querySelector(`[${MARK_ATTR}="${CSS.escape(noteKey || "")}"]`);
  }

  function openSelectedDetail(noteKey) {
    const card = findSelectedCard(noteKey);
    if (!card) return false;
    window.setTimeout(() => {
      const target = card.querySelector("img") || card.querySelector("[class*='cover']") || card;
      const rect = target.getBoundingClientRect();
      const x = Math.max(1, rect.left + Math.min(rect.width / 2, 80));
      const y = Math.max(1, rect.top + Math.min(rect.height / 2, 80));
      const common = {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: x,
        clientY: y,
        screenX: window.screenX + x,
        screenY: window.screenY + y
      };
      target.dispatchEvent(new PointerEvent("pointerdown", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
      target.dispatchEvent(new MouseEvent("mousedown", common));
      target.dispatchEvent(new PointerEvent("pointerup", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
      target.dispatchEvent(new MouseEvent("mouseup", common));
      target.dispatchEvent(new MouseEvent("click", common));
    }, 0);
    return true;
  }

  function returnToListPage() {
    window.setTimeout(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      if (location.href.includes("/explore/") || location.href.includes("/discovery/item/") || location.href.includes("/404")) {
        history.back();
      }
    }, 0);
    return true;
  }

  function mergeNote(original, detail) {
    if (!detail || detailLooksUnavailable(detail)) {
      return { ...original, detailFailed: true };
    }
    const entries = Object.entries(detail).filter(([, value]) => {
      if (Array.isArray(value)) return value.length > 0;
      return value !== undefined && value !== null && value !== "";
    });
    return { ...original, ...Object.fromEntries(entries), detailFailed: false };
  }

  function sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  async function waitForDetail(noteId, startUrl) {
    for (let i = 0; i < 40; i += 1) {
      await sleep(250);
      const current = detailNote();
      const urlChanged = location.href !== startUrl;
      const idMatched = noteId && current.noteId === noteId;
      const hasDetailText = Boolean(current.body || current.topics?.length || current.title);
      if ((urlChanged || idMatched) && hasDetailText) return current;
    }
    return detailNote();
  }

  async function returnToList(startUrl) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    await sleep(300);
    if (location.href !== startUrl) {
      history.back();
      for (let i = 0; i < 20; i += 1) {
        await sleep(150);
        if (location.href === startUrl) break;
      }
    }
    await sleep(300);
    ensureNoteCheckboxes();
  }

  async function collectSelectedFromForegroundDetails() {
    const items = selectedCards();
    const startUrl = location.href;
    const results = [];

    for (const [index, item] of items.entries()) {
      chrome.runtime.sendMessage({
        type: "XHS_DETAIL_PROGRESS",
        current: index,
        total: items.length,
        title: item.note.title || item.note.noteId || "打开详情"
      }).catch(() => {});

      if (item.card === document.body) {
        results.push(item.note);
        continue;
      }

      const link = item.card.matches?.('a[href*="/explore/"], a[href*="/discovery/item/"]')
        ? item.card
        : item.card.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"]');

      try {
        if (link) {
          link.removeAttribute("target");
          link.click();
        } else {
          item.card.click();
        }
        const detail = await waitForDetail(item.note.noteId, startUrl);
        results.push(mergeNote(item.note, detail));
      } catch {
        results.push({ ...item.note, detailFailed: true });
      } finally {
        await returnToList(startUrl);
      }
    }

    chrome.runtime.sendMessage({
      type: "XHS_DETAIL_PROGRESS",
      current: items.length,
      total: items.length,
      title: "详情采集完成"
    }).catch(() => {});

    const unique = new Map();
    for (const note of results) unique.set(note.noteId || note.noteUrl, note);
    return Array.from(unique.values());
  }

  function notifySelectionChanged() {
    chrome.runtime.sendMessage({
      type: "XHS_SELECTION_CHANGED",
      notes: selectedNotes()
    }).catch(() => {});
  }

  function unselectNote(noteKey) {
    const box = boxByKey.get(noteKey) || document.querySelector(`.${BOX_CLASS}[${NOTE_KEY_ATTR}="${CSS.escape(noteKey || "")}"]`);
    if (!box) return false;
    box.dataset.selected = "0";
    box.setAttribute("aria-checked", "false");
    notifySelectionChanged();
    return true;
  }

  function clearSelectedNotes() {
    document.querySelectorAll(`.${BOX_CLASS}[data-selected="1"]`).forEach((box) => {
      box.dataset.selected = "0";
      box.setAttribute("aria-checked", "false");
    });
    notifySelectionChanged();
    return true;
  }

  function scheduleRefresh() {
    window.clearTimeout(window.__xhsNoteMvpTimer);
    window.__xhsNoteMvpTimer = window.setTimeout(ensureNoteCheckboxes, 250);
  }

  function setNativeValue(element, value) {
    if (!element) return false;
    element.focus();
    if (element.isContentEditable) {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element);
      selection?.removeAllRanges();
      selection?.addRange(range);
      element.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: value }));
      const inserted = document.execCommand?.("insertText", false, value);
      if (!inserted) element.textContent = value;
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    const setter = Object.getOwnPropertyDescriptor(element.__proto__, "value")?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function isEditableNode(node) {
    return Boolean(node?.matches?.("input, textarea, [contenteditable='true'], [contenteditable='plaintext-only']"));
  }

  function deepQuerySelectorAll(selector, root = document) {
    const results = [];
    const visit = (node) => {
      if (!node?.querySelectorAll) return;
      results.push(...node.querySelectorAll(selector));
      node.querySelectorAll("*").forEach((child) => {
        if (child.shadowRoot) visit(child.shadowRoot);
      });
    };
    visit(root);
    return results;
  }

  function isVisibleNode(node, minWidth = 20, minHeight = 10) {
    const rect = node?.getBoundingClientRect?.();
    return Boolean(rect && rect.width >= minWidth && rect.height >= minHeight && rect.bottom > 0 && rect.top < window.innerHeight);
  }

  function elementText(node) {
    return [
      node?.placeholder || "",
      node?.getAttribute?.("aria-label") || "",
      node?.getAttribute?.("aria-placeholder") || "",
      node?.getAttribute?.("data-placeholder") || "",
      node?.innerText || "",
      node?.textContent || ""
    ].join(" ");
  }

  function visibleEditableNodes() {
    return deepQuerySelectorAll("input, textarea, [contenteditable='true'], [contenteditable='plaintext-only']")
      .filter((node) => isVisibleNode(node, 8, 8))
      .filter((node) => !node.disabled && node.getAttribute("aria-disabled") !== "true")
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return ar.top - br.top || ar.left - br.left;
      });
  }

  function visibleCenterClick(node) {
    const rect = node?.getBoundingClientRect?.();
    if (!rect || rect.width < 2 || rect.height < 2) return false;
    const x = rect.left + Math.min(rect.width / 2, 120);
    const y = rect.top + Math.min(rect.height / 2, 24);
    const common = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: window.screenX + x, screenY: window.screenY + y };
    node.dispatchEvent(new PointerEvent("pointerdown", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    node.dispatchEvent(new MouseEvent("mousedown", common));
    node.dispatchEvent(new PointerEvent("pointerup", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    node.dispatchEvent(new MouseEvent("mouseup", common));
    node.dispatchEvent(new MouseEvent("click", common));
    return true;
  }

  function findInputByKeywords(keywords, fallbackSelectors) {
    const exact = deepQuerySelectorAll(fallbackSelectors.join(",")).find((node) => isEditableNode(node));
    if (exact) return exact;
    const nodes = deepQuerySelectorAll("input, textarea, [contenteditable], [data-placeholder], [placeholder]");
    const matched = nodes.find((node) => {
      if (!isVisibleNode(node)) return false;
      const text = elementText(node);
      return keywords.some((keyword) => text.includes(keyword));
    });
    if (matched && isEditableNode(matched)) return matched;
    const nearbyEditable = findNearbyEditable(matched);
    return nearbyEditable || deepQuerySelectorAll(fallbackSelectors.join(",")).find((node) => isEditableNode(node));
  }

  function findVisibleTextNode(keywords) {
    const nodes = deepQuerySelectorAll("input, textarea, [contenteditable], [data-placeholder], [placeholder], div, span, p")
      .filter((node) => isVisibleNode(node))
      .filter((node) => {
        const text = elementText(node);
      return keywords.some((keyword) => text.includes(keyword));
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return (ar.width * ar.height) - (br.width * br.height);
      });
    return nodes[0] || null;
  }

  function findNearbyEditable(node) {
    if (!node) return null;
    if (isEditableNode(node) && isVisibleNode(node)) return node;
    let current = node;
    for (let i = 0; current && i < 6; i += 1) {
      const editable = Array.from(current.querySelectorAll?.("input, textarea, [contenteditable='true'], [contenteditable='plaintext-only']") || [])
        .find((candidate) => isVisibleNode(candidate, 60, 14));
      if (editable) return editable;
      current = current.parentElement;
    }
    return null;
  }

  function editableFromPointNear(node) {
    const rect = node?.getBoundingClientRect?.();
    if (!rect) return null;
    const points = [
      [rect.left + 12, rect.top + rect.height / 2],
      [rect.left + rect.width / 2, rect.top + rect.height / 2],
      [rect.left + 12, rect.top + Math.min(rect.height - 4, 24)]
    ];
    for (const [x, y] of points) {
      const hit = document.elementFromPoint(x, y);
      const editable = findNearbyEditable(hit);
      if (editable) return editable;
    }
    return null;
  }

  async function focusEditorByPlaceholder(keywords) {
    const node = findVisibleTextNode(keywords);
    if (!node) return null;
    const editable = findNearbyEditable(node) || editableFromPointNear(node);
    if (editable) {
      editable.focus();
      return editable;
    }
    visibleCenterClick(node);
    await sleep(200);
    if (isEditableNode(document.activeElement)) return document.activeElement;
    const afterClick = findNearbyEditable(node) || editableFromPointNear(node);
    return afterClick || null;
  }

  function insertIntoFocusedEditor(value) {
    const target = document.activeElement;
    if (!isEditableNode(target)) return false;
    if (target.matches("input, textarea")) {
      return setNativeValue(target, value);
    }
    target.focus();
    const selection = window.getSelection();
    if (selection) {
      selection.selectAllChildren(target);
      selection.collapseToEnd();
    }
    target.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: value }));
    const inserted = document.execCommand?.("insertText", false, value);
    if (!inserted) target.textContent = value;
    target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function splitTopicTokens(value) {
    const compact = String(value || "").replace(/\s+/g, "");
    return compact.split("#").map((part) => part.trim()).filter(Boolean).map((part) => `#${part}`);
  }

  function stripTopicTokens(value) {
    return cleanText(String(value || "").replace(/#[^\s#，,。；;！!？?]+/g, ""));
  }

  async function fillEditorValue(value, directKeywords, placeholderKeywords, fallbackSelectors, fallbackIndex = 0) {
    if (!value) return { filled: false, reason: "内容为空" };
    const direct = findInputByKeywords(directKeywords, fallbackSelectors);
    if (setNativeValue(direct, value)) return { filled: true, method: "direct" };
    const focused = await focusEditorByPlaceholder(placeholderKeywords);
    if (focused && setNativeValue(focused, value)) return { filled: true, method: "placeholder-direct" };
    if (insertIntoFocusedEditor(value)) return { filled: true, method: "focused-insert" };
    const ordered = visibleEditableNodes();
    const fallback = ordered[fallbackIndex];
    if (setNativeValue(fallback, value)) return { filled: true, method: `visible-editor-${fallbackIndex + 1}` };
    return { filled: false, reason: `未找到可写入编辑器，可见编辑器 ${ordered.length} 个` };
  }

  function firstTopicSuggestion(topic) {
    const plain = topic.replace(/^#/, "").toLowerCase();
    const nodes = Array.from(document.querySelectorAll("button, div, span, li"))
      .filter((item) => isVisibleNode(item, 16, 10))
      .filter((item) => !item.closest("[contenteditable='true'], [contenteditable='plaintext-only']"))
      .map((item) => {
        const rect = item.getBoundingClientRect();
        const text = cleanText(item.innerText || item.textContent || "");
        return { item, rect, text };
      })
      .filter(({ text }) => {
        const normalized = text.replace(/^#/, "").toLowerCase();
        return normalized === plain || normalized.startsWith(plain) || text.toLowerCase().includes(topic.toLowerCase());
      })
      .filter(({ text }) => text.length <= topic.length + 20)
      .sort((a, b) => (a.rect.width * a.rect.height) - (b.rect.width * b.rect.height));
    return nodes[0]?.item || null;
  }

  async function waitForTopicSuggestion(topic, timeoutMs = 3500) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const suggestion = firstTopicSuggestion(topic);
      if (suggestion) return suggestion;
      await sleep(250);
    }
    return null;
  }

  function pressEditorKey(editor, key) {
    const code = key === "Enter" ? "Enter" : key === "Escape" ? "Escape" : key;
    editor.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true, cancelable: true }));
    editor.dispatchEvent(new KeyboardEvent("keyup", { key, code, bubbles: true, cancelable: true }));
  }

  async function inputTopicsFromFeishu(editor, topics) {
    const topicTokens = splitTopicTokens(topics);
    if (!editor || !topicTokens.length) return { inserted: 0, reason: "没有话题" };
    let inserted = 0;
    let selected = 0;
    editor.focus();
    for (const topic of topicTokens) {
      editor.focus();
      const text = topic;
      document.execCommand?.("insertText", false, text);
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      inserted += 1;
      await sleep(1200);
      const suggestion = await waitForTopicSuggestion(topic, 4000);
      if (suggestion) {
        visibleCenterClick(suggestion);
        selected += 1;
        await sleep(300);
      } else {
        pressEditorKey(editor, "Enter");
        await sleep(800);
        pressEditorKey(editor, "Escape");
      }
      await sleep(300);
    }
    pressEditorKey(editor, "Escape");
    await sleep(500);
    return { inserted, selected, method: "feishu-topic-picker" };
  }

  async function waitForUploadEditors() {
    const selectors = [
      "input.d-text[placeholder*='标题']",
      "input[placeholder*='标题']",
      ".tiptap.ProseMirror[contenteditable='true']",
      "[role='textbox'].ProseMirror",
      "[contenteditable='true']"
    ];
    for (let i = 0; i < 40; i += 1) {
      const found = selectors.some((selector) => deepQuerySelectorAll(selector).some((node) => isEditableNode(node)));
      if (found) return true;
      await sleep(500);
    }
    return false;
  }

  function bytesToFile(filePayload, index) {
    const bytes = new Uint8Array(filePayload.buffer || []);
    const type = filePayload.type || "image/jpeg";
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    return new File([bytes], `xhs-upload-${index + 1}.${ext}`, { type });
  }

  function clickButtonByText(texts) {
    const node = findButtonByText(texts);
    if (!node) return false;
    visibleCenterClick(node) || node.click();
    return true;
  }

  function findButtonByText(texts) {
    const nodes = deepQuerySelectorAll("button, [role='button'], a, span, div");
    const candidates = nodes.map((item) => {
      const target = item.closest?.("button, [role='button'], a") || item;
      const rect = target.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return null;
      const text = cleanText(item.innerText || item.textContent || "");
      const matchedText = texts.find((targetText) => text === targetText || text.includes(targetText));
      if (!matchedText) return null;
      const exact = text === matchedText;
      const targetText = cleanText(target.innerText || target.textContent || "");
      const targetExact = targetText === matchedText;
      const tagRank = target.matches("button") ? 0 : target.getAttribute("role") === "button" ? 1 : target.matches("a") ? 2 : 9;
      return { target, exact: exact || targetExact, tagRank, area: rect.width * rect.height };
    }).filter(Boolean);
    candidates.sort((a, b) => Number(b.exact) - Number(a.exact) || a.tagRank - b.tagRank || a.area - b.area);
    return candidates[0]?.target || null;
  }

  async function waitForText(texts, timeoutMs = 6000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const node = findButtonByText(texts);
      if (node) return node;
      await sleep(250);
    }
    return null;
  }

  async function addProduct(productId) {
    const id = cleanText(productId);
    if (!id) return { ok: false, reason: "没有商品ID" };
    pressEditorKey(document.body, "Escape");
    document.activeElement?.blur?.();
    await sleep(300);
    await scrollToPageBottom();
    const addButton = await scrollToVisibleButton(["添加商品"], 8);
    if (!addButton) return { ok: false, reason: "未滚动找到添加商品按钮" };
    addButton.scrollIntoView?.({ block: "center", inline: "center", behavior: "instant" });
    await sleep(300);
    visibleCenterClick(addButton) || addButton.click();
    await sleep(700);
    if (!findProductSearchInputOnce()) {
      addButton.click();
      await sleep(700);
    }

    const searchInput = await waitForProductSearchInput();
    if (!searchInput) return { ok: false, reason: "未找到商品搜索框" };
    setNativeValue(searchInput, id);
    await sleep(1800);

    const modal = currentProductModal();
    const selected = await selectFirstProductCheckbox(modal);
    await sleep(500);
    const saveButton = findProductSaveButton(modal);
    if (!saveButton) return { ok: false, reason: "未找到商品保存按钮" };
    visibleCenterClick(saveButton) || saveButton.click();
    const closed = await waitForProductModalClosed(1800);
    if (!closed) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape", bubbles: true }));
      await sleep(500);
    }
    return { ok: true, selected };
  }

  function isAiContentDeclarationSelected() {
    const declarationWrappers = deepQuerySelectorAll("[class*='declaration-wrapper'], [lass*='declaration-wrapper']")
      .filter((node) => isVisibleNode(node, 120, 32));
    const selectedInWrapper = declarationWrappers.some((wrapper) => {
      const selected = wrapper.querySelector(".d-select-description, [class*='select-description']");
      const selectedText = cleanText(selected?.innerText || selected?.textContent || "");
      return selectedText === "笔记含AI合成内容";
    });
    if (selectedInWrapper) return true;
    return deepQuerySelectorAll(".d-select-description, [class*='select-description']")
      .filter((node) => isVisibleNode(node, 40, 16))
      .some((node) => cleanText(node.innerText || node.textContent || "") === "笔记含AI合成内容");
  }

  function findAiContentDeclarationOption() {
    const textNodes = deepQuerySelectorAll("div, span, li, [role='option']")
      .filter((node) => isVisibleNode(node, 40, 16))
      .filter((node) => !node.closest?.("[class*='declaration-wrapper'], [lass*='declaration-wrapper']"))
      .map((node) => {
        const text = cleanText(node.innerText || node.textContent || "");
        const rect = node.getBoundingClientRect();
        const clickable = node.closest?.("[role='option'], li, [class*='select-option'], [class*='d-select-option'], [class*='select-item'], [class*='dropdown-item'], [class*='popup-item']") || node;
        return { node, clickable, text, area: rect.width * rect.height };
      })
      .filter(({ text }) => text === "笔记含AI合成内容")
      .sort((a, b) => a.area - b.area);
    return textNodes[0] || null;
  }

  function findAiDeclarationSelectTrigger() {
    const declarationWrapper = deepQuerySelectorAll("[class*='declaration-wrapper'], [lass*='declaration-wrapper']")
      .find(Boolean);
    if (declarationWrapper) return declarationWrapper;

    const placeholders = deepQuerySelectorAll(".d-select-placeholder, [class*='select-placeholder'], div, span")
      .filter((node) => cleanText(node.innerText || node.textContent || "") === "添加内容类型声明");
    for (const placeholder of placeholders) {
      const trigger = placeholder.closest?.(".d-select, .d-select-wrapper, [class*='d-select'], [class*='select-wrapper'], [class*='declaration-wrapper'], [lass*='declaration-wrapper']");
      if (trigger) return trigger;
    }
    return null;
  }

  async function scrollToAiDeclarationTrigger() {
    let trigger = findAiDeclarationSelectTrigger();
    if (trigger) {
      trigger.scrollIntoView?.({ block: "center", inline: "center", behavior: "instant" });
      await sleep(250);
      if (isVisibleNode(trigger, 80, 24)) return trigger;
    }
    for (let i = 0; i < 8; i += 1) {
      scrollEverywhere(520);
      await sleep(220);
      trigger = findAiDeclarationSelectTrigger();
      if (trigger) {
        trigger.scrollIntoView?.({ block: "center", inline: "center", behavior: "instant" });
        await sleep(250);
        if (isVisibleNode(trigger, 80, 24)) return trigger;
      }
    }
    return null;
  }

  async function openAiDeclarationSelect(trigger) {
    const rect = trigger?.getBoundingClientRect?.();
    if (!rect) return false;
    trigger.scrollIntoView?.({ block: "center", inline: "center", behavior: "instant" });
    await sleep(120);
    const candidates = [
      trigger,
      trigger.querySelector?.(".d-select-main, [class*='select-main']"),
      trigger.querySelector?.(".d-select-suffix, [class*='select-suffix']"),
      trigger.querySelector?.(".d-select-placeholder, [class*='select-placeholder']"),
      trigger.querySelector?.(".d-select, [class*='d-select']")
    ].filter(Boolean);
    for (const node of candidates) {
      const nodeRect = node.getBoundingClientRect?.();
      if (!nodeRect || nodeRect.width < 20 || nodeRect.height < 10) continue;
      const points = [
        { x: nodeRect.left + nodeRect.width - 18, y: nodeRect.top + nodeRect.height / 2 },
        { x: nodeRect.left + Math.min(nodeRect.width / 2, 150), y: nodeRect.top + nodeRect.height / 2 }
      ];
      for (const point of points) {
        const hit = document.elementFromPoint(point.x, point.y) || node;
        if (!trigger.contains(hit) && !node.contains(hit)) continue;
        for (const target of Array.from(new Set([hit, node, trigger])).filter(Boolean)) {
          target.focus?.();
          dispatchClickAt(target, point.x, point.y);
          target.click?.();
        }
        try {
          await trustedMouseClick(point);
        } catch (_error) {
          // Fall back to DOM events when debugger click is unavailable.
        }
        await sleep(300);
        if (findAiContentDeclarationOption()) return true;
      }
    }
    return Boolean(findAiContentDeclarationOption());
  }

  async function clickAiContentDeclarationOption(option) {
    const textNode = option?.node || option;
    const row = option?.clickable || textNode;
    const textRect = textNode?.getBoundingClientRect?.();
    const rowRect = row?.getBoundingClientRect?.();
    if (!textRect || !rowRect) return false;
    const point = {
      x: textRect.left + Math.min(textRect.width / 2, 90),
      y: textRect.top + textRect.height / 2
    };
    const hit = document.elementFromPoint(point.x, point.y) || textNode;
    const hitOption = hit.closest?.("[role='option'], li, [class*='select-option'], [class*='d-select-option'], [class*='select-item'], [class*='dropdown-item'], [class*='popup-item']");
    if (!(row.contains?.(hit) || textNode.contains?.(hit) || hitOption === row)) return false;
    row.focus?.();
    dispatchClickAt(row, point.x, point.y);
    dispatchClickAt(hit, point.x, point.y);
    row.click?.();
    hit.click?.();
    textNode.click?.();
    try {
      await trustedMouseClick(point);
    } catch (_error) {
      // The guarded DOM click above is the fallback.
    }
    await sleep(900);
    return isAiContentDeclarationSelected();
  }

  async function selectAiContentDeclaration(enabled) {
    if (!enabled) return { ok: false, reason: "未开启AI内容生成" };
    pressEditorKey(document.body, "Escape");
    document.activeElement?.blur?.();
    await sleep(250);
    if (isAiContentDeclarationSelected()) return { ok: true, already: true };
    const trigger = await scrollToAiDeclarationTrigger();
    if (!trigger) return { ok: false, reason: "未找到添加内容类型声明入口" };
    const opened = await openAiDeclarationSelect(trigger);
    let option = null;
    for (let i = 0; i < 16; i += 1) {
      option = findAiContentDeclarationOption();
      if (option) break;
      await sleep(250);
    }
    if (!option) return { ok: false, reason: opened ? "已打开声明下拉但未找到AI选项" : "未打开添加内容类型声明下拉" };
    (option.clickable || option.node)?.scrollIntoView?.({ block: "center", inline: "center", behavior: "instant" });
    await sleep(100);
    const clicked = await clickAiContentDeclarationOption(option);
    await sleep(700);
    if (!isAiContentDeclarationSelected()) pressEditorKey(document.body, "Escape");
    return isAiContentDeclarationSelected()
      ? { ok: true }
      : { ok: false, reason: clicked ? "AI下拉已打开但选项点击未生效，已跳过避免误存草稿" : "未能点击AI选项，已跳过避免误存草稿" };
  }

  async function clickPublish() {
    await waitForProductModalClosed(4000);
    await scrollToPageBottom();
    await sleep(300);
    const beforeUrl = location.href;
    const button = findPublishClickTarget() || await scrollToVisibleButton(["发布"], 8);
    if (!button) return { ok: false, reason: "未找到发布按钮" };
    const disabled = button.disabled || button.getAttribute("aria-disabled") === "true" || button.getAttribute("disabled") !== null;
    if (disabled) return { ok: false, reason: "发布按钮不可点击" };
    button.scrollIntoView?.({ block: "center", inline: "center", behavior: "instant" });
    await sleep(200);
    const directResult = await chrome.runtime.sendMessage({ type: "DEBUGGER_CLICK_PUBLISH" });
    if (directResult?.ok) {
      await sleep(1200);
      const changed = await waitForPublishPageChange(beforeUrl, 5000);
      if (changed) return { ok: true, target: `debugger-dom ${Math.round(directResult.point?.x || 0)},${Math.round(directResult.point?.y || 0)}` };
    }
    const host = button.closest?.("xhs-publish-btn") || button.getRootNode?.()?.host || button;
    const points = publishClickPoints(host || button);
    const attempts = [];
    for (const point of points) {
      const hit = document.elementFromPoint(point.x, point.y);
      attempts.push(`${Math.round(point.x)},${Math.round(point.y)}:${hit?.tagName || "none"}.${hit?.className || ""}`.slice(0, 80));
      await trustedMouseClick(point);
      await sleep(900);
      if (!isStillOnPublishPage(beforeUrl)) break;
    }
    if (isStillOnPublishPage(beforeUrl)) {
      clickFloatingPublish(button);
      await sleep(800);
    }
    const changed = await waitForPublishPageChange(beforeUrl, 5000);
    if (!changed) return { ok: false, reason: `点击发布后页面未变化；尝试坐标 ${attempts.join(" | ")}` };
    return { ok: true, target: button.className || button.tagName || "button" };
  }

  async function trustedMouseClick(point) {
    const result = await chrome.runtime.sendMessage({
      type: "DEBUGGER_MOUSE_CLICK",
      point: {
        x: Math.round(point.x),
        y: Math.round(point.y)
      }
    });
    if (!result?.ok) throw new Error(result?.error || "调试器点击失败");
    return true;
  }

  function clickFloatingPublish(target) {
    const point = publishClickPoint(target);
    const hit = document.elementFromPoint(point.x, point.y) || target;
    const nodes = Array.from(new Set([hit, hit.closest?.("button, [role='button'], xhs-publish-btn"), target]));
    for (const node of nodes.filter(Boolean)) {
      node.focus?.();
      dispatchClickAt(node, point.x, point.y);
      node.click?.();
      node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true, composed: true }));
      node.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", bubbles: true, cancelable: true, composed: true }));
    }
  }

  function publishClickPoint(target) {
    return publishClickPoints(target)[0];
  }

  function publishClickPoints(target) {
    const rect = target.getBoundingClientRect?.();
    if (!rect || rect.width < 2 || rect.height < 2) {
      return [{ x: Math.round(window.innerWidth / 2), y: Math.round(window.innerHeight - 80) }];
    }
    const isHost = target.matches?.("xhs-publish-btn");
    const viewport = visibleViewportBounds();
    const left = clamp(rect.left, viewport.left + 4, viewport.right - 4);
    const right = clamp(rect.right, viewport.left + 4, viewport.right - 4);
    const top = clamp(rect.top, viewport.top + 4, viewport.bottom - 4);
    const bottom = clamp(rect.bottom, viewport.top + 4, viewport.bottom - 4);
    const visibleWidth = Math.max(2, right - left);
    const visibleHeight = Math.max(2, bottom - top);
    if (!isHost) return [{ x: left + visibleWidth / 2, y: top + visibleHeight / 2 }];
    return [0.74, 0.7, 0.66, 0.62, 0.58].map((ratio) => ({
      x: left + visibleWidth * ratio,
      y: top + visibleHeight * 0.5
    }));
  }

  function visibleViewportBounds() {
    const visual = window.visualViewport;
    const width = visual?.width || window.innerWidth;
    const height = visual?.height || window.innerHeight;
    return {
      left: 0,
      top: 0,
      right: Math.max(1, width),
      bottom: Math.max(1, height)
    };
  }

  function clamp(value, min, max) {
    if (max < min) return min;
    return Math.min(max, Math.max(min, value));
  }

  function dispatchClickAt(node, x, y) {
    const common = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: window.screenX + x, screenY: window.screenY + y };
    node.dispatchEvent(new PointerEvent("pointerover", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    node.dispatchEvent(new MouseEvent("mouseover", common));
    node.dispatchEvent(new PointerEvent("pointermove", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    node.dispatchEvent(new MouseEvent("mousemove", common));
    node.dispatchEvent(new PointerEvent("pointerdown", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    node.dispatchEvent(new MouseEvent("mousedown", common));
    node.dispatchEvent(new PointerEvent("pointerup", { ...common, pointerId: 1, pointerType: "mouse", isPrimary: true }));
    node.dispatchEvent(new MouseEvent("mouseup", common));
    node.dispatchEvent(new MouseEvent("click", common));
  }

  function isStillOnPublishPage(beforeUrl) {
    return location.href === beforeUrl && Boolean(findPublishClickTarget() || findButtonByText(["发布"]));
  }

  async function waitForPublishPageChange(beforeUrl, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const publishButton = findPublishClickTarget() || findButtonByText(["发布"]);
      if (location.href !== beforeUrl) return true;
      if (!publishButton) return true;
      const text = cleanText(document.body.innerText || document.body.textContent || "");
      if (/发布成功|审核中|已发布|发布中/.test(text)) return true;
      await sleep(300);
    }
    return false;
  }

  function findPublishButton() {
    const hosts = Array.from(document.querySelectorAll("xhs-publish-btn"));
    for (const host of hosts) {
      const root = host.shadowRoot;
      if (!root) continue;
      const buttons = Array.from(root.querySelectorAll("button, [role='button']"))
        .filter((node) => isVisibleNode(node, 40, 20))
        .filter((node) => {
          const text = cleanText(node.innerText || node.textContent || "");
          return text === "发布" || text.includes("发布");
        });
      const enabled = buttons.find((node) => !node.disabled && node.getAttribute("aria-disabled") !== "true" && node.getAttribute("disabled") === null);
      if (enabled) return enabled;
    }
    return null;
  }

  function findPublishClickTarget() {
    return findPublishButton() || Array.from(document.querySelectorAll("xhs-publish-btn"))
      .filter((host) => isVisibleNode(host, 80, 30))
      .filter((host) => host.getAttribute("submit-disabled") !== "true" && host.getAttribute("is-publish") === "true")
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return br.bottom - ar.bottom;
      })[0] || null;
  }

  function scrollContainers() {
    const nodes = [document.scrollingElement, document.documentElement, document.body]
      .concat(Array.from(document.querySelectorAll("div, main, section")));
    return Array.from(new Set(nodes.filter(Boolean))).filter((node) => {
      if (node === document.scrollingElement || node === document.documentElement || node === document.body) return true;
      return node.scrollHeight > node.clientHeight + 80;
    });
  }

  function scrollEverywhere(deltaY) {
    window.scrollBy({ top: deltaY, behavior: "instant" });
    for (const node of scrollContainers()) {
      node.scrollTop = Math.min(node.scrollHeight, node.scrollTop + deltaY);
      node.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY }));
    }
    document.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY }));
  }

  async function scrollToPageBottom() {
    for (let i = 0; i < 8; i += 1) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      for (const node of scrollContainers()) {
        node.scrollTop = node.scrollHeight;
        node.dispatchEvent(new Event("scroll", { bubbles: true }));
        node.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 1800 }));
      }
      document.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 1800 }));
      await sleep(180);
    }
  }

  async function scrollToVisibleButton(texts, maxSteps = 10) {
    const existing = findButtonByText(texts);
    if (existing) return existing;
    for (let i = 0; i < maxSteps; i += 1) {
      scrollEverywhere(650);
      await sleep(250);
      const button = findButtonByText(texts);
      if (button) return button;
    }
    return null;
  }

  async function waitForProductSearchInput() {
    for (let i = 0; i < 30; i += 1) {
      const input = findProductSearchInputOnce();
      if (input) return input;
      await sleep(250);
    }
    return null;
  }

  function findProductSearchInputOnce() {
    const modal = currentProductModal();
    return Array.from(modal.querySelectorAll("input[placeholder*='搜索商品ID'], input[placeholder*='商品名称']"))
      .find((node) => isVisibleNode(node, 80, 18)) || null;
  }

  function currentProductModal() {
    const saveButton = findButtonByText(["保存"]);
    let node = saveButton;
    for (let i = 0; node && i < 8; i += 1) {
      const text = cleanText(node.innerText || node.textContent || "");
      if (text.includes("选择商品") && text.includes("保存")) return node;
      node = node.parentElement;
    }
    const candidates = Array.from(document.querySelectorAll("div"))
      .filter((item) => isVisibleNode(item, 200, 200))
      .filter((item) => {
        const text = cleanText(item.innerText || item.textContent || "");
        return text.includes("选择商品") && text.includes("保存");
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return (ar.width * ar.height) - (br.width * br.height);
      });
    return candidates[0] || document.body;
  }

  function findProductSaveButton(modal) {
    return Array.from((modal || document).querySelectorAll("button, [role='button']"))
      .filter((node) => isVisibleNode(node, 20, 10))
      .find((node) => cleanText(node.innerText || node.textContent || "") === "保存") || null;
  }

  function isProductModalOpen() {
    const modal = currentProductModal();
    if (modal === document.body) return false;
    const text = cleanText(modal.innerText || modal.textContent || "");
    return isVisibleNode(modal, 200, 200) && text.includes("选择商品");
  }

  async function waitForProductModalClosed(timeoutMs = 1800) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (!isProductModalOpen()) return true;
      await sleep(200);
    }
    return !isProductModalOpen();
  }

  async function selectFirstProductCheckbox(modal) {
    const root = modal || document.body;
    for (let i = 0; i < 10; i += 1) {
      const checkboxTarget = findProductCheckboxTarget(root);
      if (checkboxTarget) {
        visibleCenterClick(checkboxTarget) || checkboxTarget.click?.();
        await sleep(300);
        return true;
      }
      await sleep(200);
    }
    return false;
  }

  function findProductCheckboxTarget(root) {
    const selectors = [
      ".good-card-container .d-checkbox-simulator",
      ".good-card-container .d-checkbox-indicator",
      ".good-card-container .d-checkbox-main",
      "[class*='good-card'] [class*='checkbox-simulator']",
      "[class*='good-card'] [class*='checkbox-indicator']",
      "[class*='good-card'] [class*='checkbox-main']"
    ];
    for (const selector of selectors) {
      const target = Array.from(root.querySelectorAll(selector))
        .find((node) => isVisibleNode(node, 8, 8));
      if (target) return target;
    }
    const checkbox = Array.from(root.querySelectorAll("input[type='checkbox']"))
      .find((node) => !node.disabled);
    return checkbox?.closest(".d-checkbox-main, [class*='checkbox-main'], label") || checkbox || null;
  }

  async function waitForFileInput() {
    for (let i = 0; i < 40; i += 1) {
      const input = document.querySelector('input[type="file"]');
      if (input) return input;
      await sleep(250);
    }
    return null;
  }

  async function fillMedia(files, uploadType) {
    if (!files.length) return { uploaded: 0, reason: uploadType === "video" ? "没有视频" : "没有图片" };
    const clickedTab = uploadType === "video"
      ? clickButtonByText(["上传视频"])
      : clickButtonByText(["上传图文"]);
    await sleep(500);
    const input = await waitForFileInput();
    if (!input) {
      return {
        uploaded: 0,
        reason: `${uploadType === "video" ? "未找到视频上传控件" : "未找到图片上传控件"}，切换入口${clickedTab ? "已点击" : "未找到"}`
      };
    }
    const dataTransfer = new DataTransfer();
    files.forEach((filePayload, index) => dataTransfer.items.add(bytesToFile(filePayload, index)));
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return { uploaded: dataTransfer.files.length };
  }

  async function fillXhsUpload(record, files) {
    const uploadType = record.uploadType || "image";
    clickButtonByText([uploadType === "video" ? "上传视频" : "上传图文"]);
    await sleep(500);
    const title = record.title || "";
    const topics = record.topics || "";
    const cleanBody = stripTopicTokens(record.body || "");
    const body = cleanBody || record.body || "";
    const imageResult = await fillMedia(files, uploadType);
    await waitForUploadEditors();
    const titleResult = await fillEditorValue(
      title,
      ["标题", "填写标题"],
      ["填写标题会有更多赞哦", "填写标题", "标题"],
      ["input.d-text[placeholder*='标题']", "input[placeholder*='标题']", "textarea[placeholder*='标题']", "[data-placeholder*='标题']"],
      0
    );
    const bodyResult = await fillEditorValue(
      body,
      ["正文", "描述", "分享", "输入正文"],
      ["输入正文描述", "输入正文", "正文描述", "真诚有价值的分享"],
      [".tiptap.ProseMirror[contenteditable='true']", "[role='textbox'].ProseMirror", "textarea", "[data-placeholder*='正文']"],
      1
    );
    const bodyEditor = findInputByKeywords(
      ["正文", "描述", "分享", "输入正文"],
      [".tiptap.ProseMirror[contenteditable='true']", "[role='textbox'].ProseMirror", "textarea", "[data-placeholder*='正文']"]
    );
    const topicResult = bodyResult.filled ? await inputTopicsFromFeishu(bodyEditor, topics) : { inserted: 0, reason: "正文未填" };
    const aiContentResult = await selectAiContentDeclaration(record.autoAiContent === true);
    if (record.autoAiContent === true && !aiContentResult.ok) {
      return {
        titleFilled: titleResult.filled,
        bodyFilled: bodyResult.filled,
        titleReason: titleResult.reason || titleResult.method || "",
        bodyReason: bodyResult.reason || bodyResult.method || "",
        topicResult,
        aiContentResult,
        productResult: { ok: false, reason: "AI声明未完成，已停止后续操作" },
        publishResult: { ok: false, reason: "AI声明未完成，已停止发布，避免误存草稿" },
        imageResult
      };
    }
    const shouldAddProduct = record.autoAddProduct !== false && Boolean(record.productUrl);
    if (shouldAddProduct) {
      pressEditorKey(document.body, "Escape");
      document.activeElement?.blur?.();
      await scrollToPageBottom();
    }
    const productResult = shouldAddProduct
      ? await addProduct(record.productUrl)
      : { ok: false, reason: record.productUrl ? "已关闭自动添加商品" : "没有商品ID" };
    await scrollToPageBottom();
    const publishResult = record.autoPublish ? await clickPublish() : { ok: false, reason: "未开启自动发布" };
    return {
      titleFilled: titleResult.filled,
      bodyFilled: bodyResult.filled,
      titleReason: titleResult.reason || titleResult.method || "",
      bodyReason: bodyResult.reason || bodyResult.method || "",
      topicResult,
      aiContentResult,
      productResult,
      publishResult,
      imageResult
    };
  }

  const observer = new MutationObserver(scheduleRefresh);
  window.__xhsNoteMvpRefresh = ensureNoteCheckboxes;
  ensureNoteCheckboxes();
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("scroll", scheduleRefresh, true);
  window.addEventListener("resize", scheduleRefresh);

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === "ENSURE_NOTE_CHECKBOXES") {
      sendResponse({ ok: true, selectedCount: ensureNoteCheckboxes() });
      return true;
    }
    if (message.type === "GET_SELECTED_NOTES") {
      sendResponse({ ok: true, notes: selectedNotes() });
      return true;
    }
    if (message.type === "COLLECT_SELECTED_DETAILS") {
      collectSelectedFromForegroundDetails()
        .then((notes) => sendResponse({ ok: true, notes }))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }
    if (message.type === "OPEN_NOTE_DETAIL") {
      sendResponse({ ok: openSelectedDetail(message.noteKey || "") });
      return true;
    }
    if (message.type === "EXTRACT_DETAIL_NOTE") {
      sendResponse({ ok: true, note: detailNote() });
      return true;
    }
    if (message.type === "RETURN_TO_LIST") {
      sendResponse({ ok: returnToListPage() });
      return true;
    }
    if (message.type === "UNSELECT_NOTE") {
      sendResponse({ ok: true, removed: unselectNote(message.noteKey || "") });
      return true;
    }
    if (message.type === "CLEAR_SELECTED_NOTES") {
      sendResponse({ ok: true, cleared: clearSelectedNotes() });
      return true;
    }
    if (message.type === "FILL_XHS_UPLOAD") {
      fillXhsUpload(message.record || {}, message.files || [])
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }
    return false;
  });
})();
