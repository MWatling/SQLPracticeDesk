"use strict";

const byId = id => document.getElementById(id);
const editor = byId("sql");
const highlight = byId("highlight");
const numbers = byId("numbers");
const schema = byId("schema");
const status = byId("status");
const results = byId("results");
const exampleSelect = byId("example");
const fileInput = byId("file");
let sqlite;
let database;
let filename;
let dirty = false;
let downloadUrl;
let databaseRevision = 0;
const saveForm = byId("save-form");
const saveName = byId("save-name");
const saveMessage = byId("save-message");
const download = byId("download");
const chooseLocation = byId("choose-location");
const canChooseLocation = window.self === window.top && typeof window.showSaveFilePicker === "function";

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function report(message, error = false) {
  status.textContent = message;
  status.classList.toggle("error", error);
}

function syncScroll() {
  numbers.scrollTop = editor.scrollTop;
  highlight.scrollTop = editor.scrollTop;
  highlight.scrollLeft = editor.scrollLeft;
}

const keywords = new Set("SELECT DISTINCT FROM WHERE BETWEEN ORDER BY GROUP HAVING ASC DESC JOIN INNER LEFT RIGHT FULL OUTER CROSS ON LIKE AND OR NOT AS IN IS NULL UNION ALL LIMIT OFFSET CREATE TABLE IF EXISTS PRIMARY KEY FOREIGN REFERENCES UNIQUE CHECK DEFAULT INSERT INTO VALUES UPDATE SET DELETE DROP ALTER ADD COLUMN INDEX REINDEX EXPLAIN QUERY PLAN AVG COUNT MAX MIN SUM BEGIN COMMIT ROLLBACK WITH INTEGER TEXT REAL BLOB".split(" "));

function paint() {
  const source = editor.value;
  const tokens = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*(?:'|$)|"(?:""|[^"])*(?:"|$)|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z_0-9]*\b/g;
  const fragment = document.createDocumentFragment();
  let end = 0;
  for (const match of source.matchAll(tokens)) {
    const token = match[0];
    const kind = token.startsWith("--") || token.startsWith("/*") ? "comment"
      : token.startsWith("'") ? "string"
      : /^\d/.test(token) ? "number"
      : keywords.has(token.toUpperCase()) ? "keyword" : "";
    fragment.append(source.slice(end, match.index));
    const span = element("span", token);
    span.className = kind;
    fragment.append(span);
    end = match.index + token.length;
  }
  fragment.append(source.slice(end), "\n");
  highlight.replaceChildren(fragment);
  numbers.textContent = source.split("\n").map((_, index) => index + 1).join("\n") + "\n";
  syncScroll();
}

function refreshSchema() {
  const open = new Set([...schema.querySelectorAll("details[open]")].map(node => node.dataset.name));
  const firstRender = !schema.childNodes.length;
  schema.replaceChildren();
  const objects = database.exec("SELECT name, type FROM main.sqlite_schema WHERE type IN ('table', 'view') AND name NOT GLOB 'sqlite_*' ORDER BY name")[0]?.values ?? [];
  if (!objects.length) schema.append(element("p", "No tables yet."));
  for (const [name, type] of objects) {
    const details = document.createElement("details");
    details.dataset.name = name;
    details.open = open.has(name) || (firstRender && name === "Students");
    details.append(element("summary", type === "view" ? name + " (view)" : name));
    const list = element("ul", "");
    list.className = "columns";
    const columns = database.exec("SELECT name, type, pk FROM pragma_table_info(?, 'main')", [name])[0]?.values ?? [];
    for (const [column, dataType, primaryKey] of columns) {
      const row = element("li", column);
      const label = element("span", [dataType, primaryKey ? "PK" : ""].filter(Boolean).join(" · "));
      label.className = "type";
      row.append(label);
      list.append(row);
    }
    details.append(list);
    schema.append(details);
  }
  byId("filename").textContent = filename + (dirty ? " • Unsaved" : "");
}

function displayResult(result, number, total) {
  const wrapper = element("div", "");
  wrapper.className = "result";
  wrapper.tabIndex = 0;
  wrapper.setAttribute("aria-label", "Query result " + number);
  const table = document.createElement("table");
  const count = result.values.length;
  const summary = count + (count === 1 ? " row" : " rows") + (count > 1000 ? " · Showing first 1,000" : "");
  table.append(element("caption", (total > 1 ? "Result " + number + " · " : "") + summary));
  const head = table.createTHead().insertRow();
  for (const name of result.columns) {
    const heading = element("th", name);
    heading.scope = "col";
    head.append(heading);
  }
  const body = table.createTBody();
  for (const record of result.values.slice(0, 1000)) {
    const row = body.insertRow();
    for (const value of record) {
      const cell = row.insertCell();
      cell.textContent = value === null ? "NULL" : value instanceof Uint8Array ? "BLOB (" + value.length + " bytes)" : String(value);
    }
  }
  wrapper.append(table);
  results.append(wrapper);
}

function databaseState() {
  return [
    ...database.exec("PRAGMA main.schema_version")[0].values[0],
    ...database.exec("SELECT total_changes()")[0].values[0]
  ].join("/");
}

function run() {
  const source = editor.value.slice(editor.selectionStart, editor.selectionEnd).trim() || editor.value.trim();
  if (!source) return report("Enter a SQL statement first.", true);
  results.replaceChildren();
  const before = databaseState();
  const sets = [];
  let failure;
  try {
    for (const statement of database.iterateStatements(source)) {
      const values = [];
      while (statement.step()) values.push(statement.get());
      const columns = statement.getColumnNames();
      if (columns.length) sets.push({columns, values});
    }
  } catch (error) {
    failure = error;
  }
  if (before !== databaseState()) {
    dirty = true;
    databaseRevision++;
    clearDownload();
  }
  refreshSchema();
  sets.forEach((result, index) => displayResult(result, index + 1, sets.length));
  if (failure) return report("SQLite error · " + failure.message, true);
  if (!sets.length) return report("SQL executed successfully.");
  const rows = sets.reduce((sum, result) => sum + result.values.length, 0);
  report("SQL executed successfully · " + rows + (rows === 1 ? " row returned" : " rows returned"));
}

function setEditor(value, note = "") {
  editor.value = value;
  editor.setSelectionRange(0, 0);
  editor.scrollTop = 0;
  editor.scrollLeft = 0;
  byId("note").textContent = note;
  byId("note").hidden = !note;
  paint();
}

function switchDatabase(name, bytes, sample = false) {
  const next = new sqlite.Database(bytes);
  try {
    next.exec("SELECT name FROM main.sqlite_schema LIMIT 1; PRAGMA foreign_keys = ON;");
    if (sample) next.run(sampleSQL);
  } catch (error) {
    next.close();
    throw error;
  }
  closeSave();
  databaseRevision++;
  database?.close();
  database = next;
  filename = name;
  dirty = false;
  schema.replaceChildren();
  results.replaceChildren();
  exampleSelect.value = "";
  setEditor(sample ? starterQuery : "");
  refreshSchema();
  if (sample) run();
  else report(name + " is ready.");
}

function canReplace() {
  return !dirty || window.confirm("Replace this database? Save a .db first if you want to keep your changes.");
}

function reload(name, sample) {
  if (!canReplace()) return;
  try {
    switchDatabase(name, undefined, sample);
  } catch (error) {
    report(error.message, true);
  }
}

byId("new").onclick = () => reload("Untitled.db", false);
byId("sample").onclick = () => reload("School.db", true);
byId("open").onclick = () => fileInput.click();
fileInput.onchange = async () => {
  const file = fileInput.files[0];
  fileInput.value = "";
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (new TextDecoder().decode(bytes.subarray(0, 16)) !== "SQLite format 3\0") throw Error("Choose a valid SQLite database file.");
    if (canReplace()) switchDatabase(file.name, bytes);
  } catch (error) {
    report("Could not open database · " + error.message, true);
  }
};
function clearDownload() {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = undefined;
  byId("download").removeAttribute("href");
  byId("download").hidden = true;
}

function closeSave() {
  clearDownload();
  byId("save-feedback").hidden = true;
  byId("save").setAttribute("aria-expanded", "false");
}

byId("save").onclick = () => {
  clearDownload();
  byId("save-feedback").hidden = false;
  byId("save").setAttribute("aria-expanded", "true");
  byId("preview-help").hidden = window.self === window.top;
  chooseLocation.textContent = canChooseLocation ? "Choose save location" : "Prepare download";
  saveMessage.textContent = canChooseLocation ? "" :
    "This browser controls the download folder. Enable its ask-where-to-save setting to choose a location.";
  saveName.value = "";
  saveName.setCustomValidity("");
  saveName.focus();
};

byId("cancel-save").onclick = () => {
  closeSave();
  byId("save").focus();
};
saveName.addEventListener("input", () => {
  saveName.setCustomValidity("");
  clearDownload();
});

function exportDatabase() {
  const bytes = database.export();
  database.run("PRAGMA foreign_keys = ON;");
  return new Blob([bytes], {type: "application/vnd.sqlite3"});
}

function offerDownload(name) {
  downloadUrl = URL.createObjectURL(exportDatabase());
  download.href = downloadUrl;
  download.download = name;
  download.textContent = "Download " + name;
  download.hidden = false;
  saveMessage.textContent = "Download the file below. Your browser controls where it is saved.";
}

download.addEventListener("click", () => {
  if (window.self === window.top) {
    filename = download.download;
    dirty = false;
    refreshSchema();
  }
});

saveForm.onsubmit = async event => {
  event.preventDefault();
  if (chooseLocation.disabled) return;
  const requestedName = saveName.value.trim();
  if (!requestedName || !requestedName.replace(/\.db$/i, "").trim() ||
      /[<>:"/\\|?*\x00-\x1f]/.test(requestedName) || requestedName.startsWith(".")) {
    saveName.setCustomValidity("Enter a file name without slashes or other reserved characters.");
    saveName.reportValidity();
    return;
  }
  const name = /\.db$/i.test(requestedName) ? requestedName : requestedName + ".db";
  clearDownload();
  const activeDatabase = database;
  chooseLocation.disabled = true;
  saveName.disabled = true;
  byId("cancel-save").disabled = true;
  try {
    if (!canChooseLocation) {
      offerDownload(name);
      return;
    }
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [{description: "SQLite database", accept: {"application/vnd.sqlite3": [".db"]}}],
      excludeAcceptAllOption: true
    });
    if (activeDatabase !== database) return;
    const revision = databaseRevision;
    const file = exportDatabase();
    const writer = await handle.createWritable();
    try {
      await writer.write(file);
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    if (activeDatabase === database) {
      filename = handle.name;
      if (revision === databaseRevision) dirty = false;
      refreshSchema();
      saveMessage.textContent = "Saved " + filename + ".";
    }
  } catch (error) {
    if (activeDatabase !== database) return;
    saveMessage.textContent = error.name === "AbortError" ? "Save cancelled." :
      "Could not save database · " + error.message;
  } finally {
    chooseLocation.disabled = false;
    saveName.disabled = false;
    byId("cancel-save").disabled = false;
  }
};
examples.forEach(([title], index) => exampleSelect.add(new Option(title, String(index))));
exampleSelect.onchange = () => {
  if (exampleSelect.value === "") return;
  const [, source, note] = examples[Number(exampleSelect.value)];
  setEditor(source, note);
  exampleSelect.value = "";
  editor.focus();
};
editor.addEventListener("input", paint);
editor.addEventListener("scroll", syncScroll);
editor.addEventListener("keydown", event => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && database) {
    event.preventDefault();
    run();
  }
});
byId("run").onclick = run;
window.addEventListener("beforeunload", event => {
  if (dirty) event.preventDefault();
});
initSqlJs().then(engine => {
  sqlite = engine;
  switchDatabase("School.db", undefined, true);
  for (const id of ["new", "open", "save", "sample", "run", "example"]) byId(id).disabled = false;
}).catch(error => report("SQLite could not load · " + error.message, true));
