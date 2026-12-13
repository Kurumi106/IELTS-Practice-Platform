import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";

export default function AppLayout() {
    const { user, logout } = useAuth();
    const { lang, toggleLanguage, t } = useLanguage();
    const navigate = useNavigate();

    const handleLogout = () => {
        logout();
        navigate("/");
    };

    return (
        <div>
            <header className="site-header">
                <div className="container header-inner">
                    <Link to="/" className="brand">
                        {t("brand")}
                    </Link>

                    <nav className="nav-links" aria-label="Main navigation">
                        <NavLink
                            to="/"
                            end
                            className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                        >
                            {t("navLibrary")}
                        </NavLink>

                        {user && (
                            <NavLink
                                to="/attempts"
                                end
                                className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                            >
                                {t("navHistory")}
                            </NavLink>
                        )}

                        {user && (user.role === "admin" || user.role === "teacher") && (
                            <NavLink
                                to="/admin"
                                className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}
                            >
                                {user.role === "teacher" ? t("navGrading") : t("navAdmin")}
                            </NavLink>
                        )}
                    </nav>

                    <div className="header-actions">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={toggleLanguage}
                        >
                            {lang === "vi" ? "EN" : "VI"}
                        </button>

                        {user ? (
                            <>
                                <span className="user-label">
                                    {user.username} ({user.role})
                                </span>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={handleLogout}
                                >
                                    {t("navLogout")}
                                </button>
                            </>
                        ) : (
                            <Link to="/login" className="btn btn-primary btn-sm">
                                {t("navLogin")}
                            </Link>
                        )}
                    </div>
                </div>
            </header>

            <main className="page-main">
                <div className="container">
                    <Outlet />
                </div>
            </main>
        </div>
    );
}
