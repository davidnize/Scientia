import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import { formatSize } from "../components/FileRow";
import { yearName } from "../components/YearPicker";
import {
  getUniversities, getSchools, getProgrammesForSchool, getProgramme, getCourse, getCourseProgramme, getCourses,
  getOtherProgrammesWithCourse,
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

const statusNames = { pending: "Pending review", approved: "Approved", rejected: "Rejected" };

function Upload() {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState("upload");

  const startCourse = getCourse(searchParams.get("course"));
  const startProgramme = startCourse ? getCourseProgramme(startCourse) : null;

  const universities = getUniversities();
  const [universityId, setUniversityId] = useState(
    startProgramme ? String(startProgramme.university_id) : universities.length > 0 ? String(universities[0].id) : ""
  );
  const [schoolId, setSchoolId] = useState(startProgramme && startProgramme.school_id ? String(startProgramme.school_id) : "");
  const [programmeId, setProgrammeId] = useState(startProgramme ? String(startProgramme.id) : "");
  const [studyYear, setStudyYear] = useState(startProgramme ? String(startCourse.year) : "1");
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
  const otherProgrammes = universityId && courseCode.trim() !== ""
    ? getOtherProgrammesWithCourse(universityId, courseCode, programmeId)
    : [];

  const studyYears = [];
  if (programme) {
    for (let number = 1; number <= programme.years; number++) {
      studyYears.push(number);
    }
  }

  function chooseUniversity(value) {
    setUniversityId(value);
    setSchoolId("");
    setProgrammeId("");
    setStudyYear("1");
  }

  function chooseSchool(value) {
    setSchoolId(value);
    setProgrammeId("");
    setStudyYear("1");
  }

  function chooseProgramme(value) {
    setProgrammeId(value);
    setStudyYear("1");
  }

  async function loadMyUploads() {
    const ids = getMyUploadIds();
    if (ids.length === 0 || !navigator.onLine) return;
    try {
      const response = await fetch(API_URL + "/uploads/status?ids=" + ids.join(","));
      const data = await response.json();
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
    const good = chosen.filter((file) => file.type === "application/pdf" && file.size <= 10 * 1024 * 1024);
    if (good.length < chosen.length) {
      setMessage("Only PDF files up to 10 MB can be uploaded.");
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
    if (files.length === 0 || schoolId === "" || programmeId === "" || courseCode === "") {
      setMessage("Choose a school, programme, year of study, course code and at least one PDF.");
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
            My uploads <span className="count">{getMyUploadIds().length}</span>
          </button>
        </div>

        {tab === "upload" && (
          <form className="form" onSubmit={handleSubmit}>
            <div className="notice"><Icon name="check" size={16} /> Reviewed before it goes live</div>

            <label>
              University
              <select value={universityId} onChange={(event) => chooseUniversity(event.target.value)}>
                {universities.map((university) => (
                  <option key={university.id} value={university.id}>{university.short_name}</option>
                ))}
              </select>
            </label>

            <label>
              School
              <select value={schoolId} onChange={(event) => chooseSchool(event.target.value)}>
                <option value="">Choose school</option>
                {schools.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>

            <div className="row2">
              <label>
                Programme
                <select value={programmeId} onChange={(event) => chooseProgramme(event.target.value)} disabled={!schoolId}>
                  <option value="">{schoolId ? "Choose programme" : "Choose school first"}</option>
                  {programmes.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Year of study
                <select value={studyYear} onChange={(event) => setStudyYear(event.target.value)} disabled={!programme}>
                  {!programme && <option value="1">Choose programme first</option>}
                  {studyYears.map((number) => (
                    <option key={number} value={number}>{yearName(number)}</option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Course code
              <input list="course-codes" value={courseCode} placeholder="e.g. MAT 1100"
                onChange={(event) => setCourseCode(event.target.value)} />
              <datalist id="course-codes">
                {courses.map((course) => <option key={course.id} value={course.code}>{course.name}</option>)}
              </datalist>
            </label>

            {otherProgrammes.length > 0 && (
              <div className="notice">
                <Icon name="check" size={16} /> Also shared with: {otherProgrammes.join(", ")}
              </div>
            )}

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
                  <option value="tutorial">Tutorial</option>
                  <option value="notes">Notes</option>
                  <option value="memo">Memo</option>
                </select>
              </label>
            </div>

            <label className="drop">
              <Icon name="upload" />
              <b>Choose files</b>
              <span className="muted small">PDF, up to 10 MB each · you can pick several</span>
              <input type="file" accept="application/pdf" multiple onChange={chooseFiles} hidden />
            </label>

            {files.map((file, index) => (
              <div key={index} className="picked">
                <div>
                  <div className="fn small">{file.name}</div>
                  <div className="fm">PDF · {formatSize(file.size)}</div>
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
