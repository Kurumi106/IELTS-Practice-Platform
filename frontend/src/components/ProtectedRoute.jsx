import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useLanguage } from "../context/useLanguage";

export default function ProtectedRoute({ children, allowedRoles }) {
    const { user, loading } = useAuth();
    const { t } = useLanguage();
    const location = useLocation();

    if (loading) {
        return <p>{t("loading")}</p>;
    }

    if (!user) {
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
        return <Navigate to="/" replace />;
    }

    return children;
}
