// Progressive enhancement: filter the mention feed without a page reload.
// The server already renders the full feed; this swaps it for a filtered view
// by calling the JSON API. No framework, no CDN.
(function () {
  // CSP-safe progressive enhancement for project/keyword switcher forms.
  document.querySelectorAll("select[data-auto-submit]").forEach((select) => {
    select.addEventListener("change", () => select.form?.requestSubmit());
  });

  const scanForm = document.getElementById("scan-form");
  if (scanForm) {
    const scanStatus = document.getElementById("scan-status");
    const scanButtons = scanForm.querySelectorAll('button[type="submit"]');

    scanForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const query = scanForm.elements.query.value.trim();
      const sources = Array.from(scanForm.querySelectorAll('input[name="source"]:checked')).map(
        (input) => input.value
      );
      const mode = event.submitter && event.submitter.value === "backfill" ? "backfill" : "incremental";
      const projectId = scanForm.dataset.projectId ? Number(scanForm.dataset.projectId) : null;
      scanStatus.classList.remove("error", "warning");
      if (!query) {
        scanStatus.textContent = "Enter a keyword.";
        scanStatus.classList.add("error");
        scanForm.elements.query.focus();
        return;
      }
      if (!sources.length) {
        scanStatus.textContent = "Select at least one source.";
        scanStatus.classList.add("error");
        return;
      }

      scanButtons.forEach((button) => { button.disabled = true; });
      scanForm.setAttribute("aria-busy", "true");
      scanStatus.textContent = mode === "backfill" ? "Fetching older pages…" : "Scanning latest mentions…";
      try {
        const response = await fetch("/api/track", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Harken-CSRF": scanForm.dataset.csrf,
          },
          body: JSON.stringify({ query, sources, mode, pages: 3, project_id: projectId }),
        });
        const body = await response.json();
        if (!response.ok) {
          const detail = typeof body.detail === "string" ? body.detail : `HTTP ${response.status}`;
          throw new Error(detail);
        }
        const failures = Object.keys(body.errors || {});
        const successCount = sources.length - failures.length;
        if (successCount < 1) {
          scanStatus.textContent = failures.map((name) => `${name}: ${body.errors[name]}`).join(" · ");
          scanStatus.classList.add("error");
          return;
        }
        const suffix = failures.length
          ? ` · ${failures.length} source warning${failures.length === 1 ? "" : "s"}`
          : "";
        scanStatus.classList.toggle("warning", failures.length > 0);
        scanStatus.textContent = `${body.new} new from ${body.fetched} fetched${suffix}`;
        window.setTimeout(() => {
          const params = new URLSearchParams({ q: query });
          if (projectId) params.set("p", String(projectId));
          window.location.assign("/?" + params.toString());
        }, 350);
      } catch (error) {
        scanStatus.textContent = error.message || "Scan failed.";
        scanStatus.classList.add("error");
      } finally {
        scanButtons.forEach((button) => { button.disabled = false; });
        scanForm.removeAttribute("aria-busy");
      }
    });
  }

  const projectPanel = document.querySelector(".project-panel");
  if (projectPanel) {
    const projectStatus = document.getElementById("project-status");
    const projectDeleteDialog = document.getElementById("project-delete-dialog");
    const csrf = projectPanel.dataset.csrf;

    function setProjectStatus(message, kind = "") {
      if (!projectStatus) return;
      projectStatus.classList.remove("error", "warning");
      if (kind) projectStatus.classList.add(kind);
      projectStatus.textContent = message;
    }

    async function projectRequest(url, method, body) {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", "X-Harken-CSRF": csrf },
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || `HTTP ${response.status}`);
      return payload;
    }

    const createForm = document.getElementById("project-create-form");
    createForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = createForm.elements.name.value.trim();
      if (!name) return;
      try {
        const project = await projectRequest("/api/projects", "POST", { name });
        window.location.assign("/?p=" + encodeURIComponent(project.id));
      } catch (error) {
        setProjectStatus(error.message || "Could not create project.", "error");
      }
    });

    const addForm = document.getElementById("project-add-form");
    addForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const projectId = addForm.dataset.projectId;
      const query = addForm.elements.query.value;
      try {
        await projectRequest(`/api/projects/${projectId}/queries`, "POST", { query });
        window.location.assign("/?p=" + encodeURIComponent(projectId));
      } catch (error) {
        setProjectStatus(error.message || "Could not add keyword.", "error");
      }
    });

    projectPanel.addEventListener("click", async (event) => {
      const confirmProjectDelete = event.target.closest("[data-confirm-project-delete]");
      if (confirmProjectDelete) {
        confirmProjectDelete.disabled = true;
        try {
          await projectRequest(`/api/projects/${confirmProjectDelete.dataset.confirmProjectDelete}`, "DELETE");
          window.location.assign("/");
        } catch (error) {
          projectDeleteDialog?.close();
          setProjectStatus(error.message || "Could not delete project.", "error");
          confirmProjectDelete.disabled = false;
        }
        return;
      }
      const remove = event.target.closest("[data-project-remove]");
      const removeProjectId = projectPanel.dataset.projectId;
      if (remove && removeProjectId) {
        try {
          await projectRequest(`/api/projects/${removeProjectId}/queries`, "DELETE", {
            query: remove.dataset.projectRemove,
          });
          window.location.assign("/?p=" + encodeURIComponent(removeProjectId));
        } catch (error) {
          setProjectStatus(error.message || "Could not remove keyword.", "error");
        }
        return;
      }
      const removeProject = event.target.closest("[data-project-delete]");
      if (!removeProject) return;
      projectDeleteDialog?.showModal();
    });
  }

  const filters = document.getElementById("filters");
  const feed = document.getElementById("feed");

  // DEBUG: DataTables initialization diagnostics
  console.log("jQuery:", typeof window.jQuery);

  console.log(
    "DataTables:",
    typeof window.jQuery?.fn?.DataTable
  );

  console.log(
    "Mentions table:",
    document.querySelector("#mentions-table")
  );

  console.log(
    "DataTables initialized:",
    window.jQuery?.fn?.DataTable?.isDataTable("#mentions-table")
  );

  if (!filters || !feed || !window.jQuery || !window.jQuery.fn.DataTable) return;
  const query = filters.dataset.query, projectId = filters.dataset.projectId;
  const state = { sentiment: "", source: "" };
  const status = document.getElementById("feed-status");
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function card(m) {
    const sentiment = m.sentiment || "neutral";
    const parts = [`<article class="mention ${esc(sentiment)}"><span class="rail" aria-hidden="true"></span><div class="m-top">`,
    `<span class="m-src"><i class="srcbadge" style="--c: ${esc(m.source_color)}">${esc(m.source_glyph)}</i>${esc(m.source_label)}</span>`];
    if (m.author) parts.push(`<span class="m-author">${esc(m.author)}</span>`);
    parts.push(`<span class="m-time mono">${esc(m.reltime)}</span>`);
    if (m.score != null) parts.push(`<span class="m-score mono">▲ ${esc(m.score)}</span>`);
    parts.push(`<span class="m-spacer"></span><span class="tag ${esc(sentiment)}">${esc(sentiment)}</span>`);
    if (projectId && !query && m.query) parts.push(`<span class="tag theme">${esc(m.query)}</span>`);
    if (m.theme) parts.push(`<span class="tag theme">${esc(m.theme)}</span>`);
    parts.push(`</div>`);
    if (m.title) parts.push(`<div class="m-title">${esc(m.title)}</div>`);
    if (m.text) parts.push(`<div class="m-text">${esc(m.text.slice(0, 300))}</div>`);
    if (m.url) parts.push(`<a class="m-link" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">view source ↗</a>`);
    parts.push(`</article>`); return parts.join("");
  }
  const table = window.jQuery(feed).DataTable({
    processing: true, serverSide: true, pageLength: 25,
    lengthMenu: [[10, 25, 50, 100], [10, 25, 50, 100]],
    searching: true, ordering: false, info: true, autoWidth: false,
    ajax: {
      url: "/api/mentions",
      data: function (params) {
        if (query) params.q = query; else if (projectId) params.p = projectId;
        if (state.sentiment) params.sentiment = state.sentiment;
        if (state.source) params.source = state.source;
        params.search = params.search && params.search.value ? params.search.value : "";
      },
      dataSrc: function (json) {
        if (status) { status.textContent = `Showing ${json.recordsFiltered} of ${json.recordsTotal} mentions.`; status.classList.remove("error"); }
        return json.data || [];
      },
      error: function () {
        if (status) { status.textContent = "Could not load mentions. Check server logs."; status.classList.add("error"); }
      }
    },
    columns: [{
      data: null, title: "Mentions", orderable: false,
      render: function (data, type, row) { return type === "display" ? card(row) : ""; }
    }],
    language: {
      processing: "Loading mentions…", emptyTable: "No mentions found for this keyword or project.",
      zeroRecords: "No matching mentions found."
    }
  });
  filters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-filter]"); if (!button) return;
    const filter = button.dataset.filter; state[filter] = button.dataset.value;
    filters.querySelectorAll(`button[data-filter="${filter}"]`).forEach((item) => {
      const active = item === button; item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", active ? "true" : "false");
    });
    table.ajax.reload(null, true);
  });
})();
