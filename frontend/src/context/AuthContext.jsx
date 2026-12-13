import { useEffect, useState } from "react";
import axiosClient from "../api/axiosClient";
import { AuthContext } from "./useAuth";

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(() => localStorage.getItem("ielts_token"));
    const [loading, setLoading] = useState(() => Boolean(localStorage.getItem("ielts_token")));

    useEffect(() => {
        if (!token) {
            return;
        }

        let cancelled = false;
        axiosClient
            .get("/auth/me")
            .then((res) => {
                if (!cancelled) {
                    setUser(res.data.data);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    localStorage.removeItem("ielts_token");
                    setToken(null);
                    setUser(null);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [token]);

    const login = async (identifier, password) => {
        const res = await axiosClient.post("/auth/login", { identifier, password });
        const { token: newToken, user: loggedUser } = res.data.data;
        localStorage.setItem("ielts_token", newToken);
        setToken(newToken);
        setUser(loggedUser);
        setLoading(false);
        return loggedUser;
    };

    const register = async (payload) => {
        const res = await axiosClient.post("/auth/register", payload);
        const { token: newToken, user: newUser } = res.data.data;
        localStorage.setItem("ielts_token", newToken);
        setToken(newToken);
        setUser(newUser);
        setLoading(false);
        return newUser;
    };

    const logout = () => {
        localStorage.removeItem("ielts_token");
        setToken(null);
        setUser(null);
        setLoading(false);
    };

    return (
        <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>
            {children}
        </AuthContext.Provider>
    );
}
