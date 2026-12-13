import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/AppLayout";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./context/LanguageContext";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import AttemptHistoryPage from "./pages/AttemptHistoryPage";
import AttemptResultPage from "./pages/AttemptResultPage";
import AuthPage from "./pages/AuthPage";
import TestDetailPage from "./pages/TestDetailPage";
import TestLibraryPage from "./pages/TestLibraryPage";
import TestWorkspacePage from "./pages/TestWorkspacePage";

export default function App() {
    return (
        <LanguageProvider>
            <AuthProvider>
                <BrowserRouter>
                    <Routes>
                        <Route element={<AppLayout />}>
                            <Route path="/" element={<TestLibraryPage />} />
                            <Route path="/login" element={<AuthPage mode="login" />} />
                            <Route path="/register" element={<AuthPage mode="register" />} />
                            <Route path="/tests/:id" element={<TestDetailPage />} />
                            <Route
                                path="/attempts/:attemptId/test/:testId"
                                element={
                                    <ProtectedRoute>
                                        <TestWorkspacePage />
                                    </ProtectedRoute>
                                }
                            />
                            <Route
                                path="/attempts"
                                element={
                                    <ProtectedRoute>
                                        <AttemptHistoryPage />
                                    </ProtectedRoute>
                                }
                            />
                            <Route
                                path="/attempts/:attemptId/result"
                                element={
                                    <ProtectedRoute>
                                        <AttemptResultPage />
                                    </ProtectedRoute>
                                }
                            />
                            <Route
                                path="/admin"
                                element={
                                    <ProtectedRoute allowedRoles={["admin", "teacher"]}>
                                        <AdminDashboardPage />
                                    </ProtectedRoute>
                                }
                            />
                            <Route path="*" element={<Navigate to="/" replace />} />
                        </Route>
                    </Routes>
                </BrowserRouter>
            </AuthProvider>
        </LanguageProvider>
    );
}
