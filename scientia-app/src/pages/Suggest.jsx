import { useState } from "react";
import { useNavigate } from "react-router-dom";
import TopBar, { Icon } from "../components/TopBar";
import { getUniversities } from "../db/localDb";
import { API_URL } from "../db/sync";

const aboutOptions = [
  { value: "school", label: "School" },
  { value: "programme", label: "Programme" },
  { value: "course", label: "Course" },
  { value: "other", label: "Other" },
];

const actionOptions = [
  { value: "add", label: "Add", icon: "plus" },
  { value: "remove", label: "Remove", icon: "minus" },
  { value: "fix", label: "Fix", icon: "pencil" },
];

function Suggest() {
  const navigate = useNavigate();
  const universities = getUniversities();

  const [about, setAbout] = useState("course");
  const [action, setAction] = useState("add");
  const [university, setUniversity] = useState("");
  const [details, setDetails] = useState("");
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(null);

  function findLabel(options, value) {
    const found = options.find((option) => option.value === value);
    return found ? found.label : value;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!navigator.onLine) {
      setMessage("You're offline. Connect to the internet to send a suggestion.");
      return;
    }
    if (details.trim() === "") {
      setMessage("Please describe the change.");
      return;
    }

    setSending(true);
    setMessage("");
    try {
      const response = await fetch(API_URL + "/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          about: about,
          action: action,
          university: university || null,
          details: details,
          contact: contact || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Could not send suggestion");
      } else {
        setSent({ about: about, action: action, university: university, details: details });
      }
    } catch (error) {
      setMessage("Could not send suggestion. Check your internet and try again.");
    }
    setSending(false);
  }

  function suggestAnother() {
    setSent(null);
    setDetails("");
    setMessage("");
  }

  return (
    <div className="page">
      <TopBar back crumb="Suggest a change" />

      <div className="stack">
        {sent ? (
          <div className="done">
            <span className="done-ic"><Icon name="check" size={38} /></span>
            <h1>Thanks! We'll review it.</h1>
            <p className="muted">Your suggestion was sent to the Scientia team. If it's approved, the change will show up in the app.</p>
            <div className="summary">
              <div>
                <span className="tag">{findLabel(aboutOptions, sent.about)}</span>
                <span className="tag">{findLabel(actionOptions, sent.action)}</span>
                {sent.university && <span className="tag">{sent.university}</span>}
              </div>
              <div>{sent.details}</div>
            </div>
            <button className="primary" onClick={() => navigate(-1)}>Back</button>
            <button className="ghost" onClick={suggestAnother}>Suggest another change</button>
          </div>
        ) : (
          <>
            <div>
              <h1>Suggest a change</h1>
              <div className="sub">Tell us what should be added, removed or fixed.</div>
            </div>
            <div className="notice"><Icon name="check" size={16} /> Every suggestion is reviewed before anything changes</div>

            <form className="form" onSubmit={handleSubmit}>
              <label>
                What is it about?
                <select value={about} onChange={(event) => setAbout(event.target.value)}>
                  {aboutOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>

              <div className="form-group">
                <span className="form-label">What should we do?</span>
                <div className="actions">
                  {actionOptions.map((option) => (
                    <button key={option.value} type="button"
                      className={"chip" + (action === option.value ? " active" : "")}
                      onClick={() => setAction(option.value)}>
                      <Icon name={option.icon} size={16} /> {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <label>
                <span>University <span className="opt">(optional)</span></span>
                <select value={university} onChange={(event) => setUniversity(event.target.value)}>
                  <option value="">Any / not sure</option>
                  {universities.map((item) => (
                    <option key={item.id} value={item.short_name}>{item.short_name} · {item.name}</option>
                  ))}
                </select>
              </label>

              <label>
                Describe the change (include names, codes, years)
                <textarea maxLength={1000} value={details} onChange={(event) => setDetails(event.target.value)}
                  placeholder="e.g. CBU School of Medicine, Second Year: no courses are listed. Please add them." />
              </label>

              <label>
                <span>Your name or email <span className="opt">(optional)</span></span>
                <input type="text" value={contact} onChange={(event) => setContact(event.target.value)}
                  placeholder="e.g. name@example.com" />
              </label>

              {message && <p className="muted small">{message}</p>}
              <button className="primary" type="submit" disabled={sending}>
                <Icon name="send" size={18} /> {sending ? "Sending..." : "Submit suggestion"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default Suggest;
