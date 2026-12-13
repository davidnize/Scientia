import { Link } from "react-router-dom";
import { Icon } from "./TopBar";

function UniversityCard({ university }) {
  let badge = university.short_name.slice(0, 2);
  if (university.short_name === "UNZA") badge = "UZ";

  return (
    <Link to={"/uni/" + university.id} className="ucard">
      <div className="utop">
        <span className="badge">{badge}</span>
        <Icon name="chevron" size={20} />
      </div>
      <div>
        <div className="us">{university.short_name}</div>
        <div className="uf">{university.name}</div>
      </div>
    </Link>
  );
}

export default UniversityCard;
