import { Link } from "react-router-dom";
import { Icon } from "./TopBar";

function UniversityCard({ university }) {
  return (
    <Link to={"/uni/" + university.id} className="ucard">
      <div className="utop" style={{ justifyContent: "flex-end" }}>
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
