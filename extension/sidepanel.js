const state = {
  selectedNotes: [],
  collecting: false,
  uploadRecords: [],
  selectedUploadRecordIds: new Set(),
  activeUploadRecordId: "",
  uploading: false,
  batchUploading: false
};

const $ = (id) => document.getElementById(id);

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isXhsTab(tab) {
  return /^https:\/\/www\.xiaohongshu\.com\//.test(tab?.url || "");
}

function isXhsCreatorTab(tab) {
  return /^https:\/\/creator\.xiaohongshu\.com\//.test(tab?.url || "");
}

function assertSupportedTab(tab, purpose = "collect") {
  if (purpose === "upload") {
    if (!isXhsCreatorTab(tab)) {
      throw new Error("上传请打开小红书创作服务平台：https://creator.xiaohongshu.com/");
    }
    return;
  }
  if (!isXhsTab(tab)) {
    throw new Error("采集请打开小红书社区页：https://www.xiaohongshu.com/");
  }
}

async function ensureContentScript(tab, purpose = "collect") {
  assertSupportedTab(tab, purpose);
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["content.js"]
  });
}

async function sendToContent(message, purpose = "collect") {
  const tab = await activeTab();
  if (!tab?.id) throw new Error("未找到当前标签页");
  assertSupportedTab(tab, purpose);
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch (error) {
    if (!String(error.message || "").includes("Receiving end does not exist")) {
      throw error;
    }
    await ensureContentScript(tab, purpose);
    return chrome.tabs.sendMessage(tab.id, message);
  }
}

function setStatus(text) {
  $("status").textContent = text;
}

function setResult(text) {
  $("result").textContent = text;
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function renderSelectedNotes() {
  const container = $("selectedNotes");
  if (!state.selectedNotes.length) {
    container.innerHTML = "";
    return;
  }
  container.innerHTML = state.selectedNotes.map((note) => `
    <div class="selected-note" data-note-key="${escapeHtml(note.noteKey)}">
      <img src="${escapeHtml(note.coverUrl)}" alt="">
      <div>
        <div class="selected-note-title">${escapeHtml(note.title || "未识别标题")}</div>
        <div class="selected-note-meta">${escapeHtml(note.author || "未知作者")} · 赞 ${escapeHtml(note.likedCount || "-")} · 藏 ${escapeHtml(note.collectedCount || "-")} · 评 ${escapeHtml(note.commentCount || "-")}</div>
        <div class="selected-note-meta">正文 ${note.body ? "已取" : "未取"} · ${escapeHtml((note.topics || []).join(" ") || "暂无话题")}</div>
      </div>
      <button class="remove-note" type="button" title="不采集">×</button>
    </div>
  `).join("");
}

function renderUploadAccounts() {
  const select = $("uploadAccount");
  const accounts = Array.from(new Set(state.uploadRecords.map((record) => record.account).filter(Boolean)));
  if (!accounts.length) {
    select.innerHTML = `<option value="">请先读取记录</option>`;
    return;
  }
  select.innerHTML = accounts.map((account) => `<option value="${escapeHtml(account)}">${escapeHtml(account)}</option>`).join("");
  if (!select.value && accounts.length) select.value = accounts[0];
}

function renderUploadRecords() {
  const container = $("uploadRecords");
  const records = visibleUploadRecords();
  if (!records.length) {
    container.innerHTML = "";
    $("uploadResult").textContent = state.uploadRecords.length ? "当前账号没有匹配当前发布类型的待发布记录。" : "没有读取到待发布记录。";
    return;
  }
  const selectedCount = records.filter((record) => state.selectedUploadRecordIds.has(record.recordId)).length;
  container.innerHTML = `
    <div class="upload-record-toolbar">
      <span>已选 ${selectedCount}/${records.length}</span>
      <button type="button" data-upload-action="select-all">全选当前</button>
      <button type="button" data-upload-action="clear">清空选择</button>
    </div>
    ${records.map((record) => `
    <label class="selected-note upload-record ${record.recordId === state.activeUploadRecordId ? "is-active" : ""}">
      <input type="checkbox" name="uploadRecord" value="${escapeHtml(record.recordId)}" ${state.selectedUploadRecordIds.has(record.recordId) ? "checked" : ""}>
      <div>
        <div class="selected-note-title">${escapeHtml(record.title || "未填写标题")}</div>
        <div class="selected-note-meta">${escapeHtml(record.account || "未指定账号")} · ${escapeHtml(record.publishStatus || "未填状态")} · 图片 ${record.images?.length || 0} 张 · 视频 ${record.videos?.length || 0} 个</div>
        <div class="selected-note-meta">${escapeHtml(record.title ? record.topics || "暂无话题" : record.titleDebug || "标题字段未返回文本")}</div>
      </div>
    </label>
  `).join("")}`;
}

function setCollecting(isCollecting) {
  state.collecting = isCollecting;
  $("collectSelectedBtn").disabled = isCollecting;
  $("clearSelectedBtn").disabled = isCollecting;
}

function addUploadLog(text) {
  const current = $("uploadResult").textContent.trim();
  const lines = current && !["等待读取飞书记录"].includes(current) ? current.split("\n") : [];
  lines.push(text);
  $("uploadResult").textContent = lines.slice(-8).join("\n");
}

function setUploading(isUploading) {
  state.uploading = isUploading;
  $("loadUploadBtn").disabled = isUploading || state.batchUploading;
  $("fillUploadBtn").disabled = isUploading || state.batchUploading;
  $("batchFillBtn").disabled = isUploading || state.batchUploading;
  $("uploadType").disabled = isUploading || state.batchUploading;
  $("uploadAccount").disabled = isUploading || state.batchUploading;
}

function updateProgress(current, total, title = "") {
  $("progressBox").hidden = false;
  $("collectProgress").max = Math.max(1, total);
  $("collectProgress").value = current;
  $("progressCount").textContent = `${current}/${total}`;
  $("progressText").textContent = current >= total ? "采集完成" : `正在采集：${title || "准备中"}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function detailLooksUnavailable(note) {
  return /\/404\b/.test(note?.noteUrl || "") || /无法浏览|404|扫码查看/.test(`${note?.title || ""} ${note?.body || ""}`);
}

function mergeDetailNote(original, detail) {
  if (!detail || detailLooksUnavailable(detail)) {
    return { ...original, detailFailed: true };
  }
  const entries = Object.entries(detail).filter(([, value]) => {
    if (Array.isArray(value)) return value.length > 0;
    return value !== undefined && value !== null && value !== "";
  });
  return { ...original, ...Object.fromEntries(entries), detailFailed: false };
}

async function waitForTabSettled(tabId) {
  for (let i = 0; i < 30; i += 1) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") return tab;
    await sleep(250);
  }
  return chrome.tabs.get(tabId);
}

async function extractCurrentDetail(tabId) {
  const tab = await waitForTabSettled(tabId);
  await ensureContentScript(tab, "collect");
  await sleep(500);
  return chrome.tabs.sendMessage(tabId, { type: "EXTRACT_DETAIL_NOTE" });
}

async function returnToList(tabId, listUrl) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "RETURN_TO_LIST" });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
        history.back();
      }
    });
  }
  for (let i = 0; i < 30; i += 1) {
    await sleep(250);
    const tab = await chrome.tabs.get(tabId);
    if (tab.url === listUrl || !/\/(explore|discovery\/item|404)\b/.test(tab.url || "")) {
      await ensureContentScript(tab, "collect");
      return;
    }
  }
  const tab = await chrome.tabs.get(tabId);
  await ensureContentScript(tab, "collect");
}

async function collectDetailsInForeground(notes) {
  const tab = await activeTab();
  const listUrl = tab.url;
  const collected = [];
  for (const [index, note] of notes.entries()) {
    updateProgress(index, notes.length, `打开详情：${note.title || note.noteId || "笔记"}`);
    await ensureContentScript(await chrome.tabs.get(tab.id), "collect");
    const opened = await chrome.tabs.sendMessage(tab.id, { type: "OPEN_NOTE_DETAIL", noteKey: note.noteKey });
    if (!opened?.ok) {
      collected.push({ ...note, detailFailed: true });
      continue;
    }
    await sleep(1200);
    let detail;
    try {
      const response = await extractCurrentDetail(tab.id);
      detail = response?.note;
    } catch {
      detail = null;
    }
    collected.push(mergeDetailNote(note, detail));
    updateProgress(index + 1, notes.length, `返回列表`);
    await returnToList(tab.id, listUrl);
    await sleep(500);
  }
  return collected;
}

async function refreshSelectedNotes() {
  const selected = await sendToContent({ type: "GET_SELECTED_NOTES" });
  state.selectedNotes = selected.notes || [];
  renderSelectedNotes();
  setResult(`当前已选 ${state.selectedNotes.length} 条。`);
}

function switchTab(name) {
  const collect = name === "collect";
  $("collectPanel").hidden = !collect;
  $("uploadPanel").hidden = collect;
  $("collectTab").classList.toggle("active", collect);
  $("uploadTab").classList.toggle("active", !collect);
}

async function loadUploadRecords() {
  $("uploadResult").textContent = "正在读取飞书记录...";
  const result = await chrome.runtime.sendMessage({ type: "LIST_UPLOAD_RECORDS" });
  if (!result.ok) {
    $("uploadResult").textContent = result.error || "读取失败";
    return;
  }
  const allRecords = result.records || [];
  state.uploadRecords = allRecords.filter((record) => !record.publishStatus || record.publishStatus === "待发布");
  state.selectedUploadRecordIds = new Set(state.uploadRecords.map((record) => record.recordId));
  state.activeUploadRecordId = "";
  renderUploadAccounts();
  renderUploadRecords();
  $("uploadResult").textContent = `已读取 ${allRecords.length} 条记录，其中待发布 ${state.uploadRecords.length} 条。`;
}

function visibleUploadRecords() {
  const account = $("uploadAccount").value;
  const uploadType = $("uploadType").value || "image";
  return state.uploadRecords.filter((record) => {
    if (account && record.account !== account) return false;
    return uploadType === "video" ? (record.videos?.length || 0) > 0 : (record.images?.length || 0) > 0;
  });
}

function selectedUploadRecords() {
  return visibleUploadRecords().filter((record) => state.selectedUploadRecordIds.has(record.recordId));
}

function selectedUploadRecord() {
  return selectedUploadRecords()[0];
}

function fileTokenOf(image) {
  return image.file_token || image.fileToken || image.token || "";
}

async function downloadRecordImages(record) {
  const files = [];
  const uploadType = $("uploadType").value || "image";
  const images = uploadType === "video" ? record.videos || [] : record.images || [];
  for (const image of images) {
    const fileToken = fileTokenOf(image);
    if (!fileToken) continue;
    addUploadLog(`下载${uploadType === "video" ? "视频" : "图片"} ${files.length + 1}/${images.length}`);
    const result = await chrome.runtime.sendMessage({ type: "DOWNLOAD_FEISHU_FILE", fileToken });
    if (!result.ok) throw new Error(result.error || "图片下载失败");
    files.push(result.file);
  }
  return files;
}

async function fillUploadPage() {
  if (state.uploading || state.batchUploading) return;
  const record = selectedUploadRecord();
  if (!record) {
    $("uploadResult").textContent = "请先选择一条记录。";
    return;
  }
  setUploading(true);
  $("uploadResult").textContent = "";
  try {
    addUploadLog("开始填充当前页");
    const files = await downloadRecordImages(record);
    const uploadType = $("uploadType").value || "image";
    if (!record.title) addUploadLog(`标题读取为空：${record.titleDebug || "无调试信息"}`);
    if (!record.body) addUploadLog(`正文读取为空：${record.bodyDebug || "无调试信息"}`);
    addUploadLog(`准备上传媒体到${uploadType === "video" ? "视频" : "图文"}发布页`);
    const autoAiContent = $("autoAiContent").checked;
    const autoAddProduct = $("autoAddProduct").checked;
    const result = await sendToContent({ type: "FILL_XHS_UPLOAD", record: { ...record, uploadType, autoPublish: true, autoAiContent, autoAddProduct }, files }, "upload");
    if (!result.ok) {
      addUploadLog(result.error || "填充失败");
      return;
    }
    const imageResult = result.result?.imageResult || {};
    const topicResult = result.result?.topicResult || {};
    const aiContentResult = result.result?.aiContentResult || {};
    const productResult = result.result?.productResult || {};
    addUploadLog(`媒体上传 ${imageResult.uploaded || 0} 个${imageResult.reason ? `（${imageResult.reason}）` : ""}`);
    addUploadLog(`标题${result.result?.titleFilled ? "已填" : `未填(${result.result?.titleReason || "未找到输入框"})`}，正文${result.result?.bodyFilled ? "已填" : `未填(${result.result?.bodyReason || "未找到输入框"})`}`);
    addUploadLog(`话题写入 ${topicResult.inserted || 0} 个，选中 ${topicResult.selected || 0} 个${topicResult.reason ? `（${topicResult.reason}）` : ""}`);
    addUploadLog(`AI声明${aiContentResult.ok ? "已选择" : `未选择(${aiContentResult.reason || "未开启"})`}`);
    addUploadLog(`商品${productResult.ok ? "已添加" : `未添加(${productResult.reason || "失败"})`}`);
    addUploadLog(`发布${result.result?.publishResult?.ok ? "已触发" : `未触发(${result.result?.publishResult?.reason || "失败"})`}`);
  } catch (error) {
    addUploadLog(error.message);
  } finally {
    setUploading(false);
  }
}

async function fillUploadRecord(record) {
  addUploadLog(`开始：${record.title || "未填写标题"}`);
  const files = await downloadRecordImages(record);
  const uploadType = $("uploadType").value || "image";
  addUploadLog("下载完成，开始填充页面");
  const result = await sendToContent({
    type: "FILL_XHS_UPLOAD",
    record: {
      ...record,
      uploadType,
      autoPublish: true,
      autoAiContent: $("autoAiContent").checked,
      autoAddProduct: $("autoAddProduct").checked
    },
    files
  }, "upload");
  if (!result.ok) throw new Error(result.error || "填充失败");
  return result.result;
}

async function batchFillUpload() {
  if (state.uploading || state.batchUploading) return;
  const records = selectedUploadRecords();
  if (!records.length) {
    $("uploadResult").textContent = "请先勾选要批量上传的记录。";
    return;
  }
  state.batchUploading = true;
  setUploading(true);
  $("uploadResult").textContent = "";
  const intervalMs = Math.max(30, Number($("uploadInterval").value || 30)) * 1000;
  try {
    for (const [index, record] of records.entries()) {
      if (!state.batchUploading) break;
      state.activeUploadRecordId = record.recordId;
      renderUploadRecords();
      addUploadLog(`批量填充 ${index + 1}/${records.length}`);
      const result = await fillUploadRecord(record);
      const uploaded = result?.imageResult?.uploaded || 0;
      addUploadLog(`已上传发布 ${index + 1}/${records.length}，媒体 ${uploaded} 个。`);
      if (index < records.length - 1) await sleep(intervalMs);
    }
  } catch (error) {
    addUploadLog(error.message);
  } finally {
    state.batchUploading = false;
    state.activeUploadRecordId = "";
    renderUploadRecords();
    setUploading(false);
  }
}

function updateUploadIntervalLabel() {
  $("uploadIntervalValue").textContent = `${$("uploadInterval").value} 秒`;
}

async function loadStoredConfig() {
  const stored = await chrome.storage.local.get(["feishuAppId", "feishuAppSecret", "feishuBaseUrl"]);
  $("appId").value = stored.feishuAppId || "";
  $("appSecret").value = stored.feishuAppSecret || "";
  $("baseUrl").value = stored.feishuBaseUrl || "";
}

async function saveConfig() {
  const payload = {
    appId: $("appId").value.trim(),
    appSecret: $("appSecret").value.trim(),
    baseUrl: $("baseUrl").value.trim()
  };
  try {
    const result = await chrome.runtime.sendMessage({ type: "SAVE_FEISHU_CONFIG", config: payload });
    if (result.ok) {
      setStatus("配置已保存");
      setResult("飞书配置已保存到插件。");
    } else {
      setStatus("配置失败");
      setResult(result.error || "飞书配置保存失败。");
    }
  } catch (error) {
    setStatus("配置失败");
    setResult(error.message);
  }
}

async function ensureCheckboxes() {
  try {
    const result = await sendToContent({ type: "ENSURE_NOTE_CHECKBOXES" });
    await refreshSelectedNotes();
    if (!state.selectedNotes.length) {
      setResult(`页面勾选框已显示，当前已选 ${result.selectedCount || 0} 条。`);
    }
  } catch (error) {
    setResult(error.message);
  }
}

async function clearSelectedNotes() {
  try {
    await sendToContent({ type: "CLEAR_SELECTED_NOTES" });
    state.selectedNotes = [];
    renderSelectedNotes();
    setResult("已清空选择的笔记。");
  } catch (error) {
    setResult(error.message);
  }
}

async function collectSelected() {
  if (state.collecting) return;
  try {
    await refreshSelectedNotes();
    const notes = state.selectedNotes;
    if (notes.length === 0) {
      setResult("还没有勾选笔记，请在小红书页面的笔记下方勾选“采集此笔记”。");
      return;
    }

    setCollecting(true);
    updateProgress(0, notes.length, "打开小红书详情页");
    setStatus("采集中");
    const detailNotes = await collectDetailsInForeground(notes);
    updateProgress(0, detailNotes.length, "写入飞书");
    const result = await chrome.runtime.sendMessage({ type: "COLLECT_TO_FEISHU", notes: detailNotes });

    if (result.ok) {
      setStatus("采集完成");
      updateProgress(result.created || notes.length, result.total || notes.length, "完成");
      const failed = detailNotes.filter((note) => note.detailFailed).length;
      const tip = failed ? ` ${failed} 条详情页无法打开，已使用列表页数据。` : "";
      const missing = result.missingFields?.length ? ` 飞书缺少字段：${result.missingFields.join("、")}。` : "";
      setResult(`已提交 ${notes.length} 条，飞书写入 ${result.created} 条。${tip}${missing}`);
    } else {
      setStatus("采集失败");
      setResult(result.error || "写入飞书失败，请检查飞书配置和应用权限。");
    }
  } catch (error) {
    setStatus("采集失败");
    setResult(error.message);
  } finally {
    setCollecting(false);
  }
}

async function init() {
  await loadStoredConfig();
  setStatus("纯插件模式");
  setResult("不需要本地后端。采集时会在当前页面逐条打开详情，请不要操作页面。");

  $("collectTab").addEventListener("click", () => switchTab("collect"));
  $("uploadTab").addEventListener("click", () => switchTab("upload"));
  $("saveConfigBtn").addEventListener("click", saveConfig);
  $("clearSelectedBtn").addEventListener("click", clearSelectedNotes);
  $("collectSelectedBtn").addEventListener("click", collectSelected);
  $("loadUploadBtn").addEventListener("click", loadUploadRecords);
  $("fillUploadBtn").addEventListener("click", fillUploadPage);
  $("batchFillBtn").addEventListener("click", batchFillUpload);
  $("stopBatchBtn").addEventListener("click", () => {
    state.batchUploading = false;
    $("uploadResult").textContent = "已请求停止批量。";
  });
  $("uploadAccount").addEventListener("change", renderUploadRecords);
  $("uploadType").addEventListener("change", renderUploadRecords);
  $("uploadInterval").addEventListener("input", updateUploadIntervalLabel);
  $("uploadRecords").addEventListener("change", (event) => {
    if (event.target.name === "uploadRecord") {
      if (event.target.checked) {
        state.selectedUploadRecordIds.add(event.target.value);
      } else {
        state.selectedUploadRecordIds.delete(event.target.value);
      }
      renderUploadRecords();
    }
  });
  $("uploadRecords").addEventListener("click", (event) => {
    const action = event.target?.dataset?.uploadAction;
    if (!action) return;
    const records = visibleUploadRecords();
    if (action === "select-all") {
      records.forEach((record) => state.selectedUploadRecordIds.add(record.recordId));
    }
    if (action === "clear") {
      records.forEach((record) => state.selectedUploadRecordIds.delete(record.recordId));
    }
    renderUploadRecords();
  });
  $("selectedNotes").addEventListener("click", async (event) => {
    const button = event.target.closest(".remove-note");
    if (!button) return;
    const item = button.closest(".selected-note");
    const noteKey = item?.dataset.noteKey;
    if (!noteKey) return;
    await sendToContent({ type: "UNSELECT_NOTE", noteKey });
    await refreshSelectedNotes();
  });
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "XHS_SELECTION_CHANGED") {
      state.selectedNotes = message.notes || [];
      renderSelectedNotes();
      setResult(`当前已选 ${state.selectedNotes.length} 条。`);
    }
    if (message.type === "COLLECT_PROGRESS") {
      updateProgress(message.current || 0, message.total || 0, message.title || "");
    }
    if (message.type === "XHS_DETAIL_PROGRESS") {
      updateProgress(message.current || 0, message.total || 0, `打开详情：${message.title || ""}`);
    }
  });

  const tab = await activeTab().catch(() => null);
  if (isXhsTab(tab)) {
    ensureCheckboxes();
  } else if (isXhsCreatorTab(tab)) {
    $("uploadTab").click();
  }
  updateUploadIntervalLabel();
}

init();
