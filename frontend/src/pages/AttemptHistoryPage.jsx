import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axiosClient from "../api/axiosClient";
import { useLanguage } from "../context/useLanguage";

export default function AttemptHistoryPage() {
    const { t } = useLanguage();
    const [attempts, setAttempts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        axiosClient
            .get("/attempts")
            .then((res) => {
                if (!cancelled) setAttempts(res.data.data || []);
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Cannot load attempts");
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const statusLabel = (status) => {
        if (status === "in_progress") return t("statusInProgress");
        if (status === "submitted") return t("statusSubmitted");
        if (status === "timed_out") return t("statusTimedOut");
        return t("statusAbandoned");
    };

    if (loading) return <p>{t("loading")}</p>;
    if (error) return <div className="alert alert-error">{error}</div>;

    return (
        <div>
            <div className="page-header">
                <h1>{t("historyTitle")}</h1>
            </div>

            {attempts.length === 0 ? (
                <div className="surface">
                    <p style={{ color: "var(--text-muted)" }}>{t("historyEmpty")}</p>
                </div>
            ) : (
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{t("historyTestCol")}</th>
                                <th>{t("historyStatusCol")}</th>
                                <th>{t("historyStartedCol")}</th>
                                <th>{t("historyScoresCol")}</th>
                                <th>{t("historyActionCol")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {attempts.map((att) => (
                                <tr key={att.id}>
                                    <td>
                                        <strong>{att.test_title}</strong>
                                    </td>
                                    <td>
                                        <span className={`status-pill status-${att.status}`}>
                                            {statusLabel(att.status)}
                                        </span>
                                    </td>
                                    <td className="tabular">
                                        {new Date(att.started_at).toLocaleString()}
                                    </td>
                                    <td className="tabular">
                                        {att.scores?.length > 0
                                            ? att.scores
                                                  .map((s) =>
                                                      `${s.skill_name}: ${
                                                          s.band_score !== null ? s.band_score : "—"
                                                      }`
                                                  )
                                                  .join(" | ")
                                            : "—"}
                                    </td>
                                    <td>
                                        {att.status === "in_progress" ? (
                                            <Link
                                                to={`/attempts/${att.id}/test/${att.test_id}`}
                                                className="btn btn-primary btn-sm"
                                            >
                                                {t("resumeAttempt")}
                                            </Link>
                                        ) : (
                                            <Link
                                                to={`/attempts/${att.id}/result`}
                                                className="btn btn-secondary btn-sm"
                                            >
                                                {t("viewResult")}
                                            </Link>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
