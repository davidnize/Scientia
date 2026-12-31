import { useState, useRef, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { getNewMaterials, clearNewMaterials, getCourse, getMaterial, getSchool, getProgramme } from "../db/localDb";
import ThemeSwitcher from "./ThemeSwitcher";
import { API_URL } from "../db/sync";

const iconPaths = {
  book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22.5zM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5a2.5 2.5 0 0 1 2.5 2.5z",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 6l6 6-6 6",
  upload: "M12 15V4M7 9l5-5 5 5M5 15v4h14v-4",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM16.5 16.5L21 21",
  history: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4l3 2",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  check: "M5 12l5 5 9-10",
  close: "M6 6l12 12M18 6L6 18",
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 14h8l1-14",
  bulb: "M9 18h6M10 21.5h4M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.6.5.8 1.1.8 1.7v1h6v-1c0-.6.2-1.2.8-1.7A6.5 6.5 0 0 0 12 2.5z",
  plus: "M12 5v14M5 12h12",
  minus: "M5 12h14",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
  palette: "M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-1.2-1-1.5-1-2.5 0-.8.7-1.5 1.5-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8.5-9-8.5z",
  expand: "M9 3H3v6M15 3h6v6M9 21H3v-6M21 15v6h-6",
};

export function Icon({ name, size = 22 }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[name]} />
    </svg>
  );
}

// Works out the Upload link for the page the user is on, so the Upload form
// can pre-fill the university, school, programme and year they are looking at
function getUploadLink(pathname) {
  const uniMatch = pathname.match(/^\/uni\/([^/]+)/);
  if (uniMatch) return "/upload?university=" + uniMatch[1];

  const schoolMatch = pathname.match(/^\/school\/([^/]+)/);
  if (schoolMatch) {
    const school = getSchool(schoolMatch[1]);
    if (school) return "/upload?university=" + school.university_id + "&school=" + school.id;
  }

  const programmeMatch = pathname.match(/^\/programme\/([^/]+)(?:\/y\/([^/]+))?/);
  if (programmeMatch) {
    const programme = getProgramme(programmeMatch[1]);
    if (programme) {
      let link = "/upload?university=" + programme.university_id + "&school=" + programme.school_id + "&programme=" + programme.id;
      if (programmeMatch[2]) link += "&year=" + programmeMatch[2];
      return link;
    }
  }

  const courseMatch = pathname.match(/^\/course\/([^/]+)/);
  if (courseMatch) return "/upload?course=" + courseMatch[1];

  const readMatch = pathname.match(/^\/read\/([^/]+)/);
  if (readMatch) {
    const material = getMaterial(readMatch[1]);
    if (material) return "/upload?course=" + material.course_id;
  }

  // Home and other pages open the Upload form with nothing pre-filled
  return "/upload";
}

function TopBar({ back, crumb, showUpload = true, right }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [bellOpen, setBellOpen] = useState(false);
  const holdTimer = useRef(null);
  const holdDone = useRef(false);
  const newMaterials = getNewMaterials();
  const isAdminPage = location.pathname === "/admin-approvals";
  const adminKey = localStorage.getItem("scientia-admin-key") || "";
  const [pendingUploads, setPendingUploads] = useState([]);
  const [suggestions, setSuggestions] = useState([]);

  // Admin notifications (pending uploads and suggestions) are only loaded on the admin page
  useEffect(() => {
    if (!adminKey || !isAdminPage) return;

    async function loadAdminNotifications() {
      const headers = { "x-admin-key": adminKey };
      try {
        // One request gets both the pending uploads and the suggestions
        const overviewResponse = await fetch(API_URL + "/admin/overview", { headers: headers });
        const overviewData = await overviewResponse.json();
        if (overviewResponse.ok && overviewData && Array.isArray(overviewData.pending)) {
          setPendingUploads(overviewData.pending);
          if (Array.isArray(overviewData.suggestions)) setSuggestions(overviewData.suggestions);
        }
      } catch (loadError) {
        // keep the bell empty if the server cannot be reached
      }
    }

    loadAdminNotifications();
  }, [adminKey, isAdminPage]);

  // Done suggestions stay on the admin page so they can be deleted, but they don't count as notifications
  const openSuggestions = suggestions.filter((item) => item.status !== "done");
  const notificationCount = pendingUploads.length + openSuggestions.length;

  function startHold() {
    holdDone.current = false;
    holdTimer.current = setTimeout(() => {
      holdDone.current = true;
      navigate("/admin-approvals");
    }, 3000);
  }

  function stopHold() {
    clearTimeout(holdTimer.current);
  }

  function brandClick(event) {
    // if the logo was held for 3 seconds, don't go back home after the hold
    if (holdDone.current) {
      event.preventDefault();
      holdDone.current = false;
    }
  }

  // Closing the list by moving the mouse away only hides it, so new papers stay unread
  function closeBell() {
    setBellOpen(false);
  }

  // The new papers are marked as seen when the user closes the list with a click or opens one of them
  function closeBellAndClear() {
    setBellOpen(false);
    if (!isAdminPage) clearNewMaterials();
  }

  return (
    <header className="bar">
      {back ? (
        <>
          <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Back" data-tip="Back">
            <Icon name="back" />
          </button>
          <span className="crumb">{crumb}</span>
        </>
      ) : (
        <Link to="/" className="brand" onClick={brandClick}
          onMouseDown={startHold} onMouseUp={stopHold} onMouseLeave={stopHold}
          onTouchStart={startHold} onTouchEnd={stopHold}
          onContextMenu={(event) => event.preventDefault()}>
          <span className="mark">
            <svg viewBox="0 0 100 100" width="28" height="28" aria-hidden="true">
              <path d="M47.5 27 C40 20.5 29 17.5 15 19 C11.8 19.3 9.5 21.8 9.5 25 L9.5 68 C9.5 71.5 12.2 74 15.6 73.6 C28 72.2 39.5 75.5 47.5 83 Z" />
              <path d="M52.5 27 C60 20.5 71 17.5 85 19 C88.2 19.3 90.5 21.8 90.5 25 L90.5 68 C90.5 71.5 87.8 74 84.4 73.6 C72 72.2 60.5 75.5 52.5 83 Z" />
            </svg>
          </span>
          <b>Scientia</b>
        </Link>
      )}

      <div className="bar-right">
        {right}
        {location.pathname !== "/admin-approvals" && (
          <Link to="/suggest" className={"icon-btn suggest-btn" + (location.pathname === "/suggest" ? " active" : "")}
            aria-label="Suggest a change" data-tip="Suggest a change">
            <Icon name="bulb" />
          </Link>
        )}
        {showUpload && (
          <Link to={getUploadLink(location.pathname)} className="icon-btn" aria-label="Upload" data-tip="Upload">
            <Icon name="upload" />
          </Link>
        )}
        {!isAdminPage && (
          <div className="bell-wrap" onMouseEnter={() => setBellOpen(true)} onMouseLeave={closeBell}>
            <button className="icon-btn bell" data-tip="Notifications" onClick={() => (bellOpen ? closeBellAndClear() : setBellOpen(true))} aria-label="New papers">
              <Icon name="bell" />
              {newMaterials.length > 0 && <span className="nbadge">{newMaterials.length}</span>}
            </button>
            {bellOpen && (
              <div className="popover bell-pop">
                <div className="pop-title">New papers</div>
                {newMaterials.length === 0 && <p className="muted small">Nothing new yet.</p>}
                {newMaterials.map((material) => {
                  const course = getCourse(material.course_id);
                  return (
                    <Link key={material.id} to={"/course/" + material.course_id} className="pop-row" onClick={closeBellAndClear}>
                      <b>{course ? course.code : ""}</b> {material.title}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {isAdminPage && adminKey && (
          <div className="bell-wrap" onMouseEnter={() => setBellOpen(true)} onMouseLeave={closeBell}>
            <button className="icon-btn bell" data-tip="Notifications" onClick={() => setBellOpen(!bellOpen)} aria-label="Admin notifications">
              <Icon name="bell" />
              {notificationCount > 0 && <span className="nbadge">{notificationCount}</span>}
            </button>
            {bellOpen && (
              <div className="popover bell-pop admin-bell-pop">
                <div className="pop-title">Pending uploads ({pendingUploads.length})</div>
                {pendingUploads.length === 0 && <p className="muted small">No uploads waiting.</p>}
                {pendingUploads.map((item) => (
                  <div key={"upload-" + item.id} className="pop-row">
                    <b>{item.code}</b>
                    <span className="fm">{item.title}</span>
                  </div>
                ))}

                <div className="pop-title">Suggestions ({openSuggestions.length})</div>
                {openSuggestions.length === 0 && <p className="muted small">No suggestions.</p>}
                {openSuggestions.map((item) => (
                  <div key={"suggestion-" + item.id} className="pop-row">
                    <b>{item.action} {item.about}{item.university ? " · " + item.university : ""}</b>
                    <span className="fm">{item.details}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <ThemeSwitcher />
      </div>
    </header>
  );
}

export default TopBar;
