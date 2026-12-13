import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";

export default function AuthPage({ mode = "login" }) {
    const isRegister = mode === "register";
    const { login, register } = useAuth();
    const { t } = useLanguage();
    const navigate = useNavigate();
    const location = useLocation();
    const redirectTo = location.state?.from || "/";

    const [identifier, setIdentifier] = useState("");
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [fullName, setFullName] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSubmitting(true);
        try {
            if (isRegister) {
                await register({
                    username: username.trim(),
                    email: email.trim(),
                    full_name: fullName.trim() || undefined,
                    password
                });
            } else {
                await login(identifier.trim(), password);
            }
            navigate(redirectTo, { replace: true });
        } catch (err) {
            setError(err.response?.data?.message || "Authentication failed");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="auth-wrap">
            <div className="surface">
                <h1 style={{ fontSize: "1.625rem", marginBottom: "18px" }}>
                    {isRegister ? t("registerTitle") : t("loginTitle")}
                </h1>

                {error && <div className="alert alert-error">{error}</div>}

                <form onSubmit={handleSubmit} className="form-stack">
                    {isRegister ? (
                        <>
                            <div>
                                <label className="field-label" htmlFor="username">
                                    {t("usernameLabel")}
                                </label>
                                <input
                                    id="username"
                                    className="input"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    required
                                />
                            </div>
                            <div>
                                <label className="field-label" htmlFor="email">
                                    {t("emailLabel")}
                                </label>
                                <input
                                    id="email"
                                    type="email"
                                    className="input"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                />
                            </div>
                            <div>
                                <label className="field-label" htmlFor="fullName">
                                    {t("fullNameLabel")}
                                </label>
                                <input
                                    id="fullName"
                                    className="input"
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                />
                            </div>
                        </>
                    ) : (
                        <div>
                            <label className="field-label" htmlFor="identifier">
                                {t("identifierLabel")}
                            </label>
                            <input
                                id="identifier"
                                className="input"
                                value={identifier}
                                onChange={(e) => setIdentifier(e.target.value)}
                                required
                            />
                        </div>
                    )}

                    <div>
                        <label className="field-label" htmlFor="password">
                            {t("passwordLabel")}
                        </label>
                        <input
                            id="password"
                            type="password"
                            className="input"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                        />
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                        {isRegister ? t("submitRegister") : t("submitLogin")}
                    </button>
                </form>

                <p style={{ marginTop: "16px", fontSize: "var(--text-sm)" }}>
                    {isRegister ? (
                        <Link to="/login" state={{ from: redirectTo }}>
                            {t("switchToLogin")}
                        </Link>
                    ) : (
                        <Link to="/register" state={{ from: redirectTo }}>
                            {t("switchToRegister")}
                        </Link>
                    )}
                </p>
            </div>
        </div>
    );
}
