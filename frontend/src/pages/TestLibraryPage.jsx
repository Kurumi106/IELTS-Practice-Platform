import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useLanguage } from "../context/useLanguage";

const SKILL_TABS = ["", "listening", "reading", "writing", "speaking"];

export default function TestLibraryPage() {
    const { t } = useLanguage();
    const [activeModeTab, setActiveModeTab] = useState("full");
    const [skill, setSkill] = useState("");
    const [search, setSearch] = useState("");
    const [tests, setTests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(async () => {
            setLoading(true);
            setError("");
            try {
                const params = { test_type: activeModeTab };
                if (activeModeTab === "skill_practice" && skill) {
                    params.skill = skill;
                }
                if (search.trim()) params.search = search.trim();
                const res = await axiosClient.get("/tests", { params });
                if (!cancelled) {
                    setTests(res.data.data || []);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Cannot load tests");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }, 180);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [activeModeTab, skill, search]);

    const formatSkillLabel = (code) => {
        if (!code) return t("allSkills");
        return code.charAt(0).toUpperCase() + code.slice(1);
    };

    return (
        <div>
            <div className="page-header">
                <h1>{t("libraryTitle")}</h1>
                <p className="page-subtitle">{t("librarySubtitle")}</p>
            </div>

            <div className="toolbar" style={{ flexWrap: "wrap", gap: "12px" }}>
                <div className="segmented" role="tablist" aria-label="Library mode">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeModeTab === "full"}
                        className={`segmented-item${activeModeTab === "full" ? " active" : ""}`}
                        onClick={() => {
                            setActiveModeTab("full");
                            setSkill("");
                        }}
                    >
                        {t("libraryExamTab")}
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeModeTab === "skill_practice"}
                        className={`segmented-item${activeModeTab === "skill_practice" ? " active" : ""}`}
                        onClick={() => setActiveModeTab("skill_practice")}
                    >
                        {t("libraryPracticeTab")}
                    </button>
                </div>

                <div className="filter-group filter-controls">
                    <input
                        type="search"
                        className="input filter-search"
                        placeholder={t("searchPlaceholder")}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

            {activeModeTab === "skill_practice" && (
                <div className="toolbar" style={{ marginTop: "-6px" }}>
                    <div className="segmented" role="tablist" aria-label="Skill filter">
                        {SKILL_TABS.map((code) => (
                            <button
                                key={code || "all"}
                                type="button"
                                role="tab"
                                aria-selected={skill === code}
                                className={`segmented-item${skill === code ? " active" : ""}`}
                                onClick={() => setSkill(code)}
                            >
                                {formatSkillLabel(code)}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <p style={{ color: "var(--text-muted)", fontSize: "var(--text-sm)", marginBottom: "16px" }}>
                {activeModeTab === "full" ? t("libraryExamBanner") : t("libraryPracticeBanner")}
            </p>

            {error && <div className="alert alert-error">{error}</div>}

            {loading ? (
                <p>{t("loading")}</p>
            ) : tests.length === 0 ? (
                <div className="surface">
                    <p style={{ color: "var(--text-muted)" }}>{t("noTestsFound")}</p>
                </div>
            ) : (
                <div className="test-grid">
                    {tests.map((test) => (
                        <article key={test.id} className="test-card">
                            <div>
                                <h2>{test.title}</h2>
                                <div className="test-meta tabular">
                                    <span>
                                        {test.test_type === "full"
                                            ? t("fullTest")
                                            : t("skillPractice")}
                                    </span>
                                    {test.duration_minutes ? (
                                        <span>
                                            · {test.duration_minutes} {t("minutesUnit")}
                                        </span>
                                    ) : null}
                                </div>
                                {test.description && (
                                    <p className="test-desc">{test.description}</p>
                                )}
                            </div>

                            <div>
                                <Link to={`/tests/${test.id}`} className="btn btn-primary btn-sm">
                                    {t("openTest")}
                                </Link>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
}
