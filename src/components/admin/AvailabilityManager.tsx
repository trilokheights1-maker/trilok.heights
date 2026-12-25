import React, { useMemo, useState } from 'react';
import { CalendarX2, CheckCircle2, Lock, Save, Unlock } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AdminPublicConfig,
  AvailabilityDate,
  Booking,
  MAX_STATUS_MESSAGE_LENGTH,
} from '../../types';
import {
  db,
  formatReadableDate,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase';
import { BookingCalendar } from '../BookingCalendar';

interface AvailabilityManagerProps {
  publicConfig: AdminPublicConfig;
  availabilityMap: Record<string, AvailabilityDate>;
  bookings: Booking[];
}

export const AvailabilityManager: React.FC<AvailabilityManagerProps> = ({
  publicConfig,
  availabilityMap,
  bookings,
}) => {
  const [statusMessage, setStatusMessage] = useState(publicConfig.statusMessage);
  const [maxGuests, setMaxGuests] = useState(publicConfig.maxGuests);
  const [blockNote, setBlockNote] = useState('');
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const upcomingConfirmed = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'Confirmed')
        .sort((a, b) => a.checkIn.localeCompare(b.checkIn)),
    [bookings]
  );

  const handleGlobalToggle = async (nextIsOpen: boolean) => {
    setSavingGlobal(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const nextMsg = statusMessage.trim()
        ? statusMessage.trim().slice(0, MAX_STATUS_MESSAGE_LENGTH)
        : nextIsOpen
        ? 'Accepting family and wedding guest accommodation requests.'
        : 'Trilok Heights is currently booked out. Please contact us on WhatsApp for upcoming dates.';

      await setDoc(doc(db, 'adminSettings', 'publicConfig'), {
        isOpen: nextIsOpen,
        statusMessage: nextMsg,
        maxGuests: Math.min(200, Math.max(1, Math.round(Number(maxGuests) || 100))),
        updatedAt: serverTimestamp(),
      });
      setStatusMessage(nextMsg);
      setFeedback(
        nextIsOpen
          ? 'Facility set to OPEN — Currently Accepting Bookings on homepage.'
          : 'Facility set to BOOKED — New booking submissions are paused on homepage.'
      );
      setTimeout(() => setFeedback(''), 4000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setErrorMsg('Please click "Connect Google Account" at the top of the dashboard to update booking availability.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'adminSettings/publicConfig');
      }
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleGlobalToggle(publicConfig.isOpen);
  };

  const handleAdminDateClick = async (dateKey: string) => {
    setErrorMsg('');
    setFeedback('');
    const existing = availabilityMap[dateKey];

    // Confirmed reservations must never be silently overridden from the manual toggle
    if (existing?.type === 'confirmed') {
      setErrorMsg(
        `${formatReadableDate(
          dateKey
        )} is locked by a Confirmed booking. To free it, decline or cancel that booking in Booking Management.`
      );
      return;
    }

    try {
      const dateRef = doc(db, 'availability', dateKey);
      if (existing?.type === 'blocked') {
        await deleteDoc(dateRef);
        setFeedback(`${formatReadableDate(dateKey)} reopened for bookings.`);
      } else {
        await setDoc(dateRef, {
          dateKey,
          type: 'blocked',
          note: blockNote.trim().slice(0, 200) || 'Manually blocked by owner',
          updatedAt: serverTimestamp(),
        });
        setFeedback(`${formatReadableDate(dateKey)} marked as unavailable.`);
      }
      setTimeout(() => setFeedback(''), 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
        setErrorMsg('Please click "Connect Google Account" at the top of the dashboard to update calendar dates.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `availability/${dateKey}`);
      }
    }
  };

  return (
    <div className="space-y-8">
      {/* Global OPEN / BOOKED Master Control */}
      <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Global Availability Switch
            </h2>
            <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">
              Controls whether new requests are accepted on the homepage. Existing confirmed
              reservations remain protected regardless of this switch.
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-xs text-[#64748B] dark:text-[#94A3B8] block">Current Status</span>
            <span
              className={`text-lg font-semibold ${
                publicConfig.isOpen
                  ? 'text-[#166534] dark:text-[#86EFAC]'
                  : 'text-[#991B1B] dark:text-[#FCA5A5]'
              }`}
            >
              {publicConfig.isOpen ? 'Bookings Available' : 'Bookings Closed'}
            </span>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={savingGlobal}
            onClick={() => handleGlobalToggle(true)}
            className={`p-6 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 ${
              publicConfig.isOpen
                ? 'border-[#166534] bg-[#166534]/10 dark:bg-[#166534]/20'
                : 'border-[#E5E2DC] dark:border-[#1F2A3E] hover:border-[#166534]/50'
            }`}
          >
            <div className="flex items-center gap-3 text-[#166534] dark:text-[#86EFAC]">
              <Unlock className="w-6 h-6" />
              <span className="font-display text-2xl font-semibold">Bookings Available</span>
            </div>
            <p className="mt-2 text-sm text-[#0F172A] dark:text-[#E2E8F0] font-medium">
              Open — Accepting New Requests
            </p>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              Displays &ldquo;Currently Accepting Bookings&rdquo; and allows new requests on open dates.
            </p>
          </button>

          <button
            type="button"
            disabled={savingGlobal}
            onClick={() => handleGlobalToggle(false)}
            className={`p-6 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 ${
              !publicConfig.isOpen
                ? 'border-[#991B1B] bg-[#991B1B]/10 dark:bg-[#991B1B]/20'
                : 'border-[#E5E2DC] dark:border-[#1F2A3E] hover:border-[#991B1B]/50'
            }`}
          >
            <div className="flex items-center gap-3 text-[#991B1B] dark:text-[#FCA5A5]">
              <Lock className="w-6 h-6" />
              <span className="font-display text-2xl font-semibold">Bookings Closed</span>
            </div>
            <p className="mt-2 text-sm text-[#0F172A] dark:text-[#E2E8F0] font-medium">
              Closed — Currently Not Available
            </p>
            <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">
              Displays &ldquo;Currently Not Available&rdquo; and disables the customer booking form.
            </p>
          </button>
        </div>

        <form onSubmit={handleSaveSettings} className="mt-6 pt-6 border-t border-[#E5E2DC] dark:border-[#1F2A3E] grid md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-7">
            <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5">
              Homepage Availability Message
            </label>
            <input
              type="text"
              maxLength={MAX_STATUS_MESSAGE_LENGTH}
              value={statusMessage}
              onChange={(e) => setStatusMessage(e.target.value)}
              className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5">
              Max Guests per Request
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={maxGuests}
              onChange={(e) => setMaxGuests(Number(e.target.value) || 1)}
              className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={savingGlobal}
              className="w-full inline-flex items-center justify-center gap-1.5 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-4 py-2 text-sm font-medium cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              Save
            </button>
          </div>
        </form>

        {feedback && (
          <p className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-[#166534] dark:text-[#86EFAC]">
            <CheckCircle2 className="w-4 h-4" />
            {feedback}
          </p>
        )}
        {errorMsg && (
          <p className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
            <CalendarX2 className="w-4 h-4" />
            {errorMsg}
          </p>
        )}
      </div>

      {/* Date-wise Calendar & Upcoming Confirmed Reservations */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div>
            <h3 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Date-Wise Calendar Control
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
              Click any available date to manually block it, or click a blocked date to reopen it.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1">
              Label for newly blocked dates (optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={blockNote}
              onChange={(e) => setBlockNote(e.target.value)}
              placeholder="e.g., Maintenance, Family function"
              className="w-full max-w-sm border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm"
            />
          </div>

          <BookingCalendar
            availabilityMap={availabilityMap}
            mode="admin-toggle"
            onAdminDateClick={handleAdminDateClick}
          />
        </div>

        <div className="lg:col-span-5 border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6">
          <h3 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
            Confirmed Reservations ({upcomingConfirmed.length})
          </h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 mb-4">
            Only confirmed bookings lock dates on the public availability calendar.
          </p>

          {upcomingConfirmed.length === 0 ? (
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-6">
              No confirmed reservations yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E5E2DC] dark:divide-[#1F2A3E]">
              {upcomingConfirmed.map((b) => (
                <div key={b.id} className="py-3.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#0B1220] dark:text-[#F8FAFC]">
                      {b.fullName}
                    </span>
                    <span className="font-mono text-xs text-[#A87E2D] dark:text-[#D9B86A] tabular-nums">
                      {b.bookingCode}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums">
                    {formatReadableDate(b.checkIn)} — {formatReadableDate(b.checkOut)} · {b.guests}{' '}
                    guests
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
