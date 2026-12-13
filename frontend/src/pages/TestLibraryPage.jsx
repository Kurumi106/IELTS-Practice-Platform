import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useLanguage } from "../context/useLanguage";

const SKILL_TABS = ["", "listening", "reading", "writing", "speaking"];

export default function TestLibraryPage() {
    const { t } = useLanguage();
    const [skill, setSkill] = useState("");
    const [testType, setTestType] = useState("");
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
                const params = {};
                if (skill) params.skill = skill;
                if (testType) params.test_type = testType;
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
    }, [skill, testType, search]);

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

            <div className="toolbar">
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

                <div className="filter-group filter-controls">
                    <select
                        className="select filter-select"
                        value={testType}
                        onChange={(e) => setTestType(e.target.value)}
                        aria-label={t("typeLabel")}
                    >
                        <option value="">{t("allTypes")}</option>
                        <option value="full">{t("fullTest")}</option>
                        <option value="skill_practice">{t("skillPractice")}</option>
                    </select>

                    <input
                        type="search"
                        className="input filter-search"
                        placeholder={t("searchPlaceholder")}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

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
