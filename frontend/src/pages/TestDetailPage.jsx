import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";

export default function TestDetailPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { t } = useLanguage();

    const [test, setTest] = useState(null);
    const [loading, setLoading] = useState(true);
    const [starting, setStarting] = useState(false);
    const [examMode, setExamMode] = useState("practice");
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        axiosClient
            .get(`/tests/${id}`)
            .then((res) => {
                if (!cancelled) setTest(res.data.data);
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Test not found");
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [id]);

    const handleStart = async () => {
        if (!user) {
            navigate("/login", { state: { from: `/tests/${id}` } });
            return;
        }

        setStarting(true);
        setError("");
        try {
            const res = await axiosClient.post("/attempts", { test_id: Number(id) });
            const attemptId = res.data.data.id;
            const suffix = examMode === "exam" ? "?mode=exam" : "";
            navigate(`/attempts/${attemptId}/test/${id}${suffix}`);
        } catch (err) {
            setError(err.response?.data?.message || "Cannot start test");
            setStarting(false);
        }
    };

    if (loading) return <p>{t("loading")}</p>;
    if (error && !test) return <div className="alert alert-error">{error}</div>;
    if (!test) return null;

    return (
        <div>
            <p style={{ marginBottom: "16px", fontSize: "var(--text-sm)" }}>
                <Link to="/">← {t("backToLibrary")}</Link>
            </p>

            <div className="surface">
                <h1>{test.title}</h1>
                <div className="test-meta tabular" style={{ marginTop: "10px" }}>
                    <span>
                        {t("typeLabel")}:{" "}
                        <strong>
                            {test.test_type === "full" ? t("fullTest") : t("skillPractice")}
                        </strong>
                    </span>
                    {test.duration_minutes ? (
                        <span>
                            {t("durationLabel")}:{" "}
                            <strong>
                                {test.duration_minutes} {t("minutesUnit")}
                            </strong>
                        </span>
                    ) : null}
                </div>
                {test.description && (
                    <p style={{ marginTop: "12px", color: "var(--text-muted)", maxWidth: "65ch" }}>
                        {test.description}
                    </p>
                )}

                {error && (
                    <div className="alert alert-error" style={{ marginTop: "16px" }}>
                        {error}
                    </div>
                )}

                <div className="mode-picker" role="radiogroup" aria-label="Test mode">
                    <button
                        type="button"
                        role="radio"
                        aria-checked={examMode === "practice"}
                        className={`mode-card${examMode === "practice" ? " active" : ""}`}
                        onClick={() => setExamMode("practice")}
                    >
                        <strong>{t("modePracticeLabel")}</strong>
                        <span>{t("modePracticeDesc")}</span>
                    </button>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={examMode === "exam"}
                        className={`mode-card${examMode === "exam" ? " active" : ""}`}
                        onClick={() => setExamMode("exam")}
                    >
                        <strong>{t("modeExamLabel")}</strong>
                        <span>{t("modeExamDesc")}</span>
                    </button>
                </div>

                <div style={{ marginTop: "20px" }}>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleStart}
                        disabled={starting}
                    >
                        {starting
                            ? t("startingAttempt")
                            : user
                              ? t("startAttempt")
                              : t("loginToStart")}
                    </button>
                </div>
            </div>

            <div className="surface" style={{ marginTop: "20px" }}>
                <h2 style={{ marginBottom: "14px" }}>{t("testSectionsHeading")}</h2>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Skill</th>
                                <th>Section</th>
                                <th>{t("durationLabel")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(test.sections || []).map((sec) => (
                                <tr key={sec.id}>
                                    <td className="tabular">{sec.section_order}</td>
                                    <td>{sec.skill_name}</td>
                                    <td>
                                        <strong>{sec.title}</strong>
                                        {sec.instructions && (
                                            <div style={{ color: "var(--text-muted)", marginTop: "4px" }}>
                                                {sec.instructions}
                                            </div>
                                        )}
                                    </td>
                                    <td className="tabular">
                                        {sec.duration_seconds
                                            ? `${Math.round(sec.duration_seconds / 60)} ${t("minutesUnit")}`
                                            : "—"}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
