import { useState } from "react";
import { Icon } from "./TopBar";

const themes = [
  { id: "dark", name: "Dark" },
  { id: "twilight", name: "Twilight" },
  { id: "grey", name: "Grey" },
  { id: "silver", name: "Silver grey" },
  { id: "light", name: "Light" },
  { id: "sakura", name: "Sakura" },
];

export function loadSavedTheme() {
  const saved = localStorage.getItem("scientia-theme") || "sakura";
  document.documentElement.dataset.theme = saved;
}

function ThemeSwitcher() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(localStorage.getItem("scientia-theme") || "sakura");

  function pickTheme(id) {
    localStorage.setItem("scientia-theme", id);
    document.documentElement.dataset.theme = id;
    setCurrent(id);
    setOpen(false);
  }

  return (
    <div className="theme-wrap" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button className="icon-btn" data-tip="Theme" onClick={() => setOpen(!open)} aria-label="Theme">
        <Icon name="palette" />
      </button>
      {open && (
        <div className="popover theme-pop">
          <div className="pop-title">Theme</div>
          {themes.map((theme) => (
            <button key={theme.id} className={"pop-row theme-row" + (current === theme.id ? " active" : "")}
              onClick={() => pickTheme(theme.id)}>
              <span className={"swatch swatch-" + theme.id}></span>
              {theme.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default ThemeSwitcher;
