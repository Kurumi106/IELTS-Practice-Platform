import axios from "axios";

export const API_ORIGIN = import.meta.env.VITE_API_ORIGIN || "http://localhost:5000";

const axiosClient = axios.create({
    baseURL: `${API_ORIGIN}/api`,
    headers: {
        "Content-Type": "application/json"
    }
});

axiosClient.interceptors.request.use((config) => {
    const token = localStorage.getItem("ielts_token");
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

axiosClient.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            const url = error.config?.url || "";
            if (!url.includes("/auth/login") && !url.includes("/auth/register")) {
                localStorage.removeItem("ielts_token");
            }
        }
        return Promise.reject(error);
    }
);

export const resolveMediaUrl = (mediaUrl) => {
    if (!mediaUrl) return "";
    if (/^https?:\/\//i.test(mediaUrl)) return mediaUrl;
    return `${API_ORIGIN}${mediaUrl.startsWith("/") ? "" : "/"}${mediaUrl}`;
};

export default axiosClient;
