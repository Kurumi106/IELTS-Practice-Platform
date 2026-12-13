import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axiosClient, { resolveMediaUrl } from "../api/axiosClient";
import { useLanguage } from "../context/useLanguage";

const formatCountdown = (seconds) => {
    if (seconds === null || seconds === undefined) return "—";
    const s = Math.max(0, Math.floor(seconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
};

const countWords = (text) => {
    const trimmed = (text || "").trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
};

export default function TestWorkspacePage() {
    const { attemptId, testId } = useParams();
    const navigate = useNavigate();
    const { t } = useLanguage();

    const [content, setContent] = useState(null);
    const [attempt, setAttempt] = useState(null);
    const [activeSectionIdx, setActiveSectionIdx] = useState(0);
    const [answers, setAnswers] = useState({});
    const [writingDrafts, setWritingDrafts] = useState({});
    const [speakingSubs, setSpeakingSubs] = useState({});
    const [secondsLeft, setSecondsLeft] = useState(null);
    const [saveStatus, setSaveStatus] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [mobileReadingView, setMobileReadingView] = useState("passage");
    const [paletteOpen, setPaletteOpen] = useState(false);

    // Speaking recording state
    const [recordingQId, setRecordingQId] = useState(null);
    const [recordingSeconds, setRecordingSeconds] = useState(0);
    const [localRecordings, setLocalRecordings] = useState({});
    const mediaRecorderRef = useRef(null);
    const chunksRef = useRef([]);
    const recordDurationRef = useRef(0);
    const autoSubmittedRef = useRef(false);

    useEffect(() => {
        if (recordingQId === null) return;
        recordDurationRef.current = 0;
        const timer = setInterval(() => {
            recordDurationRef.current += 1;
            setRecordingSeconds(recordDurationRef.current);
        }, 1000);
        return () => clearInterval(timer);
    }, [recordingQId]);

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            axiosClient.get(`/tests/${testId}/content`),
            axiosClient.get(`/attempts/${attemptId}`)
        ])
            .then(([contentRes, draftRes]) => {
                if (cancelled) return;
                const testData = contentRes.data.data;
                const draftData = draftRes.data.data;

                if (draftData.attempt.status !== "in_progress") {
                    navigate(`/attempts/${attemptId}/result`, { replace: true });
                    return;
                }

                setContent(testData);
                setAttempt(draftData.attempt);

                const ansMap = {};
                for (const a of draftData.answers || []) {
                    ansMap[a.question_id] = {
                        selected_option_id: a.selected_option_id || null,
                        answer_text: a.answer_text || ""
                    };
                }
                setAnswers(ansMap);

                const wMap = {};
                const sMap = {};
                for (const sub of draftData.submissions || []) {
                    if (sub.submission_type === "writing") {
                        wMap[sub.question_id] = {
                            response_text: sub.response_text || "",
                            word_count: sub.word_count || 0,
                            status: sub.status
                        };
                    } else if (sub.submission_type === "speaking") {
                        sMap[sub.question_id] = sub;
                    }
                }
                setWritingDrafts(wMap);
                setSpeakingSubs(sMap);

                if (draftData.attempt.expires_at) {
                    const diff = Math.floor(
                        (new Date(draftData.attempt.expires_at).getTime() - Date.now()) / 1000
                    );
                    setSecondsLeft(Math.max(0, diff));
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.response?.data?.message || "Cannot load test session");
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [attemptId, testId, navigate]);

    const handleSubmitTest = useCallback(
        async (skipConfirm = false) => {
            if (!skipConfirm && !window.confirm(t("confirmSubmitTest"))) {
                return;
            }
            setSubmitting(true);
            setError("");
            try {
                await axiosClient.post(`/attempts/${attemptId}/submit`);
                navigate(`/attempts/${attemptId}/result`, { replace: true });
            } catch (err) {
                setError(err.response?.data?.message || "Cannot submit test");
                setSubmitting(false);
            }
        },
        [attemptId, navigate, t]
    );

    useEffect(() => {
        if (secondsLeft === null) return;
        if (secondsLeft <= 0) {
            if (!autoSubmittedRef.current && attempt?.status === "in_progress") {
                autoSubmittedRef.current = true;
                handleSubmitTest(true);
            }
            return;
        }

        const timer = setInterval(() => {
            setSecondsLeft((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
        }, 1000);
        return () => clearInterval(timer);
    }, [secondsLeft, attempt, handleSubmitTest]);

    const formatSavedTime = () => {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        return `${t("workspaceSaved")} (${pad(now.getHours())}:${pad(now.getMinutes())})`;
    };

    const saveAutoQuestion = async (questionId, payload) => {
        setSaveStatus(t("workspaceSaving"));
        try {
            await axiosClient.put(`/attempts/${attemptId}/answers`, {
                question_id: questionId,
                ...payload
            });
            setSaveStatus(formatSavedTime());
        } catch (err) {
            setError(err.response?.data?.message || "Cannot save answer");
        }
    };

    const handleChoiceSelect = (questionId, optionId) => {
        setAnswers((prev) => ({
            ...prev,
            [questionId]: { selected_option_id: optionId, answer_text: "" }
        }));
        saveAutoQuestion(questionId, { selected_option_id: optionId, answer_text: null });
    };

    const handleTextChange = (questionId, value) => {
        setAnswers((prev) => ({
            ...prev,
            [questionId]: { selected_option_id: null, answer_text: value }
        }));
    };

    const handleTextBlur = (questionId) => {
        const current = answers[questionId];
        if (!current) return;
        saveAutoQuestion(questionId, {
            selected_option_id: null,
            answer_text: current.answer_text
        });
    };

    const handleWritingChange = (questionId, value) => {
        setWritingDrafts((prev) => ({
            ...prev,
            [questionId]: {
                response_text: value,
                word_count: countWords(value),
                status: prev[questionId]?.status || "draft"
            }
        }));
    };

    const handleSaveWriting = async (questionId, status) => {
        const text = writingDrafts[questionId]?.response_text || "";
        if (countWords(text) > 1000) {
            setError(t("writingWordLimitExceeded"));
            return;
        }
        setSaveStatus(t("workspaceSaving"));
        setError("");
        try {
            const res = await axiosClient.put(`/attempts/${attemptId}/writing/${questionId}`, {
                response_text: text,
                status
            });
            setWritingDrafts((prev) => ({
                ...prev,
                [questionId]: res.data.data
            }));
            setSaveStatus(formatSavedTime());
        } catch (err) {
            setError(err.response?.data?.message || "Cannot save writing");
        }
    };

    const startRecording = async (questionId) => {
        setError("");
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const recorder = new MediaRecorder(stream);
            chunksRef.current = [];
            setRecordingSeconds(0);

            recorder.ondataavailable = (ev) => {
                if (ev.data.size > 0) chunksRef.current.push(ev.data);
            };
            recorder.onstop = () => {
                stream.getTracks().forEach((track) => track.stop());
                const blob = new Blob(chunksRef.current, {
                    type: recorder.mimeType || "audio/webm"
                });
                const duration = Math.max(1, recordDurationRef.current);
                const previewUrl = URL.createObjectURL(blob);
                setLocalRecordings((prev) => ({
                    ...prev,
                    [questionId]: { blob, previewUrl, duration }
                }));
                setRecordingQId(null);
            };

            mediaRecorderRef.current = recorder;
            recorder.start();
            setRecordingQId(questionId);
        } catch {
            setError("Microphone unavailable. You can choose an audio file from your device.");
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
        }
    };

    const uploadSpeakingAudio = async (questionId, fileOrBlob, durationSeconds) => {
        setSaveStatus(t("workspaceSaving"));
        setError("");
        try {
            const form = new FormData();
            const filename = fileOrBlob.name || `speaking-q${questionId}.webm`;
            form.append("audio", fileOrBlob, filename);
            if (durationSeconds) {
                form.append("duration_seconds", String(durationSeconds));
            }
            const res = await axiosClient.post(
                `/attempts/${attemptId}/speaking/${questionId}`,
                form,
                { headers: { "Content-Type": "multipart/form-data" } }
            );
            setSpeakingSubs((prev) => ({
                ...prev,
                [questionId]: res.data.data
            }));
            setSaveStatus(t("speakingUploadedOk"));
        } catch (err) {
            setError(err.response?.data?.message || "Cannot upload speaking audio");
        }
    };

    const activeSection = content?.sections?.[activeSectionIdx] || null;

    const sectionQuestions = useMemo(() => {
        if (!activeSection) return [];
        return (activeSection.question_groups || []).flatMap((g) => g.questions || []);
    }, [activeSection]);

    const isQuestionAnswered = (q) => {
        if (activeSection?.skill_code === "writing") {
            return Boolean((writingDrafts[q.id]?.response_text || "").trim());
        }
        if (activeSection?.skill_code === "speaking") {
            return Boolean(speakingSubs[q.id]?.audio_url);
        }
        const ans = answers[q.id];
        return Boolean(ans?.selected_option_id || (ans?.answer_text || "").trim());
    };

    if (loading) return <p>{t("loading")}</p>;
    if (error && !content) return <div className="alert alert-error">{error}</div>;
    if (!content || !activeSection) return null;

    const renderQuestionControl = (q) => {
        if (activeSection.skill_code === "writing") {
            const draft = writingDrafts[q.id] || { response_text: "", word_count: 0 };
            const overLimit = draft.word_count > 1000;
            return (
                <div style={{ marginTop: "12px" }}>
                    <textarea
                        className="textarea"
                        rows={11}
                        placeholder={t("yourAnswerPlaceholder")}
                        value={draft.response_text}
                        onChange={(e) => handleWritingChange(q.id, e.target.value)}
                    />
                    <div
                        className="toolbar"
                        style={{ marginTop: "10px", marginBottom: 0 }}
                    >
                        <span
                            className="tabular"
                            style={{
                                fontSize: "var(--text-sm)",
                                color: overLimit ? "var(--danger)" : "var(--text-muted)",
                                fontWeight: overLimit ? 600 : 400
                            }}
                        >
                            {t("writingWordCount")}: <strong>{draft.word_count}</strong> / 1000
                            {q.extra_data?.min_words ? ` (min ${q.extra_data.min_words})` : ""}
                        </span>
                        <div className="filter-group">
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={overLimit}
                                onClick={() => handleSaveWriting(q.id, "draft")}
                            >
                                {t("writingSaveDraft")}
                            </button>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={overLimit}
                                onClick={() => handleSaveWriting(q.id, "submitted")}
                            >
                                {t("writingSubmitTask")}
                            </button>
                        </div>
                    </div>
                    {overLimit && (
                        <p style={{ color: "var(--danger)", fontSize: "var(--text-sm)", marginTop: "6px" }}>
                            {t("writingWordLimitExceeded")}
                        </p>
                    )}
                </div>
            );
        }

        if (activeSection.skill_code === "speaking") {
            const rec = localRecordings[q.id];
            const savedSub = speakingSubs[q.id];
            return (
                <div style={{ marginTop: "12px" }} className="form-stack">
                    <div className="filter-group">
                        {recordingQId === q.id ? (
                            <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={stopRecording}
                            >
                                {t("speakingRecordStop")} ({recordingSeconds}s)
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => startRecording(q.id)}
                                disabled={recordingQId !== null}
                            >
                                {t("speakingRecordStart")}
                            </button>
                        )}

                        {rec && (
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => uploadSpeakingAudio(q.id, rec.blob, rec.duration)}
                            >
                                {t("speakingUploadAudio")}
                            </button>
                        )}
                    </div>

                    {rec && (
                        <audio controls src={rec.previewUrl} style={{ width: "100%" }} />
                    )}

                    <div>
                        <label
                            htmlFor={`spk-file-${q.id}`}
                            style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)", display: "block", marginBottom: "6px" }}
                        >
                            {t("speakingPickFile")}
                        </label>
                        <input
                            id={`spk-file-${q.id}`}
                            type="file"
                            accept="audio/*"
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) uploadSpeakingAudio(q.id, file);
                            }}
                        />
                    </div>

                    {savedSub?.audio_url && (
                        <div>
                            <p style={{ fontSize: "var(--text-sm)", color: "var(--success)", fontWeight: 600 }}>
                                {t("speakingUploadedOk")}
                            </p>
                            <audio
                                controls
                                src={resolveMediaUrl(savedSub.audio_url)}
                                style={{ width: "100%", marginTop: "6px" }}
                            />
                        </div>
                    )}
                </div>
            );
        }

        if (q.response_mode === "choice" && q.options?.length > 0) {
            const selectedId = answers[q.id]?.selected_option_id;
            return (
                <div className="option-list">
                    {q.options.map((opt) => {
                        const checked = selectedId === opt.id;
                        return (
                            <label
                                key={opt.id}
                                className={`option-item${checked ? " selected" : ""}`}
                            >
                                <input
                                    type="radio"
                                    name={`q-${q.id}`}
                                    checked={checked}
                                    onChange={() => handleChoiceSelect(q.id, opt.id)}
                                />
                                <span>
                                    <strong>{opt.option_key}</strong>
                                    {opt.option_text !== opt.option_key ? ` — ${opt.option_text}` : ""}
                                </span>
                            </label>
                        );
                    })}
                </div>
            );
        }

        return (
            <div style={{ marginTop: "10px" }}>
                <input
                    type="text"
                    className="input"
                    placeholder={t("yourAnswerPlaceholder")}
                    value={answers[q.id]?.answer_text || ""}
                    onChange={(e) => handleTextChange(q.id, e.target.value)}
                    onBlur={() => handleTextBlur(q.id)}
                />
            </div>
        );
    };

    const passageById = new Map((activeSection.passages || []).map((p) => [p.id, p]));

    const renderGroupCard = (group) => {
        const linkedPassage = group.passage_id ? passageById.get(group.passage_id) : null;
        return (
            <div key={group.id} className="surface">
                <h3>{group.title}</h3>
                {group.instructions && (
                    <p style={{ color: "var(--text-muted)", fontSize: "var(--text-sm)", marginTop: "6px" }}>
                        {group.instructions}
                    </p>
                )}

                {activeSection.skill_code === "listening" && linkedPassage?.media_url && (
                    <div style={{ marginTop: "12px" }}>
                        <p style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: "6px" }}>
                            {linkedPassage.title}
                        </p>
                        <audio controls src={resolveMediaUrl(linkedPassage.media_url)} style={{ width: "100%" }} />
                    </div>
                )}

                {activeSection.skill_code === "writing" && linkedPassage && (
                    <div style={{ marginTop: "12px" }}>
                        {linkedPassage.content_text && <p>{linkedPassage.content_text}</p>}
                        {linkedPassage.media_url && (
                            <img
                                src={resolveMediaUrl(linkedPassage.media_url)}
                                alt={linkedPassage.title || "Writing Task 1 chart"}
                                className="chart-img"
                            />
                        )}
                    </div>
                )}

                {activeSection.skill_code === "speaking" && linkedPassage?.content_text && (
                    <div
                        style={{
                            marginTop: "12px",
                            padding: "12px",
                            background: "var(--bg-subtle)",
                            borderRadius: "8px",
                            whiteSpace: "pre-line",
                            fontSize: "var(--text-sm)"
                        }}
                    >
                        {linkedPassage.content_text}
                    </div>
                )}

                <div style={{ marginTop: "16px" }} className="form-stack">
                    {(group.questions || []).map((q) => (
                        <div key={q.id} id={`question-${q.id}`} className="question-block">
                            <p className="tabular">
                                <strong>{q.question_number}.</strong> {q.prompt}
                            </p>
                            {renderQuestionControl(q)}
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div>
            <div className="workspace-bar">
                <div className="workspace-bar-inner">
                    <div className="segmented" role="tablist">
                        {(content.sections || []).map((sec, idx) => (
                            <button
                                key={sec.id}
                                type="button"
                                className={`segmented-item${idx === activeSectionIdx ? " active" : ""}`}
                                onClick={() => setActiveSectionIdx(idx)}
                            >
                                {sec.skill_name}
                            </button>
                        ))}
                    </div>

                    <div className="filter-group">
                        {saveStatus && (
                            <span style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
                                {saveStatus}
                            </span>
                        )}
                        <div className="timer-box tabular" aria-label={t("workspaceTimeRemaining")}>
                            {formatCountdown(secondsLeft)}
                        </div>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleSubmitTest(false)}
                            disabled={submitting}
                        >
                            {submitting ? t("workspaceSubmitting") : t("workspaceSubmit")}
                        </button>
                    </div>
                </div>
            </div>

            {error && (
                <div className="alert alert-error" style={{ marginTop: "16px" }}>
                    {error}
                </div>
            )}

            <div className="workspace-grid">
                <div>
                    {activeSection.skill_code === "reading" ? (
                        <>
                            <div className="mobile-reading-toggle">
                                <div className="segmented" role="tablist">
                                    <button
                                        type="button"
                                        className={`segmented-item${mobileReadingView === "passage" ? " active" : ""}`}
                                        onClick={() => setMobileReadingView("passage")}
                                    >
                                        {t("workspacePassageTab")}
                                    </button>
                                    <button
                                        type="button"
                                        className={`segmented-item${mobileReadingView === "questions" ? " active" : ""}`}
                                        onClick={() => setMobileReadingView("questions")}
                                    >
                                        {t("workspaceQuestionsTab")} ({sectionQuestions.length})
                                    </button>
                                </div>
                            </div>

                            <div className="reading-split">
                                <div
                                    className={`passage-pane${mobileReadingView === "questions" ? " mobile-hidden" : ""}`}
                                >
                                    {(activeSection.passages || []).map((p, idx) => (
                                        <article
                                            key={p.id}
                                            style={{
                                                paddingTop: idx > 0 ? "24px" : 0,
                                                marginTop: idx > 0 ? "24px" : 0,
                                                borderTop: idx > 0 ? "1px solid var(--border)" : "none"
                                            }}
                                        >
                                            <h2>{p.title}</h2>
                                            <p className="passage-prose">{p.content_text}</p>
                                        </article>
                                    ))}
                                </div>

                                <div
                                    className={`questions-pane${mobileReadingView === "passage" ? " mobile-hidden" : ""}`}
                                >
                                    {(activeSection.question_groups || []).map(renderGroupCard)}
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="questions-pane">
                            {(activeSection.question_groups || []).map(renderGroupCard)}
                        </div>
                    )}
                </div>

                <aside className="palette-box desktop-palette">
                    <h3>{t("workspaceQuestionPalette")}</h3>
                    <div className="palette-grid">
                        {sectionQuestions.map((q) => (
                            <button
                                key={q.id}
                                type="button"
                                className={`palette-btn tabular${isQuestionAnswered(q) ? " answered" : ""}`}
                                onClick={() => {
                                    document
                                        .getElementById(`question-${q.id}`)
                                        ?.scrollIntoView({ behavior: "smooth", block: "center" });
                                }}
                            >
                                {q.question_number}
                            </button>
                        ))}
                    </div>
                </aside>
            </div>

            <button
                type="button"
                className="btn btn-primary mobile-palette-fab tabular"
                onClick={() => setPaletteOpen(true)}
            >
                {t("workspaceQuestionPalette")} (
                {sectionQuestions.filter((q) => isQuestionAnswered(q)).length}/
                {sectionQuestions.length})
            </button>

            {paletteOpen && (
                <div
                    className="palette-drawer-backdrop"
                    onClick={() => setPaletteOpen(false)}
                >
                    <div
                        className="palette-drawer"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="toolbar" style={{ marginBottom: "12px" }}>
                            <h3>{t("workspaceQuestionPalette")}</h3>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setPaletteOpen(false)}
                            >
                                {t("workspaceCloseDrawer")}
                            </button>
                        </div>
                        <div className="palette-grid">
                            {sectionQuestions.map((q) => (
                                <button
                                    key={q.id}
                                    type="button"
                                    className={`palette-btn tabular${isQuestionAnswered(q) ? " answered" : ""}`}
                                    onClick={() => {
                                        setPaletteOpen(false);
                                        if (activeSection.skill_code === "reading") {
                                            setMobileReadingView("questions");
                                        }
                                        setTimeout(() => {
                                            document
                                                .getElementById(`question-${q.id}`)
                                                ?.scrollIntoView({ behavior: "smooth", block: "center" });
                                        }, 50);
                                    }}
                                >
                                    {q.question_number}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
