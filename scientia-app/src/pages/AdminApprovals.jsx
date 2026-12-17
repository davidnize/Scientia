import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TopBar from "../components/TopBar";
import { formatSize } from "../components/FileRow";
import { yearName } from "../components/YearPicker";
import { API_URL } from "../db/sync";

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

function AdminApprovals() {
  const [adminKey, setAdminKey] = useState(localStorage.getItem("scientia-admin-key") || "");
  const [typedKey, setTypedKey] = useState("");
  const savedOverview = cachedOverview && cachedAdminKey === adminKey ? cachedOverview : null;
  const [pending, setPending] = useState(savedOverview ? savedOverview.pending : []);
  const [reports, setReports] = useState(savedOverview ? savedOverview.reports : []);
  const [suggestions, setSuggestions] = useState(savedOverview ? savedOverview.suggestions : []);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!savedOverview);

  // Keeps the remembered admin data the same as what is shown on the page
  function updateCache(changes) {
    if (cachedOverview && cachedAdminKey === adminKey) {
      cachedOverview = { ...cachedOverview, ...changes };
    }
  }

  // Loads pending uploads, reports and suggestions together in one request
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
        setError(errorText(data, "Could not load the admin page."));
        return;
      }
      setPending(data.pending);
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      cachedOverview = {
        pending: data.pending,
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
      link.download = (item.code + " - " + item.title + ".pdf").replace(/[\\/:*?"<>|]/g, "_");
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
    } else {
      setError("Could not " + action + " this file.");
    }
  }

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
          <h1>Pending approvals</h1>
          <div className="sub">
            {loading ? "Loading..." : pending.length + " files waiting for your review"}
          </div>
        </div>
        {error && <p className="muted small">{error}</p>}

        {pending.map((item) => (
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
            </div>
          </div>
        ))}

        <div className="subh">Reports from students</div>
        {reports.length === 0 && <p className="muted small">{loading ? "Loading..." : "No reports."}</p>}
        {reports.map((report, index) => (
          <div key={index} className="grow">
            <span>File #{report.material_id}: {report.reason}</span>
            <span className="muted small">{report.created_at ? String(report.created_at).slice(0, 10) : ""}</span>
          </div>
        ))}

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
      </div>
    </div>
  );
}

export default AdminApprovals;
