import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import { formatSize } from "../components/FileRow";
import { yearName } from "../components/YearPicker";
import { API_URL, syncNow } from "../db/sync";
import { removeLocalMaterial } from "../db/localDb";

// Reads the response body as JSON, or returns null if it is not JSON (for example a 404 page)
async function readJson(response) {
  try {
    return await response.json();
  } catch (parseError) {
    return null;
  }
}

function errorText(data, fallback) {
  return data && data.error ? data.error : fallback;
}

// Remembers the last loaded admin data, so coming back from View shows it right away
let cachedOverview = null;
let cachedAdminKey = "";
let cachedTab = "pending";

function AdminApprovals() {
  const [adminKey, setAdminKey] = useState(localStorage.getItem("scientia-admin-key") || "");
  const [typedKey, setTypedKey] = useState("");
  const savedOverview = cachedOverview && cachedAdminKey === adminKey ? cachedOverview : null;
  const [pending, setPending] = useState(savedOverview ? savedOverview.pending : []);
  const [reports, setReports] = useState(savedOverview ? savedOverview.reports : []);
  const [suggestions, setSuggestions] = useState(savedOverview ? savedOverview.suggestions : []);
  const [error, setError] = useState("");
  const [live, setLive] = useState(savedOverview && savedOverview.live ? savedOverview.live : []);
  const [tab, setTabState] = useState(cachedTab);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(!savedOverview);

  // Keeps the remembered admin data the same as what is shown on the page
  function updateCache(changes) {
    if (cachedOverview && cachedAdminKey === adminKey) {
      cachedOverview = { ...cachedOverview, ...changes };
    }
  }

  function setTab(nextTab) {
    cachedTab = nextTab;
    setTabState(nextTab);
  }

  // Loads pending uploads, live materials, reports and suggestions together in one request
  async function loadPending(key) {
    try {
      const headers = { "x-admin-key": key };
      const response = await fetch(API_URL + "/admin/overview", { headers: headers });
      if (response.status === 401) {
        localStorage.removeItem("scientia-admin-key");
        cachedOverview = null;
        setAdminKey("");
        setError("Wrong admin key.");
        return;
      }
      const data = await readJson(response);
      if (!response.ok || !data || !Array.isArray(data.pending)) {
        setPending([]);
        setReports([]);
        setSuggestions([]);
        setLive([]);
        setError(errorText(data, "Could not load the admin page."));
        return;
      }
      setPending(data.pending);
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      setLive(Array.isArray(data.live) ? data.live : []);
      cachedOverview = {
        pending: data.pending,
        live: Array.isArray(data.live) ? data.live : [],
        reports: Array.isArray(data.reports) ? data.reports : [],
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
      };
      cachedAdminKey = key;
      setError("");
    } catch (loadError) {
      setError("Could not reach the server.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (adminKey) loadPending(adminKey);
  }, [adminKey]);

  function handleLogin(event) {
    event.preventDefault();
    setError("");
    localStorage.setItem("scientia-admin-key", typedKey);
    setAdminKey(typedKey);
  }

  async function markSuggestionDone(id) {
    try {
      const response = await fetch(API_URL + "/admin/suggestions/" + id + "/done", {
        method: "POST",
        headers: { "x-admin-key": adminKey },
      });
      if (response.ok) {
        const updated = suggestions.map((item) => (item.id === id ? { ...item, status: "done" } : item));
        setSuggestions(updated);
        updateCache({ suggestions: updated });
      } else {
        setError("Could not mark this suggestion as done.");
      }
    } catch (doneError) {
      setError("Could not reach the server.");
    }
  }

  async function deleteSuggestion(id) {
    try {
      const response = await fetch(API_URL + "/admin/suggestions/" + id, {
        method: "DELETE",
        headers: { "x-admin-key": adminKey },
      });
      if (response.ok) {
        const updated = suggestions.filter((item) => item.id !== id);
        setSuggestions(updated);
        updateCache({ suggestions: updated });
      } else {
        setError("Could not delete this suggestion.");
      }
    } catch (deleteError) {
      setError("Could not reach the server.");
    }
  }

  // Deletes a material (and its file) after the admin confirms
  async function deleteMaterial(item) {
    const sure = window.confirm(
      "Delete " + item.code + " - " + item.title + "? This removes the file for everyone and cannot be undone."
    );
    if (!sure) return;
    try {
      const response = await fetch(API_URL + "/admin/materials/" + item.id, {
        method: "DELETE",
        headers: { "x-admin-key": adminKey },
      });
      if (response.ok) {
        const updatedPending = pending.filter((pendingItem) => pendingItem.id !== item.id);
        const updatedLive = live.filter((liveItem) => liveItem.id !== item.id);
        setPending(updatedPending);
        setLive(updatedLive);
        updateCache({ pending: updatedPending, live: updatedLive });
        await removeLocalMaterial(item.id);
        setError("");
      } else {
        setError("Could not delete this material.");
      }
    } catch (deleteError) {
      setError("Could not reach the server.");
    }
  }

  // Gets a pending file from the admin endpoint (the admin key is sent as a header, not in the link)
  async function getPendingFile(id) {
    const response = await fetch(API_URL + "/admin/files/" + id, {
      headers: { "x-admin-key": adminKey },
    });
    if (!response.ok) throw new Error("Could not get file");
    return await response.blob();
  }

  async function downloadFile(item) {
    try {
      const blob = await getPendingFile(item.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      // Use the real file extension (pptx, docx, png...), older materials are PDFs
      const ext = item.file_ext || (blob.type && blob.type.startsWith("image/") ? blob.type.slice(6) : "pdf");
      link.download = (item.code + " - " + item.title + "." + ext).replace(/[\\/:*?"<>|]/g, "_");
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (downloadError) {
      setError("Could not download this file.");
    }
  }

  async function decide(id, action) {
    const response = await fetch(API_URL + "/admin/materials/" + id + "/" + action, {
      method: "POST",
      headers: { "x-admin-key": adminKey },
    });
    if (response.ok) {
      const updated = pending.filter((item) => item.id !== id);
      setPending(updated);
      updateCache({ pending: updated });
      // An approved upload becomes live, so add it to the Live list and refresh the saved catalog
      const approvedItem = pending.find((item) => item.id === id);
      if (action === "approve" && approvedItem) {
        const updatedLive = [approvedItem].concat(live.filter((item) => item.id !== id));
        setLive(updatedLive);
        updateCache({ live: updatedLive });
        await syncNow();
      }
    } else {
      setError("Could not " + action + " this file.");
    }
  }

  const searchText = search.toLowerCase().replace(/\s/g, "");
  const visibleLive = live.filter((item) => {
    const code = String(item.code || "").toLowerCase().replace(/\s/g, "");
    const title = String(item.title || "").toLowerCase().replace(/\s/g, "");
    return code.includes(searchText) || title.includes(searchText);
  });

  if (!adminKey) {
    return (
      <div className="page">
        <TopBar back crumb="Admin" showUpload={false} />
        <form className="stack form" onSubmit={handleLogin}>
          <h1>Admin</h1>
          <label>
            Admin key
            <input type="password" value={typedKey} onChange={(event) => setTypedKey(event.target.value)} />
          </label>
          {error && <p className="muted small">{error}</p>}
          <button className="primary" type="submit">Open approvals</button>
        </form>
      </div>
    );
  }

  return (
    <div className="page">
      <TopBar back crumb="Admin" showUpload={false} />

      <div className="stack">
        <div>
          <h1>Admin</h1>
          <div className="sub">
            {loading ? "Loading..." : pending.length + " files waiting for your review"}
          </div>
        </div>
        {error && <p className="muted small">{error}</p>}

        <div className="tabs">
          <button className={tab === "pending" ? "active" : ""} onClick={() => setTab("pending")}>
            Pending ({pending.length})
          </button>
          <button className={tab === "live" ? "active" : ""} onClick={() => setTab("live")}>
            Live ({live.length})
          </button>
          <button className={tab === "suggestions" ? "active" : ""} onClick={() => setTab("suggestions")}>
            Suggestions
          </button>
        </div>

        {tab === "pending" && pending.length === 0 && (
          <p className="muted small">{loading ? "Loading..." : "No uploads waiting."}</p>
        )}
        {tab === "pending" && pending.map((item) => (
          <div key={item.id} className="approval">
            <Link to={"/read/" + item.id + "?admin=1"} className="approval-top">
              <div className="thumb"><span></span><span></span><span></span><span></span></div>
              <div className="ft">
                <div className="fn">{item.code}</div>
                <div className="fm">
                  {item.type}{item.exam_year ? " · " + item.exam_year : ""} · {item.university} · {item.programme_name} · {yearName(item.year_of_study)}
                </div>
                <div className="fm">{item.title} · {formatSize(item.file_size)}</div>
              </div>
            </Link>
            <div className="approval-buttons">
              <Link to={"/read/" + item.id + "?admin=1"} className="ghost small-btn">View</Link>
              <button className="ghost small-btn" onClick={() => downloadFile(item)}>Download</button>
              <button className="primary small-btn" onClick={() => decide(item.id, "approve")}>Approve</button>
              <button className="ghost small-btn" onClick={() => decide(item.id, "reject")}>Reject</button>
              <button className="ghost small-btn" onClick={() => deleteMaterial(item)}>Delete</button>
            </div>
          </div>
        ))}

        {tab === "live" && (
          <label className="search">
            <Icon name="search" size={20} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by course code or title"
            />
          </label>
        )}
        {tab === "live" && visibleLive.length === 0 && (
          <p className="muted small">{loading ? "Loading..." : "No live materials found."}</p>
        )}
        {tab === "live" && visibleLive.map((item) => (
          <div key={item.id} className="approval">
            <Link to={"/read/" + item.id + "?admin=1"} className="approval-top">
              <div className="thumb"><span></span><span></span><span></span><span></span></div>
              <div className="ft">
                <div className="fn">{item.code}</div>
                <div className="fm">
                  {item.type}{item.exam_year ? " · " + item.exam_year : ""} · {item.university} · {item.programme_name} · {yearName(item.year_of_study)}
                </div>
                <div className="fm">{item.title} · {formatSize(item.file_size)}</div>
              </div>
            </Link>
            <div className="approval-buttons">
              <Link to={"/read/" + item.id + "?admin=1"} className="ghost small-btn">View</Link>
              <button className="ghost small-btn" onClick={() => downloadFile(item)}>Download</button>
              <button className="ghost small-btn" onClick={() => deleteMaterial(item)}>Delete</button>
            </div>
          </div>
        ))}

        {tab === "pending" && (
        <>
        <div className="subh">Reports from students</div>
        {reports.length === 0 && <p className="muted small">{loading ? "Loading..." : "No reports."}</p>}
        {reports.map((report, index) => (
          <div key={index} className="grow">
            <span>File #{report.material_id}: {report.reason}</span>
            <span className="muted small">{report.created_at ? String(report.created_at).slice(0, 10) : ""}</span>
          </div>
        ))}

        </>
        )}

        {tab === "suggestions" && (
        <>
        <div className="subh">Suggestions</div>
        {suggestions.length === 0 && <p className="muted small">{loading ? "Loading..." : "No suggestions."}</p>}
        {suggestions.map((item) => (
          <div key={item.id} className={"approval" + (item.status === "done" ? " muted" : "")}>
            <div>
              <div>
                <span className="tag">{item.about}</span>
                <span className="tag">{item.action}</span>
                {item.university && <span className="tag">{item.university}</span>}
                <span className="status status-pending">{item.status}</span>
              </div>
              <div className="fm">{item.details}</div>
              <div className="fm">
                {item.contact ? item.contact + " · " : ""}{item.created_at ? String(item.created_at).slice(0, 10) : ""}
              </div>
            </div>
            {item.status !== "done" && (
              <button className="ghost small-btn" onClick={() => markSuggestionDone(item.id)}>Mark done</button>
            )}
            {item.status === "done" && (
              <button className="ghost small-btn" onClick={() => deleteSuggestion(item.id)}>Delete</button>
            )}
          </div>
        ))}
        </>
        )}
      </div>
    </div>
  );
}

export default AdminApprovals;
