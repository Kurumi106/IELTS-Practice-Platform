import { useCallback, useEffect, useState } from "react";
import axiosClient, { resolveMediaUrl } from "../api/axiosClient";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";

const BAND_OPTIONS = [
    0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9
];

export default function AdminDashboardPage() {
    const { user } = useAuth();
    const { t } = useLanguage();
    const isAdmin = user?.role === "admin";

    const [activeTab, setActiveTab] = useState("submissions");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    // Submissions queue state
    const [submissions, setSubmissions] = useState([]);
    const [subTypeFilter, setSubTypeFilter] = useState("");
    const [subStatusFilter, setSubStatusFilter] = useState("submitted,under_review");
    const [selectedSub, setSelectedSub] = useState(null);
    const [overallBand, setOverallBand] = useState(6.5);
    const [c1, setC1] = useState(6.5);
    const [c2, setC2] = useState(6.5);
    const [c3, setC3] = useState(6.5);
    const [c4, setC4] = useState(6.5);
    const [comments, setComments] = useState("");

    // Admin tests state
    const [tests, setTests] = useState([]);
    const [testBankTab, setTestBankTab] = useState("full");
    const [testSkillFilter, setTestSkillFilter] = useState("");
    const [newTitle, setNewTitle] = useState("");
    const [newDesc, setNewDesc] = useState("");
    const [newType, setNewType] = useState("skill_practice");
    const [newDuration, setNewDuration] = useState(60);
    const [newSkills, setNewSkills] = useState(["reading"]);
    const [jsonText, setJsonText] = useState("");

    const loadSubmissions = useCallback(async () => {
        try {
            const params = { status: subStatusFilter };
            if (subTypeFilter) params.type = subTypeFilter;
            const res = await axiosClient.get("/admin/submissions", { params });
            setSubmissions(res.data.data || []);
        } catch (err) {
            setError(err.response?.data?.message || "Cannot load submissions");
        }
    }, [subTypeFilter, subStatusFilter]);

    const loadTests = useCallback(async () => {
        if (!isAdmin) return;
        try {
            const res = await axiosClient.get("/admin/tests");
            setTests(res.data.data || []);
        } catch (err) {
            setError(err.response?.data?.message || "Cannot load tests");
        }
    }, [isAdmin]);

    useEffect(() => {
        let cancelled = false;
        const params = { status: subStatusFilter };
        if (subTypeFilter) params.type = subTypeFilter;
        axiosClient
            .get("/admin/submissions", { params })
            .then((res) => {
                if (!cancelled) setSubmissions(res.data.data || []);
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Cannot load submissions");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [subTypeFilter, subStatusFilter]);

    useEffect(() => {
        if (!isAdmin || activeTab !== "tests") return;
        let cancelled = false;
        axiosClient
            .get("/admin/tests")
            .then((res) => {
                if (!cancelled) setTests(res.data.data || []);
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Cannot load tests");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [isAdmin, activeTab]);

    const openSubmission = (sub) => {
        setSelectedSub(sub);
        setOverallBand(sub.overall_band !== null ? Number(sub.overall_band) : 6.5);
        setComments(sub.feedback_comments || "");
        const cs = sub.criterion_scores || {};
        const vals = Object.values(cs);
        setC1(vals[0] ?? 6.5);
        setC2(vals[1] ?? 6.5);
        setC3(vals[2] ?? 6.5);
        setC4(vals[3] ?? 6.5);
        setMessage("");
        setError("");
    };

    const handleSaveFeedback = async (e) => {
        e.preventDefault();
        if (!selectedSub) return;
        setError("");
        setMessage("");
        const criterion_scores =
            selectedSub.submission_type === "writing"
                ? { TA_TR: Number(c1), CC: Number(c2), LR: Number(c3), GRA: Number(c4) }
                : { FC: Number(c1), LR: Number(c2), GRA: Number(c3), PR: Number(c4) };
        try {
            await axiosClient.post(
                `/admin/submissions/${selectedSub.submission_type}/${selectedSub.id}/feedback`,
                {
                    overall_band: Number(overallBand),
                    criterion_scores,
                    comments
                }
            );
            setMessage(t("feedbackSavedMsg"));
            setSelectedSub(null);
            loadSubmissions();
        } catch (err) {
            setError(err.response?.data?.message || "Cannot save feedback");
        }
    };

    const handleCreateTest = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");
        try {
            await axiosClient.post("/admin/tests", {
                title: newTitle,
                description: newDesc,
                test_type: newType,
                duration_minutes: Number(newDuration),
                status: "draft",
                skills: newSkills
            });
            setNewTitle("");
            setNewDesc("");
            setMessage("Created draft test.");
            loadTests();
        } catch (err) {
            setError(err.response?.data?.message || "Cannot create test");
        }
    };

    const handleImportJson = async () => {
        setError("");
        setMessage("");
        try {
            const parsed = JSON.parse(jsonText);
            const res = await axiosClient.post("/admin/tests/import", parsed);
            setMessage(`Imported ${res.data.data.length} test(s).`);
            setJsonText("");
            loadTests();
        } catch (err) {
            setError(err.response?.data?.message || err.message || "Invalid JSON");
        }
    };

    const handleStatusChange = async (testId, status) => {
        setError("");
        setMessage("");
        try {
            await axiosClient.patch(`/admin/tests/${testId}`, { status });
            loadTests();
        } catch (err) {
            setError(err.response?.data?.message || "Cannot update status");
        }
    };

    const handleDeleteTest = async (test) => {
        const msg = t("confirmDeleteTest", { attempts: test.attempt_count || 0 });
        if (!window.confirm(msg)) return;
        setError("");
        setMessage("");
        try {
            await axiosClient.delete(`/admin/tests/${test.id}`);
            setMessage(`Deleted "${test.title}".`);
            loadTests();
        } catch (err) {
            setError(err.response?.data?.message || "Cannot delete test");
        }
    };

    const toggleSkill = (skillCode) => {
        setNewSkills((prev) =>
            prev.includes(skillCode) ? prev.filter((s) => s !== skillCode) : [...prev, skillCode]
        );
    };

    return (
        <div>
            <div className="page-header">
                <h1>{isAdmin ? t("adminTitle") : t("teacherTitle")}</h1>
            </div>

            {isAdmin && (
                <div className="toolbar">
                    <div className="segmented" role="tablist">
                        <button
                            type="button"
                            className={`segmented-item${activeTab === "submissions" ? " active" : ""}`}
                            onClick={() => setActiveTab("submissions")}
                        >
                            {t("tabSubmissions")}
                        </button>
                        <button
                            type="button"
                            className={`segmented-item${activeTab === "tests" ? " active" : ""}`}
                            onClick={() => setActiveTab("tests")}
                        >
                            {t("tabTests")}
                        </button>
                    </div>
                </div>
            )}

            {message && <div className="alert alert-success">{message}</div>}
            {error && <div className="alert alert-error">{error}</div>}

            {activeTab === "submissions" && (
                <div className="form-stack">
                    <div className="filter-group">
                        <select
                            className="select"
                            style={{ width: "auto" }}
                            value={subTypeFilter}
                            onChange={(e) => setSubTypeFilter(e.target.value)}
                        >
                            <option value="">{t("filterTypeAll")}</option>
                            <option value="writing">Writing</option>
                            <option value="speaking">Speaking</option>
                        </select>

                        <select
                            className="select"
                            style={{ width: "auto" }}
                            value={subStatusFilter}
                            onChange={(e) => setSubStatusFilter(e.target.value)}
                        >
                            <option value="submitted,under_review">{t("filterStatusPending")}</option>
                            <option value="reviewed">{t("filterStatusReviewed")}</option>
                        </select>
                    </div>

                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>{t("colStudent")}</th>
                                    <th>{t("colTest")}</th>
                                    <th>{t("colType")}</th>
                                    <th>{t("colQuestion")}</th>
                                    <th>{t("colStatus")}</th>
                                    <th>{t("colBand")}</th>
                                    <th>{t("colAction")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {submissions.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} style={{ color: "var(--text-muted)" }}>
                                            {t("noSubmissionsFound")}
                                        </td>
                                    </tr>
                                ) : (
                                    submissions.map((sub) => (
                                        <tr key={`${sub.submission_type}-${sub.id}`}>
                                            <td>{sub.student_full_name || sub.student_username}</td>
                                            <td>{sub.test_title}</td>
                                            <td>{sub.submission_type}</td>
                                            <td className="tabular">{sub.question_number}</td>
                                            <td>
                                                <span className={`status-pill status-${sub.status}`}>
                                                    {sub.status}
                                                </span>
                                            </td>
                                            <td className="tabular">
                                                {sub.overall_band !== null ? sub.overall_band : "—"}
                                            </td>
                                            <td>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-sm"
                                                    onClick={() => openSubmission(sub)}
                                                >
                                                    {t("gradeActionBtn")}
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {selectedSub && (
                        <div className="surface">
                            <h2>
                                {selectedSub.submission_type.toUpperCase()} — Q{selectedSub.question_number} (
                                {selectedSub.student_username})
                            </h2>
                            <p style={{ color: "var(--text-muted)", marginTop: "6px" }}>
                                {selectedSub.question_prompt}
                            </p>

                            {selectedSub.response_text && (
                                <div
                                    style={{
                                        marginTop: "12px",
                                        padding: "14px",
                                        background: "var(--bg-subtle)",
                                        borderRadius: "8px",
                                        whiteSpace: "pre-line"
                                    }}
                                >
                                    {selectedSub.response_text}
                                </div>
                            )}

                            {selectedSub.audio_url && (
                                <audio
                                    controls
                                    src={resolveMediaUrl(selectedSub.audio_url)}
                                    style={{ width: "100%", marginTop: "12px" }}
                                />
                            )}

                            <form onSubmit={handleSaveFeedback} className="form-stack" style={{ marginTop: "16px" }}>
                                <div>
                                    <label className="field-label" htmlFor="overallBand">
                                        {t("overallBandLabel")}
                                    </label>
                                    <select
                                        id="overallBand"
                                        className="select"
                                        style={{ width: "160px" }}
                                        value={overallBand}
                                        onChange={(e) => setOverallBand(e.target.value)}
                                    >
                                        {BAND_OPTIONS.map((b) => (
                                            <option key={b} value={b}>
                                                {b.toFixed(1)}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="field-label">{t("criteriaLabel")}</label>
                                    <div className="filter-group">
                                        {[
                                            [
                                                selectedSub.submission_type === "writing" ? "TA/TR" : "FC",
                                                c1,
                                                setC1
                                            ],
                                            ["CC / LR", c2, setC2],
                                            ["LR / GRA", c3, setC3],
                                            [
                                                selectedSub.submission_type === "writing" ? "GRA" : "PR",
                                                c4,
                                                setC4
                                            ]
                                        ].map(([label, val, setter], idx) => (
                                            <label key={idx} style={{ fontSize: "var(--text-sm)" }}>
                                                {label}{" "}
                                                <select
                                                    className="select"
                                                    style={{ width: "86px", display: "inline-block" }}
                                                    value={val}
                                                    onChange={(e) => setter(e.target.value)}
                                                >
                                                    {BAND_OPTIONS.map((b) => (
                                                        <option key={b} value={b}>
                                                            {b.toFixed(1)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <label className="field-label" htmlFor="comments">
                                        {t("commentsLabel")}
                                    </label>
                                    <textarea
                                        id="comments"
                                        className="textarea"
                                        rows={4}
                                        value={comments}
                                        onChange={(e) => setComments(e.target.value)}
                                    />
                                </div>

                                <div className="filter-group">
                                    <button type="submit" className="btn btn-primary btn-sm">
                                        {t("submitFeedbackBtn")}
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => setSelectedSub(null)}
                                    >
                                        {t("cancelBtn")}
                                    </button>
                                </div>
                            </form>
                        </div>
                    )}
                </div>
            )}

            {isAdmin && activeTab === "tests" && (() => {
                const fullTests = tests.filter((item) => item.test_type === "full");
                const skillTests = tests.filter((item) => item.test_type !== "full");
                const visibleTests =
                    testBankTab === "full"
                        ? fullTests
                        : skillTests.filter((item) => {
                              if (!testSkillFilter) return true;
                              const skillList = (item.skills || "").split(",").map((s) => s.trim());
                              return skillList.includes(testSkillFilter);
                          });

                return (
                <div className="form-stack">
                    <div className="toolbar" style={{ flexWrap: "wrap", gap: "12px" }}>
                        <div className="segmented" role="tablist">
                            <button
                                type="button"
                                className={`segmented-item${testBankTab === "full" ? " active" : ""}`}
                                onClick={() => setTestBankTab("full")}
                            >
                                {t("testBankFullTab")} ({fullTests.length})
                            </button>
                            <button
                                type="button"
                                className={`segmented-item${testBankTab === "skill_practice" ? " active" : ""}`}
                                onClick={() => setTestBankTab("skill_practice")}
                            >
                                {t("testBankSkillTab")} ({skillTests.length})
                            </button>
                        </div>

                        {testBankTab === "skill_practice" && (
                            <select
                                className="select"
                                style={{ width: "auto" }}
                                value={testSkillFilter}
                                onChange={(e) => setTestSkillFilter(e.target.value)}
                            >
                                <option value="">{t("testBankAllSkills")}</option>
                                <option value="listening">Listening</option>
                                <option value="reading">Reading</option>
                                <option value="writing">Writing</option>
                                <option value="speaking">Speaking</option>
                            </select>
                        )}
                    </div>

                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>ID</th>
                                    <th>{t("colTitle")}</th>
                                    <th>{t("colSkills")}</th>
                                    <th>{t("colQuestions")}</th>
                                    <th>{t("colAttempts")}</th>
                                    <th>{t("testStatusLabel")}</th>
                                    <th>{t("colAction")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleTests.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} style={{ color: "var(--text-muted)" }}>
                                            {t("testBankEmpty")}
                                        </td>
                                    </tr>
                                ) : (
                                    visibleTests.map((item) => (
                                        <tr key={item.id}>
                                            <td className="tabular">{item.id}</td>
                                            <td>
                                                <strong>{item.title}</strong>
                                            </td>
                                            <td>{item.skills || "—"}</td>
                                            <td className="tabular">{item.question_count}</td>
                                            <td className="tabular">{item.attempt_count}</td>
                                            <td>
                                                <select
                                                    className="select"
                                                    style={{ width: "auto" }}
                                                    aria-label={t("testStatusLabel")}
                                                    value={item.status}
                                                    onChange={(e) => handleStatusChange(item.id, e.target.value)}
                                                >
                                                    <option value="draft">{t("statusDraft")}</option>
                                                    <option value="published">{t("statusPublished")}</option>
                                                    <option value="archived">{t("statusArchived")}</option>
                                                </select>
                                            </td>
                                            <td>
                                                <button
                                                    type="button"
                                                    className="btn btn-danger btn-sm"
                                                    onClick={() => handleDeleteTest(item)}
                                                >
                                                    {t("deleteTestBtn")}
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="reading-split">
                        <form onSubmit={handleCreateTest} className="surface form-stack">
                            <h2>{t("createTestHeading")}</h2>
                            <div>
                                <label className="field-label" htmlFor="newTitle">
                                    Title
                                </label>
                                <input
                                    id="newTitle"
                                    className="input"
                                    value={newTitle}
                                    onChange={(e) => setNewTitle(e.target.value)}
                                    required
                                />
                            </div>
                            <div>
                                <label className="field-label" htmlFor="newDesc">
                                    Description
                                </label>
                                <input
                                    id="newDesc"
                                    className="input"
                                    value={newDesc}
                                    onChange={(e) => setNewDesc(e.target.value)}
                                />
                            </div>
                            <div className="filter-group">
                                <select
                                    className="select"
                                    style={{ width: "auto" }}
                                    value={newType}
                                    onChange={(e) => setNewType(e.target.value)}
                                >
                                    <option value="skill_practice">skill_practice</option>
                                    <option value="full">full</option>
                                </select>
                                <input
                                    type="number"
                                    className="input"
                                    style={{ width: "120px" }}
                                    value={newDuration}
                                    onChange={(e) => setNewDuration(e.target.value)}
                                    min={1}
                                    max={600}
                                />
                            </div>
                            <div className="filter-group">
                                {["listening", "reading", "writing", "speaking"].map((s) => (
                                    <label key={s} style={{ fontSize: "var(--text-sm)" }}>
                                        <input
                                            type="checkbox"
                                            checked={newSkills.includes(s)}
                                            onChange={() => toggleSkill(s)}
                                        />{" "}
                                        {s}
                                    </label>
                                ))}
                            </div>
                            <button type="submit" className="btn btn-primary btn-sm">
                                {t("createTestBtn")}
                            </button>
                        </form>

                        <div className="surface form-stack">
                            <h2>{t("importJsonHeading")}</h2>
                            <input
                                type="file"
                                accept=".json,application/json"
                                onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                        setJsonText(await file.text());
                                    }
                                }}
                            />
                            <textarea
                                className="textarea"
                                rows={7}
                                placeholder={t("importJsonPlaceholder")}
                                value={jsonText}
                                onChange={(e) => setJsonText(e.target.value)}
                            />
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={handleImportJson}
                                disabled={!jsonText.trim()}
                            >
                                {t("importJsonBtn")}
                            </button>
                        </div>
                    </div>
                </div>
                );
            })()}
        </div>
    );
}
