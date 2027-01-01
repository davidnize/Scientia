import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import FileRow, { formatSize } from "../components/FileRow";
import { getCourse, getCourseUniversity, getCourseProgramme, getMaterials } from "../db/localDb";
import { syncNow, API_URL } from "../db/sync";
import { isSaved, saveFile } from "../storage/offlineFiles";

const filters = [
  { id: "all", name: "All" },
  { id: "exam", name: "Exams" },
  { id: "test", name: "Tests" },
  { id: "quiz", name: "Quizzes" },
  { id: "tutorial", name: "Tutorials" },
  { id: "notes", name: "Notes" },
  { id: "memo", name: "Memos" },
];

function Course() {
  const { courseId } = useParams();
  const [type, setType] = useState("all");
  const [year, setYear] = useState("all");
  const [syncTick, setSyncTick] = useState(0);
  const [saveProgress, setSaveProgress] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [savedTick, setSavedTick] = useState(0);

  // Checks the server for newly approved (or deleted) papers when the course is opened
  useEffect(() => {
    syncNow().then((changed) => {
      if (changed) setSyncTick((tick) => tick + 1);
    });
  }, [courseId]);

  const course = getCourse(courseId);
  if (!course) {
    return (
      <div className="page">
        <TopBar back crumb="" />
        <div className="stack"><p className="muted">Course not found.</p></div>
      </div>
    );
  }

  const university = getCourseUniversity(course);
  const programme = getCourseProgramme(course);
  const crumb = (university ? university.short_name : "") + (programme ? " · " + programme.name : "");

  const allMaterials = getMaterials(courseId).sort((a, b) => (b.exam_year || 0) - (a.exam_year || 0));

  const years = [];
  for (const material of allMaterials) {
    if (material.exam_year && !years.includes(material.exam_year)) years.push(material.exam_year);
  }

  let shown = allMaterials;
  if (year !== "all") shown = shown.filter((material) => material.exam_year === Number(year));
  if (type !== "all") shown = shown.filter((material) => material.type === type);

  function memoFor(exam) {
    return shown.find((material) => material.type === "memo" && material.exam_year === exam.exam_year);
  }
  let mainList = shown;
  if (type === "all") {
    mainList = shown.filter((material) => {
      if (material.type !== "memo") return true;
      const hasExam = shown.some((item) => item.type === "exam" && item.exam_year === material.exam_year);
      return !hasExam;
    });
  }

  // Papers of this course that are not saved offline yet (savedTick makes this re-check after saving)
  const unsaved = allMaterials.filter((material) => !isSaved(material.id));
  let unsavedBytes = 0;
  let unsavedWithSize = 0;
  for (const material of unsaved) {
    if (Number(material.file_size)) {
      unsavedBytes += Number(material.file_size) || 0;
      unsavedWithSize++;
    }
  }

  let saveAllText = "Save all " + unsaved.length;
  if (unsavedWithSize > 0) saveAllText = saveAllText + " · " + formatSize(unsavedBytes);
  if (unsaved.length < allMaterials.length) saveAllText = "Save remaining " + unsaved.length + (unsavedWithSize > 0 ? " · " + formatSize(unsavedBytes) : "");
  if (unsaved.length === 0) saveAllText = "All saved";
  if (saveProgress) saveAllText = saveProgress;

  // Saves the unsaved papers one by one, a failed paper is skipped so the others still save
  async function handleSaveAll() {
    if (saveProgress || unsaved.length === 0) return;
    if (!navigator.onLine) {
      setSaveMessage("You're offline. Try again when you have internet.");
      setTimeout(() => setSaveMessage(""), 4000);
      return;
    }
    setSaveMessage("");
    const toSave = unsaved;
    let failed = 0;
    for (let i = 0; i < toSave.length; i++) {
      setSaveProgress("Saving " + (i + 1) + "/" + toSave.length + "…");
      try {
        const response = await fetch(API_URL + "/files/" + toSave[i].id);
        if (!response.ok) throw new Error("Download failed");
        const blob = await response.blob();
        await saveFile(toSave[i].id, blob);
      } catch (error) {
        failed++;
      }
    }
    setSaveProgress("");
    setSavedTick((tick) => tick + 1);
    if (failed > 0) setSaveMessage("Could not save " + failed + (failed === 1 ? " paper" : " papers") + ". Tap again to retry.");
    else setSaveMessage("Saved for offline use.");
    // The small message above the button disappears by itself
    setTimeout(() => setSaveMessage(""), 4000);
  }

  return (
    <div className={"page" + (allMaterials.length > 0 ? " has-fab" : "")}>
      <TopBar back crumb={crumb} />

      <div className="stack">
        <div className="course-head">
          <div>
            <h1>{course.code}</h1>
            <div className="sub">
              {allMaterials.length} files · Newest first
            </div>
            <div className="muted small">{course.name}</div>
          </div>
          <Link to={"/upload?course=" + course.id} className="pill-btn">
            <Icon name="upload" size={18} /> Upload a paper
          </Link>
        </div>

        <div className="chips">
          {filters.map((filter) => (
            <button key={filter.id} className={"chip" + (type === filter.id ? " active" : "")}
              onClick={() => setType(filter.id)}>
              {filter.name}
            </button>
          ))}
          {years.length > 0 && (
            <select className="chip" value={year} onChange={(event) => setYear(event.target.value)}>
              <option value="all">All years</option>
              {years.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          )}
        </div>

        {allMaterials.length === 0 && (
          <div className="empty">
            <span className="empty-ic"><Icon name="file" size={26} /></span>
            <b>No papers yet</b>
            <p className="muted small">Be the first to share a past paper, test or memo for {course.code}.</p>
            <Link to={"/upload?course=" + course.id} className="primary small-btn">
              <Icon name="upload" size={16} /> Upload one
            </Link>
          </div>
        )}

        {allMaterials.length > 0 && mainList.length === 0 && (
          <p className="muted">No files match this filter.</p>
        )}

        {mainList.map((material) => {
          const memo = type === "all" && material.type === "exam" ? memoFor(material) : null;
          return (
            <div key={material.id + "-" + savedTick}>
              <FileRow material={material} />
              {memo && <FileRow material={memo} nested />}
            </div>
          );
        })}
      </div>

      {/* Floating Save all button at the bottom-right corner */}
      {allMaterials.length > 0 && (
        <div className="fab-wrap">
          {saveMessage && <div className="fab-msg">{saveMessage}</div>}
          <button className="fab" onClick={handleSaveAll}
            disabled={unsaved.length === 0 || saveProgress !== ""}>
            <Icon name={unsaved.length === 0 ? "check" : "download"} size={18} /> {saveAllText}
          </button>
        </div>
      )}
    </div>
  );
}

export default Course;
