import { useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getNewMaterials, clearNewMaterials, getCourse } from "../db/localDb";
import ThemeSwitcher from "./ThemeSwitcher";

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
  palette: "M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.5 0-1.2-1-1.5-1-2.5 0-.8.7-1.5 1.5-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8.5-9-8.5z",
};

export function Icon({ name, size = 22 }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[name]} />
    </svg>
  );
}

function TopBar({ back, crumb, showUpload = true, right }) {
  const navigate = useNavigate();
  const [bellOpen, setBellOpen] = useState(false);
  const newMaterials = getNewMaterials();
  const holdTimer = useRef(null);
  const holdDone = useRef(false);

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

  function closeBell() {
    setBellOpen(false);
    clearNewMaterials();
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
          <span className="mark"><Icon name="book" size={18} /></span>
          <b>Scientia</b>
        </Link>
      )}

      <div className="bar-right">
        {right}
        {showUpload && (
          <Link to="/upload" className="icon-btn" aria-label="Upload" data-tip="Upload">
            <Icon name="upload" />
          </Link>
        )}
        <div className="bell-wrap" onMouseEnter={() => setBellOpen(true)} onMouseLeave={closeBell}>
          <button className="icon-btn bell" data-tip="Notifications" onClick={() => (bellOpen ? closeBell() : setBellOpen(true))} aria-label="New papers">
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
                  <Link key={material.id} to={"/course/" + material.course_id} className="pop-row" onClick={closeBell}>
                    <b>{course ? course.code : ""}</b> {material.title}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        <ThemeSwitcher />
      </div>
    </header>
  );
}

export default TopBar;
