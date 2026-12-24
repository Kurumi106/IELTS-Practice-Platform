import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import axiosClient, { resolveMediaUrl } from "../api/axiosClient";
import { useLanguage } from "../context/useLanguage";

export default function AttemptResultPage() {
    const { attemptId } = useParams();
    const { t } = useLanguage();
    const [result, setResult] = useState(null);
    const [openTranscripts, setOpenTranscripts] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        axiosClient
            .get(`/attempts/${attemptId}/result`)
            .then((res) => {
                if (!cancelled) setResult(res.data.data);
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Cannot load result");
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [attemptId]);

    const toggleTranscript = (passageId) => {
        setOpenTranscripts((prev) => ({ ...prev, [passageId]: !prev[passageId] }));
    };

    const gradingLabel = (st) => {
        if (st === "completed") return t("gradingCompleted");
        if (st === "in_progress") return t("gradingInProgress");
        return t("gradingPending");
    };

    if (loading) return <p>{t("loading")}</p>;
    if (error) return <div className="alert alert-error">{error}</div>;
    if (!result) return null;

    const { attempt, scores, sections } = result;

    return (
        <div>
            <p style={{ marginBottom: "16px", fontSize: "var(--text-sm)" }}>
                <Link to="/attempts">← {t("historyTitle")}</Link>
            </p>

            <div className="page-header">
                <h1>
                    {t("resultTitle")}: {attempt.test_title}
                </h1>
            </div>

            <div className="surface" style={{ marginBottom: "24px" }}>
                <h2 style={{ marginBottom: "14px" }}>{t("resultSummaryHeading")}</h2>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Skill</th>
                                <th>Raw score</th>
                                <th>Band score</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {(scores || []).map((sc) => (
                                <tr key={sc.skill_code}>
                                    <td>
                                        <strong>{sc.skill_name}</strong>
                                    </td>
                                    <td className="tabular">
                                        {sc.raw_score !== null && sc.max_score !== null
                                            ? `${Number(sc.raw_score)} / ${Number(sc.max_score)}`
                                            : "—"}
                                    </td>
                                    <td className="tabular">
                                        <strong>{sc.band_score !== null ? sc.band_score : "—"}</strong>
                                    </td>
                                    <td>
                                        <span className={`status-pill status-${sc.grading_status}`}>
                                            {gradingLabel(sc.grading_status)}
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <h2 style={{ marginBottom: "16px" }}>{t("resultReviewHeading")}</h2>
            <div className="form-stack">
                {(sections || []).map((sec) => (
                    <section key={sec.id} className="surface">
                        <h3 style={{ fontSize: "1.125rem", marginBottom: "12px" }}>
                            {sec.skill_name} — {sec.title}
                        </h3>

                        {(sec.passages || [])
                            .filter((p) => p.transcript)
                            .map((p) => (
                                <div key={p.id} style={{ marginBottom: "12px" }}>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => toggleTranscript(p.id)}
                                    >
                                        {openTranscripts[p.id]
                                            ? t("resultHideTranscript")
                                            : `${t("resultTranscriptToggle")}: ${p.title}`}
                                    </button>
                                    {openTranscripts[p.id] && (
                                        <div
                                            style={{
                                                marginTop: "8px",
                                                padding: "12px",
                                                background: "var(--bg-subtle)",
                                                borderRadius: "8px",
                                                whiteSpace: "pre-line",
                                                fontSize: "var(--text-sm)"
                                            }}
                                        >
                                            {p.transcript}
                                        </div>
                                    )}
                                </div>
                            ))}

                        {(sec.question_groups || []).map((g) => (
                            <div key={g.id} style={{ marginTop: "14px" }}>
                                <p style={{ fontWeight: 600, marginBottom: "8px" }}>{g.title}</p>

                                {sec.skill_code === "listening" || sec.skill_code === "reading" ? (
                                    <div className="table-wrap">
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th>#</th>
                                                    <th>{t("resultYourAnswer")}</th>
                                                    <th>{t("resultCorrectAnswer")}</th>
                                                    <th>Result</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {(g.questions || []).map((q) => {
                                                    const yourAns =
                                                        q.user_answer?.selected_option_key ||
                                                        q.user_answer?.answer_text ||
                                                        t("resultNotAnswered");
                                                    const correctText = (q.correct_answers || [])
                                                        .map((a) => a.answer_text)
                                                        .join(" / ");
                                                    return (
                                                        <tr key={q.id}>
                                                            <td className="tabular">{q.question_number}</td>
                                                            <td>{yourAns}</td>
                                                            <td>{correctText}</td>
                                                            <td>
                                                                <span
                                                                    className={`status-pill ${
                                                                        q.is_correct
                                                                            ? "status-completed"
                                                                            : "status-wrong"
                                                                    }`}
                                                                >
                                                                    {q.is_correct ? "Correct" : "Incorrect"}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="form-stack">
                                        {(g.questions || []).map((q) => {
                                            const sub =
                                                sec.skill_code === "writing"
                                                    ? q.writing_submission
                                                    : q.speaking_submission;
                                            return (
                                                <div key={q.id} className="question-block">
                                                    <p className="tabular">
                                                        <strong>{q.question_number}.</strong> {q.question_text}
                                                    </p>
                                                    {sub ? (
                                                        <div style={{ marginTop: "8px", fontSize: "var(--text-sm)" }}>
                                                            {sub.response_text && (
                                                                <p
                                                                    style={{
                                                                        whiteSpace: "pre-line",
                                                                        background: "var(--bg-subtle)",
                                                                        padding: "12px",
                                                                        borderRadius: "8px"
                                                                    }}
                                                                >
                                                                    {sub.response_text}
                                                                </p>
                                                            )}
                                                            {sub.audio_url && (
                                                                <audio
                                                                    controls
                                                                    src={resolveMediaUrl(sub.audio_url)}
                                                                    style={{ width: "100%", marginTop: "6px" }}
                                                                />
                                                            )}
                                                            {sub.feedback ? (
                                                                <div
                                                                    style={{
                                                                        marginTop: "10px",
                                                                        padding: "12px",
                                                                        background: "var(--success-soft)",
                                                                        borderRadius: "8px"
                                                                    }}
                                                                >
                                                                    <strong>
                                                                        {t("resultTeacherFeedback")} (Band{" "}
                                                                        {sub.feedback.overall_band}):
                                                                    </strong>{" "}
                                                                    {sub.feedback.comments || "—"}
                                                                </div>
                                                            ) : (
                                                                <p style={{ color: "var(--text-muted)", marginTop: "6px" }}>
                                                                    {t("resultNoFeedbackYet")}
                                                                </p>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <p style={{ color: "var(--text-muted)", fontSize: "var(--text-sm)", marginTop: "6px" }}>
                                                            {t("resultNotAnswered")}
                                                        </p>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        ))}
                    </section>
                ))}
            </div>
        </div>
    );
}
