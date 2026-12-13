import { useState } from "react";
import translations from "../i18n/translations";
import { LanguageContext } from "./useLanguage";

export function LanguageProvider({ children }) {
    const [lang, setLang] = useState(() => localStorage.getItem("ielts_lang") || "vi");

    const toggleLanguage = () => {
        const next = lang === "vi" ? "en" : "vi";
        localStorage.setItem("ielts_lang", next);
        setLang(next);
    };

    const t = (key, vars = {}) => {
        const dict = translations[lang] || translations.vi;
        let text = dict[key] || key;
        for (const [k, v] of Object.entries(vars)) {
            text = text.replace(`{${k}}`, String(v));
        }
        return text;
    };

    return (
        <LanguageContext.Provider value={{ lang, toggleLanguage, t }}>
            {children}
        </LanguageContext.Provider>
    );
}
