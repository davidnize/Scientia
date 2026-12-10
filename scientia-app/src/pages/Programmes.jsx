import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import YearPicker from "../components/YearPicker";
import { getProgrammes, getUniversity } from "../db/localDb";

function Programmes() {
  const { universityId } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState(null);

  const university = getUniversity(universityId);
  const programmes = getProgrammes(universityId).filter((programme) =>
    programme.name.toLowerCase().includes(search.toLowerCase())
  );

  function pickYear(year) {
    navigate("/p/" + picked.id + "/y/" + year);
  }

  return (
    <div className="page">
      <TopBar back crumb={university ? university.short_name : ""} />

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
