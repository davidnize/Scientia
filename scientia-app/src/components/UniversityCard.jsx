import { Link } from "react-router-dom";
import { Icon } from "./TopBar";

// Logo files in public/logos, matched by the university short name
const logos = {
  UNZA: "logos/unza.png",
  CBU: "logos/cbu.png",
  LMMU: "logos/lmmu.png",
};

function UniversityCard({ university }) {
  const logo = logos[university.short_name];

  return (
    <Link to={"/uni/" + university.id} className="ucard">
      {logo && (
        <span className="ucard-logo">
          <img src={import.meta.env.BASE_URL + logo} alt={university.short_name + " logo"} />
        </span>
      )}
      <div className="ucard-text">
        <div className="us">{university.short_name}</div>
        <div className="uf">{university.name}</div>
      </div>
      <Icon name="chevron" size={20} />
    </Link>
  );
}

export default UniversityCard;
