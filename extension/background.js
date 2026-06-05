const FEISHU_API = "https://open.feishu.cn/open-apis";

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    feishuBaseUrl: "https://my.feishu.cn/base/EQWWbPpGBaPEdXsUreKcWbH7nVg?table=tblTPtfTPH2fDaBo&view=vewOO7Jtjm"
  });

  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

chrome.action.onClicked.addListener(async (tab) => {
  if (chrome.sidePanel?.open && tab.windowId) {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  }
});

function parseFeishuBaseUrl(baseUrl) {
  const url = new URL(baseUrl);
  const parts = url.pathname.split("/").filter(Boolean);
  const baseIndex = parts.indexOf("base");
  return {
    appToken: baseIndex >= 0 ? parts[baseIndex + 1] || "" : "",
    tableId: url.searchParams.get("table") || "",
    viewId: url.searchParams.get("view") || ""
  };
}

async function loadFeishuConfig() {
  const stored = await chrome.storage.local.get(["feishuAppId", "feishuAppSecret", "feishuBaseUrl"]);
  const parsed = parseFeishuBaseUrl(stored.feishuBaseUrl || "");
  if (!stored.feishuAppId || !stored.feishuAppSecret || !parsed.appToken || !parsed.tableId) {
    throw new Error("请先展开飞书配置，填写 App ID、App Secret 和多维表格地址，并点击保存配置。");
  }
  return {
    appId: stored.feishuAppId,
    appSecret: stored.feishuAppSecret,
    ...parsed
  };
}

async function feishuRequest(path, options = {}) {
  const response = await fetch(`${FEISHU_API}${path}`, options);
  const payload = await response.json();
  if (payload.code !== 0) {
    throw new Error(payload.msg || JSON.stringify(payload));
  }
  return payload;
}

async function tenantAccessToken(config) {
  const cached = await chrome.storage.session.get(["tenantToken", "tenantTokenExpireAt"]);
  if (cached.tenantToken && Date.now() < Number(cached.tenantTokenExpireAt || 0)) {
    return cached.tenantToken;
  }
  const payload = await feishuRequest("/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      app_id: config.appId,
      app_secret: config.appSecret
    })
  });
  await chrome.storage.session.set({
    tenantToken: payload.tenant_access_token,
    tenantTokenExpireAt: Date.now() + 90 * 60 * 1000
  });
  return payload.tenant_access_token;
}

function extractNoteId(noteUrl) {
  const match = String(noteUrl || "").match(/\/(?:explore|discovery\/item)\/([^/?#]+)/);
  return match ? match[1] : "";
}

function normalizeUrl(url) {
  const value = String(url || "").trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return "";
}

function fieldTypeOf(fieldMap, name) {
  return fieldMap.get(name)?.type;
}

function formatUrlField(url, fieldMap) {
  const normalized = normalizeUrl(url);
  if (!normalized) return undefined;
  const type = fieldTypeOf(fieldMap, "笔记链接");
  if (type === 15 || type === "url") {
    return { link: normalized, text: "笔记链接" };
  }
  return normalized;
}

function putFirstExisting(fields, fieldMap, names, value) {
  if (value === undefined || value === "") return;
  const name = names.find((candidate) => fieldMap.has(candidate)) || names[0];
  fields[name] = value;
}

function mapNoteToFields(note, fieldMap) {
  const noteUrl = note.detailFailed ? "" : note.noteUrl || "";
  const fields = {};
  putFirstExisting(fields, fieldMap, ["笔记链接"], formatUrlField(noteUrl, fieldMap));
  putFirstExisting(fields, fieldMap, ["笔记ID"], note.noteId || extractNoteId(noteUrl));
  putFirstExisting(fields, fieldMap, ["笔记标题"], note.title || "");
  putFirstExisting(fields, fieldMap, ["笔记正文", "正文"], note.body || "");
  putFirstExisting(fields, fieldMap, ["笔记话题", "原文话题"], Array.isArray(note.topics) ? note.topics.join(" ") : note.topics || "");
  putFirstExisting(fields, fieldMap, ["作者昵称"], note.author || "");
  putFirstExisting(fields, fieldMap, ["发布时间"], note.publishTime || "");
  putFirstExisting(fields, fieldMap, ["点赞数"], note.likedCount || "");
  putFirstExisting(fields, fieldMap, ["收藏数"], note.collectedCount || "");
  putFirstExisting(fields, fieldMap, ["评论数"], note.commentCount || "");
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== ""));
}

async function listFieldNames(config, token) {
  const path = `/bitable/v1/apps/${config.appToken}/tables/${config.tableId}/fields`;
  const payload = await feishuRequest(path, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
  return new Set((payload.data?.items || []).map((field) => field.field_name));
}

async function listFieldMap(config, token) {
  const path = `/bitable/v1/apps/${config.appToken}/tables/${config.tableId}/fields`;
  const payload = await feishuRequest(path, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
  return new Map((payload.data?.items || []).map((field) => [field.field_name, field]));
}

function filterExistingFields(fields, fieldNames) {
  const filtered = {};
  const missing = [];
  for (const [name, value] of Object.entries(fields)) {
    if (fieldNames.has(name)) {
      filtered[name] = value;
    } else {
      missing.push(name);
    }
  }
  return { filtered, missing };
}

async function createRecords(notes) {
  const config = await loadFeishuConfig();
  const token = await tenantAccessToken(config);
  const fieldMap = await listFieldMap(config, token);
  const fieldNames = new Set(fieldMap.keys());
  const seen = new Set();
  const uniqueNotes = notes.filter((note) => {
    const key = note.noteId || note.noteUrl;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let created = 0;
  const missingFields = new Set();
  const path = `/bitable/v1/apps/${config.appToken}/tables/${config.tableId}/records`;
  for (const [index, note] of uniqueNotes.entries()) {
    chrome.runtime.sendMessage({
      type: "COLLECT_PROGRESS",
      current: index,
      total: uniqueNotes.length,
      title: note.title || note.noteId || "写入飞书"
    }).catch(() => {});
    const mappedFields = mapNoteToFields(note, fieldMap);
    const { filtered, missing } = filterExistingFields(mappedFields, fieldNames);
    missing.forEach((name) => missingFields.add(name));
    if (!Object.keys(filtered).length) {
      throw new Error("飞书表格没有匹配的字段，请检查多维表格地址和字段名。");
    }
    await feishuRequest(path, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({ fields: filtered })
    });
    created += 1;
  }
  return { ok: true, created, total: uniqueNotes.length, missingFields: Array.from(missingFields) };
}

async function listRecords() {
  const config = await loadFeishuConfig();
  const token = await tenantAccessToken(config);
  const path = `/bitable/v1/apps/${config.appToken}/tables/${config.tableId}/records?page_size=100`;
  const payload = await feishuRequest(path, {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json; charset=utf-8"
    }
  });
  return payload.data?.items || [];
}

function normalizeFieldValue(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeFieldValue).filter(Boolean).join(" ");
  }
  if (value && typeof value === "object") {
    for (const key of ["text", "name", "value", "link", "content", "plain_text"]) {
      const text = normalizeFieldValue(value[key]);
      if (text) return text;
    }
    const nested = Object.values(value).map(normalizeFieldValue).filter(Boolean).join(" ");
    return nested === "[object Object]" ? "" : nested;
  }
  return String(value || "");
}

function firstFieldText(fields, names) {
  for (const name of names) {
    const text = normalizeFieldValue(fields[name]);
    if (text) return text;
  }
  return "";
}

function fieldDebugSummary(fields, names) {
  return names.map((name) => {
    if (!Object.prototype.hasOwnProperty.call(fields, name)) return `${name}=字段不存在`;
    const value = fields[name];
    const text = normalizeFieldValue(value);
    if (text) return `${name}=已读到 ${text.slice(0, 18)}`;
    if (Array.isArray(value)) return `${name}=数组${value.length}项但文本为空`;
    if (value && typeof value === "object") return `${name}=对象字段但文本为空(${Object.keys(value).slice(0, 6).join("/")})`;
    return `${name}=空`;
  }).join("；");
}

function pickUploadRecord(record) {
  const fields = record.fields || {};
  return {
    recordId: record.record_id,
    publishStatus: normalizeFieldValue(fields["发布状态"]),
    account: normalizeFieldValue(fields["小红书账号"]),
    title: firstFieldText(fields, ["二创标题修改", "二创标题.输出结果", "二创标题"]),
    body: firstFieldText(fields, ["二创正文修改", "二创正文.输出结果", "二创正文"]),
    titleDebug: fieldDebugSummary(fields, ["二创标题修改", "二创标题.输出结果", "二创标题"]),
    bodyDebug: fieldDebugSummary(fields, ["二创正文修改", "二创正文.输出结果", "二创正文"]),
    topics: normalizeFieldValue(fields["话题"]),
    originalDeclare: normalizeFieldValue(fields["原创声明"]),
    contentTypeDeclare: normalizeFieldValue(fields["添加内容类型声明"]),
    productUrl: normalizeFieldValue(fields["添加商品"]),
    images: Array.isArray(fields["图片编辑"]) ? fields["图片编辑"] : [],
    videos: Array.isArray(fields["视频编辑"]) ? fields["视频编辑"] : []
  };
}

async function downloadFeishuFile(fileToken) {
  const config = await loadFeishuConfig();
  const token = await tenantAccessToken(config);
  const response = await fetch(`${FEISHU_API}/drive/v1/medias/${fileToken}/download`, {
    headers: { "Authorization": `Bearer ${token}` }
  });
  if (!response.ok) {
    throw new Error(`图片下载失败：${response.status}`);
  }
  const blob = await response.blob();
  return {
    buffer: Array.from(new Uint8Array(await blob.arrayBuffer())),
    type: blob.type || "image/jpeg"
  };
}

async function debuggerMouseClick(tabId, point) {
  const target = { tabId };
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!tabId || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error("发布点击坐标无效");
  }
  let attached = false;
  try {
    await chrome.debugger.attach(target, "1.3");
    attached = true;
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
      clickCount: 0
    });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      buttons: 1,
      clickCount: 1
    });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      buttons: 0,
      clickCount: 1
    });
    return { ok: true };
  } finally {
    if (attached) {
      await chrome.debugger.detach(target).catch(() => {});
    }
  }
}

function attrsOf(node) {
  const attrs = {};
  const list = node.attributes || [];
  for (let i = 0; i < list.length; i += 2) attrs[list[i]] = list[i + 1] || "";
  return attrs;
}

function nodeText(node) {
  if (!node) return "";
  let text = node.nodeValue || "";
  for (const child of node.children || []) text += nodeText(child);
  for (const shadow of node.shadowRoots || []) text += nodeText(shadow);
  return text;
}

function findPublishButtonNode(node) {
  if (!node) return null;
  const attrs = attrsOf(node);
  const text = nodeText(node).trim();
  const isButton = String(node.nodeName || "").toUpperCase() === "BUTTON";
  if (isButton && text.includes("发布") && !text.includes("暂存")) return node;
  if (isButton && String(attrs.class || "").includes("bg-red")) return node;
  for (const child of node.children || []) {
    const found = findPublishButtonNode(child);
    if (found) return found;
  }
  for (const shadow of node.shadowRoots || []) {
    const found = findPublishButtonNode(shadow);
    if (found) return found;
  }
  return null;
}

function centerOfBoxModel(model) {
  const quad = model?.border || model?.content;
  if (!quad || quad.length < 8) throw new Error("未能读取发布按钮坐标");
  const xs = [quad[0], quad[2], quad[4], quad[6]];
  const ys = [quad[1], quad[3], quad[5], quad[7]];
  return {
    x: xs.reduce((sum, item) => sum + item, 0) / xs.length,
    y: ys.reduce((sum, item) => sum + item, 0) / ys.length
  };
}

async function debuggerClickPublishButton(tabId) {
  const target = { tabId };
  if (!tabId) throw new Error("未找到当前发布页面标签");
  let attached = false;
  try {
    await chrome.debugger.attach(target, "1.3");
    attached = true;
    const doc = await chrome.debugger.sendCommand(target, "DOM.getDocument", {
      depth: -1,
      pierce: true
    });
    const buttonNode = findPublishButtonNode(doc.root);
    if (!buttonNode?.nodeId) throw new Error("Debugger 未找到真实发布按钮");
    const box = await chrome.debugger.sendCommand(target, "DOM.getBoxModel", {
      nodeId: buttonNode.nodeId
    });
    const point = centerOfBoxModel(box.model);
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: point.x,
      y: point.y,
      button: "none",
      clickCount: 0
    });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: point.x,
      y: point.y,
      button: "left",
      buttons: 1,
      clickCount: 1
    });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: point.x,
      y: point.y,
      button: "left",
      buttons: 0,
      clickCount: 1
    });
    return { ok: true, point };
  } finally {
    if (attached) {
      await chrome.debugger.detach(target).catch(() => {});
    }
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "SAVE_FEISHU_CONFIG") {
    chrome.storage.local.set({
      feishuAppId: message.config.appId,
      feishuAppSecret: message.config.appSecret,
      feishuBaseUrl: message.config.baseUrl
    }).then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "COLLECT_TO_FEISHU") {
    createRecords(message.notes || [])
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "LIST_UPLOAD_RECORDS") {
    listRecords()
      .then((records) => sendResponse({ ok: true, records: records.map(pickUploadRecord) }))
      .catch((error) => sendResponse({ ok: false, error: error.message, records: [] }));
    return true;
  }

  if (message.type === "DOWNLOAD_FEISHU_FILE") {
    downloadFeishuFile(message.fileToken)
      .then((file) => sendResponse({ ok: true, file }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "DEBUGGER_MOUSE_CLICK") {
    debuggerMouseClick(_sender.tab?.id, message.point)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "DEBUGGER_CLICK_PUBLISH") {
    debuggerClickPublishButton(_sender.tab?.id)
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});
