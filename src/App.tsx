import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { fetchAdminAuthStatus } from './lib/api';
import { ThemeProvider } from './hooks/useTheme';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/PWAInstallButton';
import { HomePage } from './pages/HomePage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

const AdminGate: React.FC = () => {
  const [serverChecked, setServerChecked] = useState(false);
  const [serverAuthed, setServerAuthed] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [fcmConfigured, setFcmConfigured] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  const refreshServerStatus = async () => {
    const status = await fetchAdminAuthStatus();
    setServerAuthed(status.authenticated);
    setNeedsSetup(status.needsSetup);
    setFcmConfigured(status.fcmConfigured);
    setServerChecked(true);
  };

  useEffect(() => {
    void refreshServerStatus();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  if (!serverChecked || !authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B1220] text-[#E8D097] text-sm">
        Opening Admin Panel...
      </div>
    );
  }

  // Whoever verifies the admin password enters the dashboard immediately and stays logged in
  if (!serverAuthed) {
    return (
      <AdminLoginPage
        needsSetup={needsSetup}
        onServerAuthSuccess={() => {
          setServerAuthed(true);
          setNeedsSetup(false);
        }}
      />
    );
  }

  return (
    <AdminDashboardPage
      fcmConfigured={fcmConfigured}
      firebaseUser={firebaseUser}
      onLoggedOut={() => {
        setServerAuthed(false);
      }}
    />
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/admin" element={<AdminGate />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <OfflineIndicator />
        </BrowserRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
