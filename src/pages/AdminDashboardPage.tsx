import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Check,
  Eye,
  Images,
  LayoutDashboard,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Phone,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { signInWithPopup, signOut, User } from 'firebase/auth';
import {
  AdminNotification,
  AdminPublicConfig,
  AvailabilityDate,
  Booking,
  BookingStatus,
  BUSINESS_NAME,
  DEFAULT_PUBLIC_CONFIG,
  GalleryCategory,
  GalleryItem,
  LOGO_URL,
  MAX_ADMIN_NOTE_LENGTH,
} from '../types';
import {
  auth,
  db,
  enumerateNights,
  formatDateKey,
  formatReadableDate,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { logoutAdminSession } from '../lib/api';
import { useTheme } from '../hooks/useTheme';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { GalleryManager } from '../components/admin/GalleryManager';
import { AvailabilityManager } from '../components/admin/AvailabilityManager';
import { AlertsAndAppManager } from '../components/admin/AlertsAndAppManager';

type AdminTab = 'overview' | 'bookings' | 'gallery' | 'availability' | 'alerts';

interface AdminDashboardPageProps {
  fcmConfigured: boolean;
  firebaseUser: User | null;
  onLoggedOut: () => void;
}

const STATUS_FILTERS: ('All' | BookingStatus)[] = [
  'All',
  'Pending',
  'Confirmed',
  'Declined',
  'Cancelled',
];

function statusTextClass(status: BookingStatus): string {
  switch (status) {
    case 'Confirmed':
      return 'text-[#166534] dark:text-[#86EFAC]';
    case 'Declined':
    case 'Cancelled':
      return 'text-[#991B1B] dark:text-[#FCA5A5]';
    default:
      return 'text-[#92400E] dark:text-[#FCD34D]';
  }
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  fcmConfigured,
  firebaseUser,
  onLoggedOut,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Live Firestore Admin Data
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [availabilityMap, setAvailabilityMap] = useState<Record<string, AvailabilityDate>>({});
  const [publicConfig, setPublicConfig] = useState<AdminPublicConfig>(DEFAULT_PUBLIC_CONFIG);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | BookingStatus>('All');

  // Action Modals
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [adminNoteDraft, setAdminNoteDraft] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    type: 'confirm' | 'decline' | 'cancel' | 'delete';
    booking: Booking;
  } | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [togglingAvailability, setTogglingAvailability] = useState(false);
  const [actionFeedback, setActionFeedback] = useState('');
  const [actionError, setActionError] = useState('');
  const [dbAccessError, setDbAccessError] = useState('');
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const isPermissionDenied = (err: unknown): boolean => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err || '');
    return code === 'permission-denied' || msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions');
  };

  const handleConnectGoogle = async () => {
    setConnectingGoogle(true);
    setActionError('');
    try {
      await signInWithPopup(auth, googleProvider);
      setDbAccessError('');
      setActionFeedback('Google account connected. Live booking and gallery sync is active.');
      setTimeout(() => setActionFeedback(''), 4000);
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (!message.includes('popup-closed-by-user')) {
        setActionError('Could not connect Google account. Please allow popups and try again.');
      }
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleQuickAvailabilityChange = async (nextIsOpen: boolean) => {
    setTogglingAvailability(true);
    setActionError('');
    setActionFeedback('');
    try {
      const nextMsg = nextIsOpen
        ? 'Accepting family and wedding guest accommodation requests.'
        : 'Bookings are currently closed. Please contact us on WhatsApp for upcoming dates.';
      await setDoc(doc(db, 'adminSettings', 'publicConfig'), {
        isOpen: nextIsOpen,
        statusMessage: nextMsg,
        maxGuests: publicConfig.maxGuests || 100,
        updatedAt: serverTimestamp(),
      });
      setActionFeedback(
        nextIsOpen
          ? 'Status updated: Bookings Available on the website.'
          : 'Status updated: Bookings Closed on the website.'
      );
      setTimeout(() => setActionFeedback(''), 4000);
    } catch (err) {
      if (isPermissionDenied(err)) {
        setDbAccessError('Connect the authorized owner Google account to save live database changes.');
        setActionError('Connect Google account above to update booking availability.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'adminSettings/publicConfig');
      }
    } finally {
      setTogglingAvailability(false);
    }
  };

  // Read live bookings, gallery, availability, settings & notifications
  useEffect(() => {
    setDbAccessError('');
    const unsubBookings = onSnapshot(
      query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        const rows: Booking[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            bookingCode: String(x.bookingCode || ''),
            fullName: String(x.fullName || ''),
            mobile: String(x.mobile || ''),
            checkIn: String(x.checkIn || ''),
            checkOut: String(x.checkOut || ''),
            nights: typeof x.nights === 'number' ? x.nights : 1,
            guests: typeof x.guests === 'number' ? x.guests : 1,
            requirements: String(x.requirements || ''),
            status: (x.status as BookingStatus) || 'Pending',
            adminNote: x.adminNote ? String(x.adminNote) : '',
            createdAt: x.createdAt,
            updatedAt: x.updatedAt,
          };
        });
        setBookings(rows);
        setDbAccessError('');
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        if (isPermissionDenied(err)) {
          setBookings([]);
          setDbAccessError(
            firebaseUser
              ? `Signed in as ${firebaseUser.email || 'another account'}. Connect an authorized owner Google account to view and edit live customer bookings.`
              : 'Connect the owner Google account once on this device to sync protected customer bookings, availability, and gallery edits.'
          );
          return;
        }
        handleFirestoreError(err, OperationType.LIST, 'bookings');
      }
    );

    const unsubGallery = onSnapshot(
      query(collection(db, 'gallery'), orderBy('order', 'asc'), limit(100)),
      (snap) => {
        setGalleryItems(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              title: String(x.title || ''),
              description: String(x.description || ''),
              category: (x.category as GalleryCategory) || 'Living',
              imageUrl: String(x.imageUrl || ''),
              storagePath: x.storagePath ? String(x.storagePath) : undefined,
              order: typeof x.order === 'number' ? x.order : 0,
              createdAt: x.createdAt,
              updatedAt: x.updatedAt,
            };
          })
        );
      },
      (err) => console.warn('Admin gallery listener error:', err.message)
    );

    const unsubAvail = onSnapshot(
      query(collection(db, 'availability'), limit(365)),
      (snap) => {
        const next: Record<string, AvailabilityDate> = {};
        snap.docs.forEach((d) => {
          const x = d.data() as AvailabilityDate;
          if (x?.dateKey) next[x.dateKey] = x;
        });
        setAvailabilityMap(next);
      },
      (err) => console.warn('Admin availability listener error:', err.message)
    );

    const unsubConfig = onSnapshot(
      doc(db, 'adminSettings', 'publicConfig'),
      (snap) => {
        if (snap.exists()) {
          const x = snap.data();
          setPublicConfig({
            isOpen: typeof x.isOpen === 'boolean' ? x.isOpen : true,
            statusMessage:
              typeof x.statusMessage === 'string'
                ? x.statusMessage
                : DEFAULT_PUBLIC_CONFIG.statusMessage,
            maxGuests: typeof x.maxGuests === 'number' ? x.maxGuests : 100,
          });
        }
      },
      (err) => console.warn('Admin config listener error:', err.message)
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              type: x.type || 'system',
              title: String(x.title || ''),
              message: String(x.message || ''),
              bookingId: x.bookingId ? String(x.bookingId) : undefined,
              read: Boolean(x.read),
              createdAt: x.createdAt,
            };
          })
        );
      },
      (err) => console.warn('Admin notifications listener error:', err.message)
    );

    return () => {
      unsubBookings();
      unsubGallery();
      unsubAvail();
      unsubConfig();
      unsubNotifs();
    };
  }, [firebaseUser?.uid]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Dashboard Metrics (KPI Cards)
  const metrics = useMemo(() => {
    const todayKey = formatDateKey(new Date());
    const total = bookings.length;
    const pending = bookings.filter((b) => b.status === 'Pending').length;
    const confirmed = bookings.filter((b) => b.status === 'Confirmed').length;
    const declined = bookings.filter((b) => b.status === 'Declined').length;
    const upcoming = bookings.filter(
      (b) => b.status === 'Confirmed' && b.checkIn >= todayKey
    ).length;
    const totalGuests = bookings
      .filter((b) => b.status !== 'Declined' && b.status !== 'Cancelled')
      .reduce((acc, b) => acc + b.guests, 0);
    return { total, pending, confirmed, declined, upcoming, totalGuests };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.bookingCode.toLowerCase().includes(q) ||
        b.fullName.toLowerCase().includes(q) ||
        b.mobile.toLowerCase().includes(q) ||
        b.checkIn.includes(q) ||
        b.checkOut.includes(q)
      );
    });
  }, [bookings, searchQuery, statusFilter]);

  const executeBookingAction = async () => {
    if (!pendingAction) return;
    const { type, booking } = pendingAction;
    setActionLoading(true);
    setActionError('');
    setActionFeedback('');

    try {
      const bookingRef = doc(db, 'bookings', booking.id);
      const nights = enumerateNights(booking.checkIn, booking.checkOut);
      const batch = writeBatch(db);

      if (type === 'confirm') {
        // Check overlap against other confirmed reservations or manual blocks
        const conflict = nights.find((dateKey) => {
          const entry = availabilityMap[dateKey];
          return entry && entry.bookingRefId !== booking.id;
        });
        if (conflict) {
          setActionError(
            `Cannot confirm: ${formatReadableDate(
              conflict
            )} is already reserved or manually blocked.`
          );
          setPendingAction(null);
          setActionLoading(false);
          return;
        }

        batch.update(bookingRef, {
          status: 'Confirmed',
          adminNote: adminNoteDraft.trim().slice(0, MAX_ADMIN_NOTE_LENGTH),
          updatedAt: serverTimestamp(),
        });
        nights.forEach((dateKey) => {
          batch.set(doc(db, 'availability', dateKey), {
            dateKey,
            type: 'confirmed',
            bookingRefId: booking.id,
            note: `Booking ${booking.bookingCode}`,
            updatedAt: serverTimestamp(),
          });
        });
        batch.set(doc(collection(db, 'notifications')), {
          type: 'booking_confirmed',
          title: 'Booking Confirmed',
          message: `${booking.fullName} (${booking.bookingCode}) confirmed for ${formatReadableDate(
            booking.checkIn
          )} to ${formatReadableDate(booking.checkOut)}.`,
          bookingId: booking.id,
          read: true,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        setActionFeedback(`Booking ${booking.bookingCode} confirmed and dates locked.`);
      } else if (type === 'decline' || type === 'cancel') {
        const nextStatus: BookingStatus = type === 'decline' ? 'Declined' : 'Cancelled';
        batch.update(bookingRef, {
          status: nextStatus,
          adminNote: adminNoteDraft.trim().slice(0, MAX_ADMIN_NOTE_LENGTH),
          updatedAt: serverTimestamp(),
        });
        // Release availability ONLY for dates owned by this booking
        nights.forEach((dateKey) => {
          if (availabilityMap[dateKey]?.bookingRefId === booking.id) {
            batch.delete(doc(db, 'availability', dateKey));
          }
        });
        batch.set(doc(collection(db, 'notifications')), {
          type: type === 'decline' ? 'booking_declined' : 'booking_cancelled',
          title: `Booking ${nextStatus}`,
          message: `${booking.fullName} (${booking.bookingCode}) marked as ${nextStatus}.`,
          bookingId: booking.id,
          read: true,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        setActionFeedback(`Booking ${booking.bookingCode} marked as ${nextStatus}.`);
      } else if (type === 'delete') {
        batch.delete(bookingRef);
        nights.forEach((dateKey) => {
          if (availabilityMap[dateKey]?.bookingRefId === booking.id) {
            batch.delete(doc(db, 'availability', dateKey));
          }
        });
        await batch.commit();
        setActionFeedback(`Booking ${booking.bookingCode} deleted.`);
      }

      setPendingAction(null);
      setSelectedBooking(null);
      setAdminNoteDraft('');
      setTimeout(() => setActionFeedback(''), 4000);
    } catch (err) {
      if (isPermissionDenied(err)) {
        setPendingAction(null);
        setDbAccessError('Connect the authorized owner Google account to manage customer bookings.');
        setActionError('Connect Google account above to save booking changes.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `bookings/${booking.id}`);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogout = async () => {
    await logoutAdminSession();
    await signOut(auth).catch(() => {});
    onLoggedOut();
  };

  const openDetails = (booking: Booking) => {
    setSelectedBooking(booking);
    setAdminNoteDraft(booking.adminNote || '');
  };

  const whatsappContactLink = (b: Booking) => {
    const cleanPhone = b.mobile.replace(/^\+/, '');
    const fullPhone = cleanPhone.startsWith('91') ? cleanPhone : `91${cleanPhone}`;
    const text =
      b.status === 'Confirmed'
        ? `Hello ${b.fullName}, your booking at Trilok Heights (${b.bookingCode}) from ${formatReadableDate(
            b.checkIn
          )} to ${formatReadableDate(b.checkOut)} is CONFIRMED. We look forward to hosting your family.`
        : `Hello ${b.fullName}, regarding your Trilok Heights booking request (${b.bookingCode}) for ${formatReadableDate(
            b.checkIn
          )} to ${formatReadableDate(b.checkOut)}.`;
    return `https://wa.me/${fullPhone}?text=${encodeURIComponent(text)}`;
  };

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'bookings',
      label: 'Booking Management',
      icon: <ListChecks className="w-4 h-4" />,
      badge: metrics.pending > 0 ? metrics.pending : undefined,
    },
    { id: 'gallery', label: 'Manage Gallery', icon: <Images className="w-4 h-4" /> },
    { id: 'availability', label: 'Availability', icon: <CalendarDays className="w-4 h-4" /> },
    {
      id: 'alerts',
      label: 'Alerts & App',
      icon: <Bell className="w-4 h-4" />,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
  ];

  const renderBookingsTable = (rows: Booking[]) => {
    if (loading) {
      return (
        <div className="p-8 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-10 bg-[#F1EFEA] dark:bg-[#131C31] animate-pulse" />
          ))}
        </div>
      );
    }

    if (rows.length === 0) {
      return (
        <div className="p-10 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
          No booking requests match the current filter.
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E5E2DC] dark:border-[#1F2A3E] text-xs text-[#64748B] dark:text-[#94A3B8]">
              <th className="py-3 px-4 font-medium whitespace-nowrap">Booking ID</th>
              <th className="py-3 px-4 font-medium whitespace-nowrap">Customer Name</th>
              <th className="py-3 px-4 font-medium whitespace-nowrap">Mobile</th>
              <th className="py-3 px-4 font-medium whitespace-nowrap">Check-in</th>
              <th className="py-3 px-4 font-medium whitespace-nowrap">Check-out</th>
              <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Guests</th>
              <th className="py-3 px-4 font-medium whitespace-nowrap">Status</th>
              <th className="py-3 px-4 font-medium whitespace-nowrap">Requested</th>
              <th className="py-3 px-4 font-medium text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5E2DC] dark:divide-[#1F2A3E]">
            {rows.map((b) => {
              const reqDate = b.createdAt?.toDate
                ? b.createdAt.toDate().toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                  })
                : '—';
              return (
                <tr
                  key={b.id}
                  className="hover:bg-[#F8F6F2] dark:hover:bg-[#131C31]/70 transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap text-[#0B1220] dark:text-[#D9B86A]">
                    {b.bookingCode}
                  </td>
                  <td className="py-3 px-4 font-medium whitespace-nowrap">{b.fullName}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                    {b.mobile}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                    {formatReadableDate(b.checkIn)}
                  </td>
                  <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                    {formatReadableDate(b.checkOut)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">{b.guests}</td>
                  <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${statusTextClass(b.status)}`}>
                    {b.status}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                    {reqDate}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openDetails(b)}
                        title="View details"
                        className="p-1.5 border border-[#E5E2DC] dark:border-[#1F2A3E] hover:bg-[#F1EFEA] dark:hover:bg-[#1E2B45] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {b.status !== 'Confirmed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNoteDraft(b.adminNote || '');
                            setPendingAction({ type: 'confirm', booking: b });
                          }}
                          title="Confirm booking"
                          className="p-1.5 border border-[#166534]/40 text-[#166534] dark:text-[#86EFAC] hover:bg-[#166534]/10 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {b.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNoteDraft(b.adminNote || '');
                            setPendingAction({ type: 'decline', booking: b });
                          }}
                          title="Decline booking"
                          className="p-1.5 border border-[#991B1B]/40 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <a
                        href={whatsappContactLink(b)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Contact on WhatsApp"
                        className="p-1.5 border border-[#1F7A4D]/40 text-[#1F7A4D] dark:text-[#86EFAC] hover:bg-[#1F7A4D]/10"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setPendingAction({ type: 'delete', booking: b })}
                        title="Delete booking"
                        className="p-1.5 border border-[#991B1B]/30 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex site-bg text-[#0F172A] dark:text-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[#C9A14A]/25 dark:border-[#1F2A3E] bg-[#0B1220] text-[#E2E8F0]">
        <div className="p-6 border-b border-[#1E2B45]">
          <Link to="/" className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full overflow-hidden ring-1 ring-[#D9B86A]/75 bg-[#0B1220] shrink-0 block">
              <img
                src={LOGO_URL}
                alt={BUSINESS_NAME}
                className="w-full h-full object-cover scale-[1.04]"
                referrerPolicy="no-referrer"
              />
            </span>
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold tracking-wider text-white truncate">
                {BUSINESS_NAME}
              </p>
              <p className="text-[11px] text-[#E8D097]">Admin Dashboard</p>
            </div>
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'bg-[#D9B86A] text-[#0B1220]'
                  : 'text-[#CBD5E1] hover:bg-[#131C31] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                <span className="whitespace-nowrap">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-xs font-mono tabular-nums ${
                    activeTab === item.id ? 'text-[#0B1220]' : 'text-[#D9B86A]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-[#1E2B45] space-y-2">
          <Link
            to="/"
            className="block w-full text-center text-xs text-[#94A3B8] hover:text-[#D9B86A] py-2"
          >
            View Public Website
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 border border-[#334155] hover:border-[#FCA5A5] hover:text-[#FCA5A5] py-2 text-xs font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-[#0B1220] text-[#E2E8F0] flex flex-col">
            <div className="p-5 border-b border-[#1E2B45] flex items-center justify-between">
              <span className="font-display text-xl font-semibold text-white">{BUSINESS_NAME}</span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1 text-[#CBD5E1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium ${
                    activeTab === item.id
                      ? 'bg-[#D9B86A] text-[#0B1220]'
                      : 'text-[#CBD5E1] hover:bg-[#131C31]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    {item.label}
                  </span>
                  {item.badge !== undefined && <span className="font-mono text-xs">{item.badge}</span>}
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-[#1E2B45]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 border border-[#334155] py-2 text-xs font-medium text-[#FCA5A5]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 border-b border-[#E5E2DC] dark:border-[#1F2A3E] bg-white/95 dark:bg-[#101726]/95 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 text-[#0F172A] dark:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm font-medium text-[#475569] dark:text-[#94A3B8] truncate">
              Trilok Heights Admin
              <span className="mx-2 opacity-50">/</span>
              <span className="text-[#0B1220] dark:text-[#F8FAFC] font-semibold">
                {navItems.find((n) => n.id === activeTab)?.label}
              </span>
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 text-[#475569] dark:text-[#CBD5E1] hover:text-[#0B1220] dark:hover:text-[#D9B86A] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 border border-[#E5E2DC] dark:border-[#1F2A3E] px-3 py-1.5 text-xs font-medium hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Database Sync Banner for Password-Only Sessions */}
        {dbAccessError && (
          <div className="px-4 sm:px-8 pt-5">
            <div className="rounded-xl border border-[#C9A14A]/50 bg-[#C9A14A]/10 dark:bg-[#131C31] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-[#0B1220] dark:text-[#F8FAFC]">
                <ShieldCheck className="w-4 h-4 text-[#A87E2D] dark:text-[#D9B86A] shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm leading-relaxed">{dbAccessError}</p>
              </div>
              <button
                type="button"
                disabled={connectingGoogle}
                onClick={handleConnectGoogle}
                className="shrink-0 rounded-lg bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {connectingGoogle
                  ? 'Connecting...'
                  : firebaseUser
                  ? 'Switch Google Account'
                  : 'Connect Google Account'}
              </button>
            </div>
          </div>
        )}

        {/* Feedback Banner */}
        {(actionFeedback || actionError) && (
          <div className="px-4 sm:px-8 pt-5">
            {actionFeedback && (
              <div className="border border-[#166534]/35 bg-[#166534]/10 text-[#14532D] dark:text-[#BBF7D0] px-4 py-3 text-sm">
                {actionFeedback}
              </div>
            )}
            {actionError && (
              <div className="border border-[#991B1B]/35 bg-[#991B1B]/10 text-[#7F1D1D] dark:text-[#FECACA] px-4 py-3 text-sm">
                {actionError}
              </div>
            )}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-8">
          {activeTab === 'overview' && (
            <>
              {/* Quick Owner Controls: Bookings Status + Gallery */}
              <div className="rounded-2xl border border-[#C9A14A]/40 dark:border-[#C9A14A]/30 bg-white dark:bg-[#101726] p-5 sm:p-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div>
                    <h2 className="font-display text-2xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
                      Quick Controls
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
                      Current website status:{' '}
                      <strong
                        className={
                          publicConfig.isOpen
                            ? 'text-[#166534] dark:text-[#86EFAC]'
                            : 'text-[#991B1B] dark:text-[#FCA5A5]'
                        }
                      >
                        {publicConfig.isOpen ? 'Bookings Available' : 'Bookings Closed'}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={togglingAvailability || publicConfig.isOpen}
                      onClick={() => handleQuickAvailabilityChange(true)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${
                        publicConfig.isOpen
                          ? 'bg-[#166534] border-[#166534] text-white'
                          : 'border-[#166534]/40 text-[#166534] dark:text-[#86EFAC] hover:bg-[#166534]/10'
                      }`}
                    >
                      <Unlock className="w-4 h-4" />
                      Bookings Available
                    </button>

                    <button
                      type="button"
                      disabled={togglingAvailability || !publicConfig.isOpen}
                      onClick={() => handleQuickAvailabilityChange(false)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${
                        !publicConfig.isOpen
                          ? 'bg-[#991B1B] border-[#991B1B] text-white'
                          : 'border-[#991B1B]/40 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10'
                      }`}
                    >
                      <Lock className="w-4 h-4" />
                      Bookings Closed
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('gallery')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Images className="w-4 h-4" />
                      Add / Edit Images
                    </button>
                  </div>
                </div>
              </div>

              {/* 6 Overview KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                {[
                  { label: 'Total Booking Requests', value: metrics.total },
                  { label: 'Pending Bookings', value: metrics.pending, accent: true },
                  { label: 'Confirmed Bookings', value: metrics.confirmed },
                  { label: 'Declined Bookings', value: metrics.declined },
                  { label: 'Upcoming Check-ins', value: metrics.upcoming },
                  { label: 'Total Registered Guests', value: metrics.totalGuests },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-5"
                  >
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{kpi.label}</p>
                    <p
                      className={`mt-2 font-display text-4xl font-semibold tabular-nums ${
                        kpi.accent
                          ? 'text-[#A87E2D] dark:text-[#D9B86A]'
                          : 'text-[#0B1220] dark:text-[#F8FAFC]'
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Recent Booking Requests */}
              <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726]">
                <div className="p-5 border-b border-[#E5E2DC] dark:border-[#1F2A3E] flex items-center justify-between gap-4">
                  <h2 className="font-display text-2xl font-semibold">Recent Booking Requests</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('bookings')}
                    className="text-xs font-medium text-[#A87E2D] dark:text-[#D9B86A] hover:underline cursor-pointer"
                  >
                    View all bookings
                  </button>
                </div>
                {renderBookingsTable(bookings.slice(0, 8))}
              </div>
            </>
          )}

          {activeTab === 'bookings' && (
            <div className="space-y-5">
              {/* Search & Segmented Status Filter */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, phone, booking ID, date..."
                    className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-white dark:bg-[#101726] pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-[#A87E2D]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EAE7E0] dark:bg-[#101726] border border-[#E5E2DC] dark:border-[#1F2A3E]">
                  {STATUS_FILTERS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === st
                          ? 'bg-white dark:bg-[#1E2B45] text-[#0B1220] dark:text-[#D9B86A] shadow-xs'
                          : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0B1220] dark:hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726]">
                {renderBookingsTable(filteredBookings)}
              </div>
            </div>
          )}

          {activeTab === 'gallery' && <GalleryManager items={galleryItems} />}

          {activeTab === 'availability' && (
            <AvailabilityManager
              publicConfig={publicConfig}
              availabilityMap={availabilityMap}
              bookings={bookings}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsAndAppManager
              notifications={notifications}
              fcmConfigured={fcmConfigured}
              onOpenBooking={(bookingId) => {
                setActiveTab('bookings');
                const found = bookings.find((b) => b.id === bookingId);
                if (found) openDetails(found);
              }}
            />
          )}
        </main>
      </div>

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 sm:p-7 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#A87E2D] dark:text-[#D9B86A] tabular-nums">
                  {selectedBooking.bookingCode}
                </p>
                <h3 className="mt-1 font-display text-3xl font-semibold">
                  {selectedBooking.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="p-1 text-[#64748B] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-4 py-4 border-y border-[#E5E2DC] dark:border-[#1F2A3E] text-sm">
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Status</dt>
                <dd className={`mt-0.5 font-semibold ${statusTextClass(selectedBooking.status)}`}>
                  {selectedBooking.status}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Mobile Number</dt>
                <dd className="mt-0.5 font-mono tabular-nums">{selectedBooking.mobile}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Check-in</dt>
                <dd className="mt-0.5 tabular-nums">
                  {formatReadableDate(selectedBooking.checkIn)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Check-out</dt>
                <dd className="mt-0.5 tabular-nums">
                  {formatReadableDate(selectedBooking.checkOut)} ({selectedBooking.nights} nights)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Guests</dt>
                <dd className="mt-0.5 tabular-nums">{selectedBooking.guests}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Contact</dt>
                <dd className="mt-0.5 flex items-center gap-3">
                  <a
                    href={`tel:${selectedBooking.mobile}`}
                    className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call
                  </a>
                  <a
                    href={whatsappContactLink(selectedBooking)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1F7A4D] dark:text-[#86EFAC] hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                </dd>
              </div>
              {selectedBooking.requirements && (
                <div className="col-span-2">
                  <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Customer Requirements
                  </dt>
                  <dd className="mt-1 text-sm text-[#0F172A] dark:text-[#E2E8F0]">
                    {selectedBooking.requirements}
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-4">
              <label className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1">
                Internal Admin Note
              </label>
              <textarea
                rows={2}
                maxLength={MAX_ADMIN_NOTE_LENGTH}
                value={adminNoteDraft}
                onChange={(e) => setAdminNoteDraft(e.target.value)}
                placeholder="Advance paid, room allotment, arrival notes..."
                className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setPendingAction({ type: 'delete', booking: selectedBooking })
                }
                className="px-3.5 py-2 text-xs font-medium border border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10 cursor-pointer"
              >
                Delete
              </button>

              <div className="flex flex-wrap gap-2">
                {selectedBooking.status === 'Confirmed' && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAction({ type: 'cancel', booking: selectedBooking })
                    }
                    className="px-4 py-2 text-xs font-medium border border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10 cursor-pointer"
                  >
                    Cancel Booking
                  </button>
                )}
                {selectedBooking.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAction({ type: 'decline', booking: selectedBooking })
                    }
                    className="px-4 py-2 text-xs font-medium border border-[#991B1B]/35 text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#991B1B]/10 cursor-pointer"
                  >
                    Decline
                  </button>
                )}
                {selectedBooking.status !== 'Confirmed' && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAction({ type: 'confirm', booking: selectedBooking })
                    }
                    className="px-5 py-2 text-xs font-semibold bg-[#166534] text-white hover:opacity-90 cursor-pointer"
                  >
                    Confirm Booking
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Action Dialog */}
      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'confirm'
            ? 'Confirm Booking'
            : pendingAction?.type === 'decline'
            ? 'Decline Booking'
            : pendingAction?.type === 'cancel'
            ? 'Cancel Confirmed Booking'
            : 'Delete Booking'
        }
        description={
          pendingAction?.type === 'confirm'
            ? `Confirm ${pendingAction.booking.fullName}'s stay (${formatReadableDate(
                pendingAction.booking.checkIn
              )} to ${formatReadableDate(
                pendingAction.booking.checkOut
              )})? These dates will be locked on the public availability calendar.`
            : pendingAction?.type === 'decline'
            ? `Decline ${pendingAction.booking.fullName}'s request? It will stay in booking history.`
            : pendingAction?.type === 'cancel'
            ? `Cancel ${pendingAction.booking.fullName}'s confirmed stay? Its reserved dates will be reopened.`
            : `Permanently delete booking ${pendingAction?.booking.bookingCode}? Any reserved dates linked to it will be released.`
        }
        confirmLabel={
          pendingAction?.type === 'confirm'
            ? 'Confirm & Lock Dates'
            : pendingAction?.type === 'decline'
            ? 'Decline'
            : pendingAction?.type === 'cancel'
            ? 'Cancel Stay'
            : 'Delete'
        }
        destructive={pendingAction?.type !== 'confirm'}
        loading={actionLoading}
        onConfirm={executeBookingAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
};
