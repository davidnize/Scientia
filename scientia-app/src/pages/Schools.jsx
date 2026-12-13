import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import { getSchools, getUniversity } from "../db/localDb";

function Schools() {
  const { universityId } = useParams();
  const [search, setSearch] = useState("");

  const university = getUniversity(universityId);
  const schools = getSchools(universityId).filter((school) =>
    school.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page">
      <TopBar back crumb={university ? university.short_name : ""} />

      <div className="stack">
        <h1>Schools</h1>

        <label className="search">
          <Icon name="search" size={20} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search schools" />
        </label>

        {schools.length === 0 && <p className="muted">No schools yet.</p>}

        <div className="list">
          {schools.map((school) => (
            <Link key={school.id} to={"/school/" + school.id} className="btn">
              {school.name}
              <Icon name="chevron" size={18} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export default Schools;
