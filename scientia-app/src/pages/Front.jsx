import { useState } from "react";
import { Link } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import UniversityCard from "../components/UniversityCard";
import { yearName } from "../components/YearPicker";
import {
  getUniversities, getUniversity, getProgramme, getRemembered,
  searchCourses, getCourseUniversity, getCourseProgramme, hasCatalog,
} from "../db/localDb";

function Front() {
  const [search, setSearch] = useState("");
  const universities = getUniversities();
  const results = searchCourses(search);

  const remembered = getRemembered();
  let continueText = "";
  let continueLink = "";
  if (remembered) {
    const university = getUniversity(remembered.universityId);
    const programme = getProgramme(remembered.programmeId);
    if (university && programme) {
      continueText = university.short_name + " · " + programme.name + " · " + yearName(remembered.year);
      continueLink = "/programme/" + programme.id + "/y/" + remembered.year;
    }
  }

  return (
    <div className="page">
      <TopBar />

      <div className="stack">
        <label className="search">
          <Icon name="search" size={20} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search course code, e.g. MAT 1100"
          />
        </label>

        {search !== "" && (
          <div className="group">
            {results.length === 0 && <div className="grow muted">No course found</div>}
            {results.map((course) => {
              const university = getCourseUniversity(course);
              const programme = getCourseProgramme(course);
              return (
                <Link key={course.id} to={"/course/" + course.id} className="grow">
                  <span>
                    <b>{course.code}</b> <span className="muted">{course.name}</span>
                  </span>
                  <span className="muted small">
                    {university ? university.short_name : ""}{programme ? " · " + programme.name : ""}
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        {continueText && (
          <Link to={continueLink} className="cont">
            <span className="cont-ic"><Icon name="history" /></span>
            <span className="cont-t">
              <span className="cont-l">Continue where you left off</span>
              <span className="cont-d">{continueText}</span>
            </span>
            <Icon name="chevron" size={18} />
          </Link>
        )}

        <h1>Universities</h1>

        {!hasCatalog() && (
          <p className="muted">
            Connect to the internet once so Scientia can download the list of universities and courses.
            After that it works offline.
          </p>
        )}

        {universities.map((university) => (
          <UniversityCard key={university.id} university={university} />
        ))}
      </div>
    </div>
  );
}

export default Front;
