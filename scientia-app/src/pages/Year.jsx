import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import { yearName } from "../components/YearPicker";
import { getProgramme, getUniversity, getCourses, remember } from "../db/localDb";

function Year() {
  const { programmeId, year } = useParams();
  const programme = getProgramme(programmeId);
  const university = programme ? getUniversity(programme.university_id) : null;
  const courses = getCourses(programmeId, year);

  useEffect(() => {
    if (programme) {
      remember(programme.university_id, programme.id, Number(year));
    }
  }, [programmeId, year]);

  const crumb = (university ? university.short_name + " · " : "") + (programme ? programme.name : "");

  return (
    <div className="page">
      <TopBar back crumb={crumb} />

      <div className="stack">
        <h1>{yearName(Number(year))}</h1>

        {courses.length === 0 && <p className="muted">No courses added for this year yet.</p>}

        <div className="list">
          {courses.map((course) => (
            <Link key={course.id} to={"/course/" + course.id} className="btn">
              <span>
                {course.code}
                <span className="btn-sub">{course.name}</span>
              </span>
              <Icon name="chevron" size={18} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export default Year;
