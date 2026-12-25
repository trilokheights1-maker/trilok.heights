import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Smartphone, Trash2 } from 'lucide-react';
import {
  deleteDoc,
  doc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { AdminNotification } from '../../types';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { PWAInstallButton } from '../PWAInstallButton';

interface AlertsAndAppManagerProps {
  notifications: AdminNotification[];
  fcmConfigured: boolean;
  onOpenBooking: (bookingId?: string) => void;
}

export const AlertsAndAppManager: React.FC<AlertsAndAppManagerProps> = ({
  notifications,
  fcmConfigured,
  onOpenBooking,
}) => {
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermissionState(Notification.permission);
    }
  }, []);

  const handleRequestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setMsg('This browser does not support push notifications.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermissionState(result);
      if (result === 'granted') {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(() => {});
        }
        setMsg(
          'Notification permission granted! Background delivery uses Firebase Cloud Messaging once FCM_SERVER_KEY is configured.'
        );
      } else {
        setMsg('Notification permission was declined in browser settings.');
      }
    } catch {
      setMsg('Could not request notification permission.');
    }
  };

  const handleMarkRead = async (n: AdminNotification) => {
    if (n.read) return;
    try {
      await updateDoc(doc(db, 'notifications', n.id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${n.id}`);
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      unread.forEach((n) => {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'notifications');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  };

  return (
    <div className="space-y-8">
      {/* Install Admin App + Push Notifications */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-[#A87E2D] dark:text-[#D9B86A]">
            <Smartphone className="w-5 h-5" />
            <h2 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Trilok Heights Admin App
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
            Install the admin dashboard directly onto your Android phone or desktop for a standalone
            app experience, fast access to bookings, and offline caching.
          </p>
          <PWAInstallButton variant="card" />
        </div>

        <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-[#A87E2D] dark:text-[#D9B86A]">
            <Bell className="w-5 h-5" />
            <h2 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Push Notifications
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
            Browser status:{' '}
            <strong className="capitalize text-[#0B1220] dark:text-[#F8FAFC]">
              {permissionState}
            </strong>
            . Notifications require device permission and supported browser settings.
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            {fcmConfigured
              ? 'Server push key is configured for background booking alerts.'
              : 'To enable background alerts when the app is closed, add your FCM_SERVER_KEY secret in server settings.'}
          </p>
          <button
            type="button"
            onClick={handleRequestNotificationPermission}
            disabled={permissionState === 'granted' || permissionState === 'unsupported'}
            className="inline-flex items-center gap-2 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-5 py-2.5 text-sm font-medium disabled:opacity-45 cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {permissionState === 'granted' ? 'Notifications Enabled' : 'Enable Notifications'}
          </button>
          {msg && <p className="text-xs text-[#166534] dark:text-[#86EFAC]">{msg}</p>}
        </div>
      </div>

      {/* Live Alerts Feed */}
      <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726]">
        <div className="p-5 sm:p-6 border-b border-[#E5E2DC] dark:border-[#1F2A3E] flex items-center justify-between gap-4">
          <h3 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
            Booking Notifications ({notifications.length})
          </h3>
          {notifications.some((n) => !n.read) && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A87E2D] dark:text-[#D9B86A] hover:underline cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              Mark all read
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
            No notifications yet. New customer booking requests will appear here in real time.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E2DC] dark:divide-[#1F2A3E]">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${
                  n.read ? 'opacity-75' : 'bg-[#C9A14A]/6 dark:bg-[#D9B86A]/8'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    void handleMarkRead(n);
                    if (n.bookingId) onOpenBooking(n.bookingId);
                  }}
                  className="text-left flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
                    {n.title}
                    {!n.read && (
                      <span className="ml-2 text-[11px] font-medium text-[#A87E2D] dark:text-[#D9B86A]">
                        New
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-sm text-[#475569] dark:text-[#CBD5E1]">{n.message}</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  aria-label="Delete notification"
                  className="p-1.5 text-[#64748B] hover:text-[#991B1B] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
