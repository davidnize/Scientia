import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import YearPicker from "../components/YearPicker";
import { getProgrammesForSchool, getSchool, getUniversity } from "../db/localDb";

function Programmes() {
  const { schoolId } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState(null);

  const school = getSchool(schoolId);
  const university = school ? getUniversity(school.university_id) : null;
  const programmes = getProgrammesForSchool(schoolId).filter((programme) =>
    programme.name.toLowerCase().includes(search.toLowerCase())
  );

  function pickYear(year) {
    navigate("/programme/" + picked.id + "/y/" + year);
  }

  return (
    <div className="page">
      <TopBar back crumb={(university ? university.short_name + " · " : "") + (school ? school.name : "")} />

      <div className="stack">
        <h1>Programmes</h1>

        <label className="search">
          <Icon name="search" size={20} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search programmes" />
        </label>

        {programmes.length === 0 && <p className="muted">No programmes yet.</p>}

        {programmes.map((programme) => (
          <button key={programme.id} className="btn" onClick={() => setPicked(programme)}>
            {programme.name}
            <Icon name="chevron" size={18} />
          </button>
        ))}
      </div>

      {picked && <YearPicker programme={picked} onPick={pickYear} onClose={() => setPicked(null)} />}
    </div>
  );
}

export default Programmes;
