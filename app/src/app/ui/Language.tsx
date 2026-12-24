import { Globe } from "lucide-react";
import { en } from "../../shared/locale";

export function Language() {
  return (
    <label className="language">
      <Globe size={17} aria-hidden="true" />
      <select
        aria-label={en ? "Language" : "Idioma"}
        value={en ? "en" : "pt"}
        onChange={(e) => {
          localStorage.setItem("zerup-language", e.target.value);
          location.reload();
        }}
      >
        <option value="pt">Português</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
