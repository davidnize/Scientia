import { Icon } from "./TopBar";

const yearWords = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh"];

export function yearName(year) {
  return (yearWords[year - 1] || "Year " + year) + " Year";
}

function shortYear(year) {
  const endings = { 1: "st", 2: "nd", 3: "rd" };
  return year + (endings[year] || "th") + " Year";
}

function YearPicker({ programme, onPick, onClose }) {
  const years = [];
  for (let year = 1; year <= programme.years; year++) {
    years.push(year);
  }

  return (
    <>
      <div className="scrim" onClick={onClose}></div>
      <div className="sheet">
        <div className="grab"></div>
        <div className="sh">
          <div>
            <div className="st">{programme.name}</div>
            <div className="ss">Choose your year</div>
          </div>
          <button className="close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="group">
          {years.map((year) => (
            <button key={year} className="grow" onClick={() => onPick(year)}>
              {shortYear(year)}
              <Icon name="chevron" size={18} />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

export default YearPicker;
