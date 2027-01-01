import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import { formatSize } from "../components/FileRow";
import { yearName } from "../components/YearPicker";
import {
  getUniversities, getUniversity, getSchools, getSchool, getProgrammesForSchool, getProgramme, getCourse, getCourseProgramme, getCourses,
} from "../db/localDb";
import { API_URL } from "../db/sync";

function getMyUploadIds() {
  const saved = localStorage.getItem("scientia-my-uploads");
  return saved ? JSON.parse(saved) : [];
}

function addMyUpload(id) {
  const ids = getMyUploadIds();
  ids.push(id);
  localStorage.setItem("scientia-my-uploads", JSON.stringify(ids));
}

// Files the upload accepts: PDFs, slides, Word, Excel, OpenDocument, text and photos
const allowedExtensions = ["pdf", "ppt", "pptx", "doc", "docx", "xls", "xlsx", "odp", "odt", "ods", "txt", "jpg", "jpeg", "png", "webp"];
const maxFileSize = 20 * 1024 * 1024;

function fileExtension(name) {
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
}

const statusNames = { pending: "Pending review", approved: "Approved", rejected: "Rejected" };

function Upload() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState("upload");

  const startCourse = getCourse(searchParams.get("course"));
  const startProgramme = startCourse ? getCourseProgramme(startCourse) : null;

  const universities = getUniversities();
  // Only pre-fill the levels the user was looking at; anything else starts empty
  const paramUniversity = getUniversity(searchParams.get("university"));
  const paramSchool = getSchool(searchParams.get("school"));
  const paramProgramme = getProgramme(searchParams.get("programme"));

  let startUniversity = "";
  let startSchool = "";
  let startProgrammeId = "";
  let startYear = "";

  if (paramUniversity) startUniversity = String(paramUniversity.id);
  if (paramSchool) {
    startUniversity = String(paramSchool.university_id);
    startSchool = String(paramSchool.id);
  }
  if (paramProgramme) {
    startUniversity = String(paramProgramme.university_id);
    startSchool = String(paramProgramme.school_id);
    startProgrammeId = String(paramProgramme.id);
    const paramYear = Number(searchParams.get("year"));
    if (paramYear >= 1 && paramYear <= paramProgramme.years) startYear = String(paramYear);
  }
  if (startProgramme) {
    startUniversity = String(startProgramme.university_id);
    startSchool = String(startProgramme.school_id);
    startProgrammeId = String(startProgramme.id);
    startYear = String(startCourse.year);
  }

  const [universityId, setUniversityId] = useState(startUniversity);
  const [schoolId, setSchoolId] = useState(startSchool);
  const [programmeId, setProgrammeId] = useState(startProgrammeId);
  const [studyYear, setStudyYear] = useState(startYear);
  const [courseCode, setCourseCode] = useState(startCourse ? startCourse.code : "");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [type, setType] = useState("exam");
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  const [myUploads, setMyUploads] = useState(
    JSON.parse(localStorage.getItem("scientia-my-uploads-cache") || "[]")
  );

  const schools = universityId ? getSchools(universityId) : [];
  const programmes = schoolId ? getProgrammesForSchool(schoolId) : [];
  const programme = programmeId ? getProgramme(programmeId) : null;
  const courses = programme ? getCourses(programmeId, studyYear) : [];

  const studyYears = [];
  if (programme) {
    for (let number = 1; number <= programme.years; number++) {
      studyYears.push(number);
    }
  }

  // When a parent is changed, the levels below it start empty again so the user picks them
  function chooseUniversity(value) {
    setUniversityId(value);
    setSchoolId("");
    setProgrammeId("");
    setStudyYear("");
  }

  function chooseSchool(value) {
    setSchoolId(value);
    setProgrammeId("");
    setStudyYear("");
  }

  function chooseProgramme(value) {
    setProgrammeId(value);
    setStudyYear("");
  }

  async function loadMyUploads() {
    const ids = getMyUploadIds();
    if (ids.length === 0) {
      // nothing saved on this device, so clear any old cached list
      setMyUploads([]);
      localStorage.removeItem("scientia-my-uploads-cache");
      return;
    }
    if (!navigator.onLine) return;
    try {
      const response = await fetch(API_URL + "/uploads/status?ids=" + ids.join(","));
      const data = await response.json();
      if (!response.ok || !Array.isArray(data)) return;
      // Forget saved ids the server no longer has (for example uploads deleted by the admin)
      const liveIds = data.map((item) => item.id);
      const keptIds = ids.filter((id) => liveIds.includes(Number(id)));
      localStorage.setItem("scientia-my-uploads", JSON.stringify(keptIds));
      setMyUploads(data);
      localStorage.setItem("scientia-my-uploads-cache", JSON.stringify(data));
    } catch (error) {
      console.log("Could not load My uploads", error);
    }
  }

  useEffect(() => {
    loadMyUploads();
  }, []);

  function chooseFiles(event) {
    const chosen = Array.from(event.target.files);
    const good = chosen.filter((file) => allowedExtensions.includes(fileExtension(file.name)) && file.size <= maxFileSize);
    if (good.length < chosen.length) {
      setMessage("Only PDF, slides, Word, Excel, text and image files up to 20 MB can be uploaded.");
    } else {
      setMessage("");
    }
    setFiles(files.concat(good));
  }

  function removeFile(index) {
    setFiles(files.filter((file, i) => i !== index));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!navigator.onLine) {
      setMessage("You're offline. Connect to the internet to upload.");
      return;
    }
    if (universityId === "" || schoolId === "" || programmeId === "" || studyYear === "" || courseCode.trim() === "" || files.length === 0) {
      setMessage("Choose a university, school, programme, year of study, course code and at least one file.");
      return;
    }

    setSending(true);
    setMessage("");
    let sent = 0;

    for (const file of files) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("university_id", universityId);
      formData.append("school_id", schoolId);
      formData.append("programme_id", programmeId);
      formData.append("year_of_study", studyYear);
      formData.append("course_code", courseCode);
      formData.append("exam_year", year);
      formData.append("type", type);

      try {
        const response = await fetch(API_URL + "/uploads", { method: "POST", body: formData });
        const data = await response.json();
        if (!response.ok) {
          setMessage(data.error || "Upload failed");
          break;
        }
        addMyUpload(data.id);
        sent = sent + 1;
      } catch (error) {
        setMessage("Upload failed. Check your internet and try again.");
        break;
      }
    }

    setSending(false);
    if (sent > 0) {
      setFiles(files.slice(sent));
      setMessage(sent + " file(s) sent. You'll see them in My uploads.");
      loadMyUploads();
    }
  }

  return (
    <div className="page">
      <TopBar back crumb="Upload" showUpload={false} />

      <div className="stack">
        <h1>Upload files</h1>

        <div className="tabs">
          <button className={tab === "upload" ? "active" : ""} onClick={() => setTab("upload")}>Upload</button>
          <button className={tab === "mine" ? "active" : ""} onClick={() => setTab("mine")}>
            My uploads {myUploads.length > 0 && <span className="count">{myUploads.length}</span>}
          </button>
        </div>

        {tab === "upload" && (
          <form className="form" onSubmit={handleSubmit}>
            <div className="notice"><Icon name="check" size={16} /> Reviewed before it goes live</div>

            <label>
              University
              <select value={universityId} onChange={(event) => chooseUniversity(event.target.value)}>
                <option value="">Select university</option>
                {universities.map((university) => (
                  <option key={university.id} value={university.id}>{university.short_name}</option>
                ))}
              </select>
            </label>

            <label>
              School
              <select value={schoolId} onChange={(event) => chooseSchool(event.target.value)}>
                <option value="">{universityId === "" ? "Select university first" : "Select school"}</option>
                {schools.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>

            <label>
              Programme
              <select value={programmeId} onChange={(event) => chooseProgramme(event.target.value)}>
                <option value="">{schoolId === "" ? "Select school first" : "Select programme"}</option>
                {programmes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>

            <div className="row2">
              <label>
                Year of study
                <select value={studyYear} onChange={(event) => setStudyYear(event.target.value)}>
                  <option value="">{programme ? "Select year" : "Select programme first"}</option>
                  {studyYears.map((number) => (
                    <option key={number} value={number}>{yearName(number)}</option>
                  ))}
                </select>
              </label>
              <label>
                Course code
                <input list="course-codes" value={courseCode} placeholder="e.g. MAT 1100"
                  onChange={(event) => setCourseCode(event.target.value)} />
                <datalist id="course-codes">
                  {courses.map((course) => <option key={course.id} value={course.code}>{course.name}</option>)}
                </datalist>
              </label>
            </div>

            <div className="row2">
              <label>
                Exam year
                <input type="number" min="1990" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
              </label>
              <label>
                Type
                <select value={type} onChange={(event) => setType(event.target.value)}>
                  <option value="exam">Exam</option>
                  <option value="test">Test</option>
                  <option value="quiz">Quiz</option>
                  <option value="assignment">Assignment</option>
                  <option value="tutorial">Tutorial</option>
                  <option value="notes">Notes</option>
                </select>
              </label>
            </div>

            <label className="drop">
              <Icon name="upload" />
              <b>Choose files</b>
              <span className="muted small">PDF, PPTX, DOCX, images and more · up to 20 MB each · you can pick several</span>
              <input type="file" accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.odp,.odt,.ods,.txt,.jpg,.jpeg,.png,.webp" multiple onChange={chooseFiles} hidden />
            </label>

            {files.map((file, index) => (
              <div key={index} className="picked">
                <div>
                  <div className="fn small">{file.name}</div>
                  <div className="fm">{fileExtension(file.name).toUpperCase()} · {formatSize(file.size)}</div>
                </div>
                <button type="button" className="icon-btn" onClick={() => removeFile(index)} aria-label="Remove">
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}

            {message && <p className="muted small">{message}</p>}

            <button className="primary" type="submit" disabled={sending}>
              {sending ? "Sending..." : "Submit " + files.length + " file" + (files.length === 1 ? "" : "s") + " for review"}
            </button>
          </form>
        )}

        {tab === "mine" && (
          <div className="list">
            {myUploads.length === 0 && <p className="muted">You haven't uploaded anything yet.</p>}
            {myUploads.map((item) => (
              <div key={item.id} className="file tall">
                <div className="thumb"><span></span><span></span><span></span><span></span></div>
                <div className="ft">
                  <div className="fn">{item.code} · {item.title}</div>
                  <div className="fm">{item.type}{item.exam_year ? " · " + item.exam_year : ""}</div>
                  <span className={"status status-" + item.status}>{statusNames[item.status]}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default Upload;
