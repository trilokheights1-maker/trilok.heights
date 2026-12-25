import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Navigation,
  Phone,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  AdminPublicConfig,
  AvailabilityDate,
  BUSINESS_NAME,
  DEFAULT_PUBLIC_CONFIG,
  DEFAULT_SHOWCASE_GALLERY,
  GALLERY_CATEGORIES,
  GalleryCategory,
  GalleryItem,
  GOOGLE_MAPS_URL,
  HERO_IMAGE_URL,
  INDIAN_MOBILE_PATTERN,
  MAX_NAME_LENGTH,
  MAX_REQUIREMENTS_LENGTH,
  OWNER_PHONE_DISPLAY,
  TELUGU_TAGLINE,
  WHATSAPP_URL,
} from '../types';
import {
  db,
  enumerateNights,
  formatReadableDate,
  generateBookingCode,
  handleFirestoreError,
  normalizeIndianMobile,
  OperationType,
} from '../lib/firebase';
import { dispatchBookingPushNotification } from '../lib/api';
import { useTheme } from '../hooks/useTheme';
import { LogoMark } from '../components/LogoMark';
import { FloatingWhatsApp } from '../components/FloatingWhatsApp';
import { SafeImage } from '../components/SafeImage';
import { BookingCalendar } from '../components/BookingCalendar';

interface SubmittedBookingSummary {
  bookingCode: string;
  fullName: string;
  mobile: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  requirements: string;
}

const HIGHLIGHTS = [
  {
    num: '01',
    title: 'Spacious Family Suites',
    text: 'Air-conditioned bedrooms prepared with fresh linens, ample storage, and calm acoustics for elders and children alike.',
  },
  {
    num: '02',
    title: 'Dedicated Gathering Spaces',
    text: 'Sunlit living lounges and a shared dining hall designed to keep close relatives connected throughout every ritual.',
  },
  {
    num: '03',
    title: 'Effortless Arrival & Parking',
    text: 'Direct driveway access and smooth check-in coordination for families travelling from out of town.',
  },
  {
    num: '04',
    title: 'Warm Personal Hospitality',
    text: 'Direct communication with the host family before and during your stay—from early morning readiness to extra seating.',
  },
];

export const HomePage: React.FC = () => {
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Live Firestore public state
  const [publicConfig, setPublicConfig] = useState<AdminPublicConfig>(DEFAULT_PUBLIC_CONFIG);
  const [availabilityMap, setAvailabilityMap] = useState<Record<string, AvailabilityDate>>({});
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(true);

  // Gallery filter & lightbox
  const [activeCategory, setActiveCategory] = useState<'All' | GalleryCategory>('All');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Booking form state
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guests, setGuests] = useState(6);
  const [requirements, setRequirements] = useState('');
  const [formError, setFormError] = useState('');
  const [calendarError, setCalendarError] = useState('');
  const [reviewStep, setReviewStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedBooking, setSubmittedBooking] = useState<SubmittedBookingSummary | null>(null);

  // Subscribe to global OPEN / BOOKED configuration
  useEffect(() => {
    const configRef = doc(db, 'adminSettings', 'publicConfig');
    const unsub = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPublicConfig({
            isOpen: typeof d.isOpen === 'boolean' ? d.isOpen : true,
            statusMessage:
              typeof d.statusMessage === 'string'
                ? d.statusMessage
                : DEFAULT_PUBLIC_CONFIG.statusMessage,
            maxGuests: typeof d.maxGuests === 'number' ? d.maxGuests : 100,
          });
        } else {
          setPublicConfig(DEFAULT_PUBLIC_CONFIG);
        }
      },
      (err) => {
        console.warn('Public config listener warning:', err.message);
      }
    );
    return unsub;
  }, []);

  // Subscribe to non-PII availability dates
  useEffect(() => {
    const q = query(collection(db, 'availability'), limit(365));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, AvailabilityDate> = {};
        snap.docs.forEach((docSnap) => {
          const d = docSnap.data() as AvailabilityDate;
          if (d?.dateKey) next[d.dateKey] = d;
        });
        setAvailabilityMap(next);
      },
      (err) => {
        console.warn('Availability listener warning:', err.message);
      }
    );
    return unsub;
  }, []);

  // Subscribe to dynamic gallery items from Firestore / Firebase Storage
  useEffect(() => {
    const q = query(collection(db, 'gallery'), orderBy('order', 'asc'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows: GalleryItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            title: String(d.title || ''),
            description: String(d.description || ''),
            category: (d.category as GalleryCategory) || 'Living',
            imageUrl: String(d.imageUrl || ''),
            storagePath: d.storagePath ? String(d.storagePath) : undefined,
            order: typeof d.order === 'number' ? d.order : 0,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };
        });
        setGalleryItems(rows);
        setGalleryLoading(false);
      },
      (err) => {
        console.warn('Gallery listener warning:', err.message);
        setGalleryLoading(false);
      }
    );
    return unsub;
  }, []);

  // Display Firestore gallery when populated, otherwise showcase local photos
  const displayGallery = useMemo<GalleryItem[]>(() => {
    if (galleryItems.length > 0) return galleryItems;
    return DEFAULT_SHOWCASE_GALLERY.map((item, idx) => ({
      ...item,
      id: `showcase-${idx}`,
    }));
  }, [galleryItems]);

  const filteredGallery = useMemo(() => {
    if (activeCategory === 'All') return displayGallery;
    return displayGallery.filter((item) => item.category === activeCategory);
  }, [displayGallery, activeCategory]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % filteredGallery.length
        );
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + filteredGallery.length) % filteredGallery.length
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, filteredGallery.length]);

  const selectedNights = useMemo(() => {
    if (!checkIn || !checkOut || checkOut <= checkIn) return 0;
    return enumerateNights(checkIn, checkOut).length;
  }, [checkIn, checkOut]);

  const handleReviewBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!publicConfig.isOpen) {
      setFormError('Bookings are currently paused. Please reach out on WhatsApp for inquiries.');
      return;
    }

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > MAX_NAME_LENGTH) {
      setFormError('Please enter your full name (2 to 100 characters).');
      return;
    }

    const normalizedMobile = normalizeIndianMobile(mobile);
    if (!INDIAN_MOBILE_PATTERN.test(normalizedMobile)) {
      setFormError('Please enter a valid 10-digit Indian mobile number (starting with 6–9).');
      return;
    }

    if (!checkIn || !checkOut) {
      setFormError('Please select both check-in and check-out dates on the calendar.');
      return;
    }

    if (checkOut <= checkIn) {
      setFormError('Check-out date must be later than the check-in date.');
      return;
    }

    const nights = enumerateNights(checkIn, checkOut);
    if (nights.length < 1 || nights.length > 60) {
      setFormError('Stay duration must be between 1 and 60 nights.');
      return;
    }

    const conflict = nights.find((d) => Boolean(availabilityMap[d]));
    if (conflict) {
      setFormError(
        `Your selected dates include an unavailable date (${formatReadableDate(conflict)}). Please adjust your stay.`
      );
      return;
    }

    if (!Number.isFinite(guests) || guests < 1 || guests > publicConfig.maxGuests) {
      setFormError(`Number of guests must be between 1 and ${publicConfig.maxGuests}.`);
      return;
    }

    if (requirements.trim().length > MAX_REQUIREMENTS_LENGTH) {
      setFormError(`Additional requirements must be under ${MAX_REQUIREMENTS_LENGTH} characters.`);
      return;
    }

    setReviewStep(true);
  };

  const handleSubmitBooking = async () => {
    setFormError('');
    setSubmitting(true);

    try {
      const normalizedMobile = normalizeIndianMobile(mobile);
      const nights = enumerateNights(checkIn, checkOut);

      // Re-verify live availability directly from Firestore to prevent race-condition double bookings
      const availSnap = await getDocs(query(collection(db, 'availability'), limit(365)));
      const liveUnavailable = new Set<string>();
      availSnap.forEach((d) => {
        const key = d.data()?.dateKey;
        if (typeof key === 'string') liveUnavailable.add(key);
      });
      const conflict = nights.find((n) => liveUnavailable.has(n));
      if (conflict) {
        setReviewStep(false);
        setFormError(
          `Sorry, ${formatReadableDate(conflict)} was just reserved. Please choose different dates.`
        );
        setSubmitting(false);
        return;
      }

      const bookingCode = generateBookingCode();
      const bookingRef = doc(collection(db, 'bookings'));
      const notifRef = doc(collection(db, 'notifications'));
      const trimmedName = fullName.trim().slice(0, MAX_NAME_LENGTH);
      const trimmedReq = requirements.trim().slice(0, MAX_REQUIREMENTS_LENGTH);

      const batch = writeBatch(db);
      batch.set(bookingRef, {
        bookingCode,
        fullName: trimmedName,
        mobile: normalizedMobile,
        checkIn,
        checkOut,
        nights: nights.length,
        guests: Math.round(guests),
        requirements: trimmedReq,
        status: 'Pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(notifRef, {
        type: 'new_booking',
        title: 'New Booking Request',
        message: `${trimmedName} requested ${formatReadableDate(checkIn)} to ${formatReadableDate(
          checkOut
        )} (${Math.round(guests)} guests · ${bookingCode})`,
        bookingId: bookingRef.id,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      // Trigger optional server-side FCM push notification hook (non-blocking)
      void dispatchBookingPushNotification({
        bookingCode,
        fullName: trimmedName,
        checkIn,
        checkOut,
      });

      setSubmittedBooking({
        bookingCode,
        fullName: trimmedName,
        mobile: normalizedMobile,
        checkIn,
        checkOut,
        nights: nights.length,
        guests: Math.round(guests),
        requirements: trimmedReq,
      });
      setReviewStep(false);
      setFullName('');
      setMobile('');
      setCheckIn('');
      setCheckOut('');
      setGuests(6);
      setRequirements('');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, 'bookings');
      } catch {
        setFormError(
          'Unable to submit your request right now. Please confirm availability or contact us directly on WhatsApp.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const confirmationWhatsAppHref = submittedBooking
    ? `${WHATSAPP_URL}?text=${encodeURIComponent(
        `Hello Trilok Heights, I just submitted a booking request.\nBooking ID: ${submittedBooking.bookingCode}\nName: ${submittedBooking.fullName}\nDates: ${formatReadableDate(
          submittedBooking.checkIn
        )} to ${formatReadableDate(submittedBooking.checkOut)}\nGuests: ${submittedBooking.guests}`
      )}`
    : WHATSAPP_URL;

  return (
    <div className="min-h-screen site-bg text-[#0F172A] dark:text-[#F8FAFC] transition-colors duration-200">
      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-30 border-b border-[#C9A14A]/25 dark:border-[#C9A14A]/20 bg-[#F6F1E7]/90 dark:bg-[#080D18]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark (5-click hidden admin trigger) */}
          <LogoMark
            variant="wordmark"
            enableAdminTrigger
            className="text-[#0B1220] dark:text-[#F8FAFC]"
          />

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569] dark:text-[#CBD5E1]"
          >
            <a
              href="#about"
              className="hover:text-[#0B1220] dark:hover:text-[#D9B86A] transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#gallery"
              className="hover:text-[#0B1220] dark:hover:text-[#D9B86A] transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
            <a
              href="#booking"
              className="hover:text-[#0B1220] dark:hover:text-[#D9B86A] transition-colors whitespace-nowrap shrink-0"
            >
              Booking
            </a>
            <a
              href="#location"
              className="hover:text-[#0B1220] dark:hover:text-[#D9B86A] transition-colors whitespace-nowrap shrink-0"
            >
              Location
            </a>
          </nav>

          {/* Zone 3: Theme Switch & Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 text-[#475569] dark:text-[#CBD5E1] hover:text-[#0B1220] dark:hover:text-[#D9B86A] transition-colors cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <a
              href="#booking"
              className="hidden sm:inline-flex items-center bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-4 py-2 text-xs font-semibold tracking-wide hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              Book Your Stay
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle menu"
              className="md:hidden p-2 text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="md:hidden border-t border-[#E5E2DC] dark:border-[#1F2A3E] bg-[#FCFCFB] dark:bg-[#090D16] px-5 py-4 space-y-3"
            >
              {[
                { label: 'About', href: '#about' },
                { label: 'Gallery', href: '#gallery' },
                { label: 'Booking', href: '#booking' },
                { label: 'Location', href: '#location' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-2 text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] border-b border-[#E5E2DC]/60 dark:border-[#1F2A3E]/60"
                >
                  {link.label}
                </a>
              ))}
              <a
                href="#booking"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full text-center bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] py-2.5 text-sm font-semibold mt-2"
              >
                Book Your Stay
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Hero Section */}
      <section className="relative min-h-[600px] lg:min-h-[84vh] flex items-center justify-center overflow-hidden bg-[#0B1220]">
        <SafeImage
          src={HERO_IMAGE_URL}
          alt="Trilok Heights luxury wedding guest living lounge"
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover"
        />
        {/* Measured contrast scrim for crisp legibility */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#090D16]/90 via-[#090D16]/60 to-[#090D16]/45"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 py-20 text-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="flex flex-col items-center"
          >
            <LogoMark variant="emblem" enableAdminTrigger />

            <p className="mt-5 text-sm font-medium tracking-[0.18em] text-[#E8D097]">
              {TELUGU_TAGLINE}
              <span className="mx-2.5 opacity-60" aria-hidden="true">
                ·
              </span>
              {publicConfig.isOpen
                ? 'Currently Accepting Bookings'
                : 'Currently Not Available'}
            </p>

            <h1
              className="mt-5 font-display text-4xl sm:text-5xl lg:text-6xl font-semibold text-white leading-[1.08] tracking-tight max-w-3xl"
              style={{ textWrap: 'balance' }}
            >
              A Comfortable Stay for Every Special Occasion.
            </h1>

            <p className="mt-5 text-base sm:text-lg text-[#E2E8F0] leading-relaxed max-w-2xl">
              Your home away from home for weddings, celebrations and family gatherings.
            </p>

            <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
              <a
                href="#booking"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#D9B86A] hover:bg-[#E8D097] text-[#0B1220] px-7 py-3.5 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <CalendarCheck className="w-4 h-4 shrink-0" />
                <span>Book Your Stay</span>
              </a>
              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 border border-white/50 text-white hover:bg-white/10 px-7 py-3.5 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <MapPin className="w-4 h-4 shrink-0" />
                <span>Visit Location</span>
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* About Section */}
      <section
        id="about"
        className="border-b border-[#C9A14A]/20 dark:border-[#1F2A3E] section-tinted"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-28">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold tracking-[0.14em] text-[#A87E2D] dark:text-[#D9B86A]">
                About Trilok Heights
              </p>
              <h2
                className="mt-3 font-display text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#0B1220] dark:text-[#F8FAFC] leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Refined hospitality built around family celebrations.
              </h2>
              <p className="mt-5 text-base leading-relaxed text-[#475569] dark:text-[#CBD5E1] max-w-xl">
                Trilok Heights is a dedicated wedding guest accommodation ({TELUGU_TAGLINE}) crafted
                for families, relatives, and out-of-town visitors attending marriages and milestone
                gatherings. Every room and shared lounge is arranged for unhurried mornings, peaceful
                rest between ceremonies, and effortless hosting.
              </p>
            </div>

            <div className="mt-10 grid sm:grid-cols-2 gap-x-8 gap-y-7 pt-8 border-t border-[#E5E2DC] dark:border-[#1F2A3E]">
              {HIGHLIGHTS.map((item) => (
                <div key={item.num}>
                  <h3 className="text-sm font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
                    <span className="font-mono text-xs text-[#A87E2D] dark:text-[#D9B86A] mr-2 tabular-nums">
                      {item.num}.
                    </span>
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#475569] dark:text-[#94A3B8]">
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[380px] lg:min-h-[520px] overflow-hidden rounded-2xl border border-[#C9A14A]/40 dark:border-[#C9A14A]/30 bg-[#F1EFEA] dark:bg-[#101726] p-2.5">
              <SafeImage
                src="/assets/aistudio/Screenshot_20261225_052754_Maps_736a3369.jpg"
                alt="Trilok Heights air-conditioned guest bedroom suite"
                className="w-full h-full object-cover rounded-xl"
              />
            </div>
          </div>
        </div>
        </div>
      </section>

      {/* Gallery Section */}
      <section
        id="gallery"
        className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-28 border-b border-[#C9A14A]/20 dark:border-[#1F2A3E]"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-[#A87E2D] dark:text-[#D9B86A]">
              Photo Gallery
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Spaces prepared for your guests
            </h2>
          </div>

          {/* Interactive Category Filter Controls */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1EFEA] dark:bg-[#101726] border border-[#E5E2DC] dark:border-[#1F2A3E] w-fit">
            {(['All', ...GALLERY_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeCategory === cat
                    ? 'bg-white dark:bg-[#1E2B45] text-[#0B1220] dark:text-[#D9B86A] shadow-xs'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0B1220] dark:hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {galleryLoading ? (
          <div className="grid grid-cols-2 gap-3.5 sm:gap-6">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="aspect-[4/5] rounded-2xl bg-[#F1EFEA] dark:bg-[#101726] animate-pulse border border-[#C9A14A]/30 dark:border-[#1F2A3E]"
              />
            ))}
          </div>
        ) : filteredGallery.length === 0 ? (
          <div className="rounded-2xl border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-12 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
            No photographs in this category yet. Select &ldquo;All&rdquo; to explore the property.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:gap-6">
            {filteredGallery.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group flex flex-col text-left rounded-2xl border border-[#C9A14A]/45 dark:border-[#C9A14A]/35 bg-white dark:bg-[#101726] p-2 sm:p-3 overflow-hidden shadow-xs hover:border-[#A87E2D] dark:hover:border-[#D9B86A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A14A] cursor-pointer"
              >
                <div className="w-full aspect-[4/5] overflow-hidden rounded-xl bg-[#F1EFEA] dark:bg-[#131C31]">
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="pt-3 pb-1 px-1">
                  <div className="text-[11px] font-medium text-[#A87E2D] dark:text-[#D9B86A]">
                    {item.category}
                  </div>
                  <h3 className="mt-0.5 font-display text-base sm:text-xl font-semibold leading-snug text-[#0B1220] dark:text-[#F8FAFC]">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="mt-1 text-[11px] sm:text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8] line-clamp-2">
                      {item.description}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Booking System Section */}
      <section
        id="booking"
        className="border-b border-[#C9A14A]/20 dark:border-[#1F2A3E] section-tinted"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-28">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold tracking-[0.14em] text-[#A87E2D] dark:text-[#D9B86A]">
            Reservations
          </p>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
            Request your stay dates
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
            Choose your preferred check-in and check-out dates and share your guest count. All
            requests are personally reviewed and confirmed by the Trilok Heights host team to
            guarantee zero double bookings.
          </p>
        </div>

        {/* Global OPEN / BOOKED Status Banner */}
        <div
          className={`mb-8 border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            publicConfig.isOpen
              ? 'border-[#166534]/30 bg-[#166534]/6 dark:bg-[#166534]/12 text-[#14532D] dark:text-[#BBF7D0]'
              : 'border-[#991B1B]/35 bg-[#991B1B]/8 dark:bg-[#991B1B]/18 text-[#7F1D1D] dark:text-[#FECACA]'
          }`}
        >
          <div>
            <p className="text-sm font-semibold">
              {publicConfig.isOpen
                ? 'Currently Accepting Bookings'
                : 'Currently Not Available'}
            </p>
            <p className="mt-0.5 text-sm opacity-90">
              {publicConfig.isOpen
                ? publicConfig.statusMessage ||
                  'Select open dates below to submit your accommodation request.'
                : publicConfig.statusMessage ||
                  'Trilok Heights is currently booked out. Please contact us on WhatsApp for upcoming dates.'}
            </p>
          </div>
          {!publicConfig.isOpen && (
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 bg-[#1F7A4D] text-white px-5 py-2.5 text-sm font-medium shrink-0 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              Chat on WhatsApp
            </a>
          )}
        </div>

        {submittedBooking ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl border border-[#C9A14A]/50 bg-white dark:bg-[#101726] p-8 sm:p-10"
          >
            <div className="flex items-center gap-3 text-[#166534] dark:text-[#86EFAC]">
              <CheckCircle2 className="w-7 h-7 shrink-0" />
              <h3 className="font-display text-3xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
                Booking Request Received
              </h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
              Thank you, <strong className="text-[#0B1220] dark:text-white">{submittedBooking.fullName}</strong>.
              Your reservation request has been saved with status{' '}
              <strong className="text-[#92400E] dark:text-[#FCD34D]">Pending</strong>. Your booking
              will be confirmed once our team reviews availability and approves it.
            </p>

            <dl className="mt-6 grid sm:grid-cols-2 gap-4 py-5 border-y border-[#E5E2DC] dark:border-[#1F2A3E] text-sm">
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Booking ID</dt>
                <dd className="mt-1 font-mono font-semibold text-[#0B1220] dark:text-[#D9B86A] tabular-nums">
                  {submittedBooking.bookingCode}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Status</dt>
                <dd className="mt-1 font-semibold text-[#92400E] dark:text-[#FCD34D]">
                  Pending Admin Approval
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Check-in</dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {formatReadableDate(submittedBooking.checkIn)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Check-out</dt>
                <dd className="mt-1 font-medium tabular-nums">
                  {formatReadableDate(submittedBooking.checkOut)} ({submittedBooking.nights}{' '}
                  {submittedBooking.nights === 1 ? 'night' : 'nights'})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Mobile Number</dt>
                <dd className="mt-1 font-mono tabular-nums">{submittedBooking.mobile}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Guests</dt>
                <dd className="mt-1 font-medium tabular-nums">{submittedBooking.guests} guests</dd>
              </div>
            </dl>

            <div className="mt-7 flex flex-col sm:flex-row gap-3">
              <a
                href={confirmationWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 bg-[#1F7A4D] hover:bg-[#196640] text-white px-6 py-3 text-sm font-medium transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Share Booking ID on WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => setSubmittedBooking(null)}
                className="inline-flex items-center justify-center border border-[#E5E2DC] dark:border-[#1F2A3E] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] px-6 py-3 text-sm font-medium cursor-pointer"
              >
                Submit Another Request
              </button>
            </div>
          </motion.div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Interactive Calendar Column */}
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#94A3B8]">
                <span className="font-medium text-[#0B1220] dark:text-[#F8FAFC]">
                  1. Select Check-in &amp; Check-out Dates
                </span>
                {(checkIn || checkOut) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCheckIn('');
                      setCheckOut('');
                      setCalendarError('');
                      setReviewStep(false);
                    }}
                    className="text-[#A87E2D] dark:text-[#D9B86A] hover:underline cursor-pointer"
                  >
                    Clear dates
                  </button>
                )}
              </div>

              <BookingCalendar
                availabilityMap={availabilityMap}
                checkIn={checkIn}
                checkOut={checkOut}
                disabled={!publicConfig.isOpen || reviewStep}
                onOverlapError={setCalendarError}
                onRangeChange={(nextIn, nextOut) => {
                  setCheckIn(nextIn);
                  setCheckOut(nextOut);
                  setFormError('');
                }}
              />

              {calendarError && (
                <p className="text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                  {calendarError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-4 border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-4 text-sm">
                <div>
                  <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">Check-in</span>
                  <p className="mt-0.5 font-medium tabular-nums">
                    {checkIn ? formatReadableDate(checkIn) : 'Select date'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">Check-out</span>
                  <p className="mt-0.5 font-medium tabular-nums">
                    {checkOut ? formatReadableDate(checkOut) : 'Select date'}
                  </p>
                </div>
              </div>
            </div>

            {/* Guest Form / Review Summary Column */}
            <div className="lg:col-span-6 border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 sm:p-8">
              {reviewStep ? (
                <div>
                  <p className="text-xs font-semibold tracking-[0.12em] text-[#A87E2D] dark:text-[#D9B86A]">
                    Booking Summary
                  </p>
                  <h3 className="mt-1 font-display text-3xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
                    Review before submitting
                  </h3>
                  <dl className="mt-5 space-y-3 border-y border-[#E5E2DC] dark:border-[#1F2A3E] py-5 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Full Name</dt>
                      <dd className="font-medium text-right">{fullName.trim()}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Mobile Number</dt>
                      <dd className="font-mono tabular-nums text-right">
                        {normalizeIndianMobile(mobile)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Stay Dates</dt>
                      <dd className="font-medium tabular-nums text-right">
                        {formatReadableDate(checkIn)} — {formatReadableDate(checkOut)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Duration</dt>
                      <dd className="font-medium tabular-nums text-right">
                        {selectedNights} {selectedNights === 1 ? 'night' : 'nights'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#64748B] dark:text-[#94A3B8]">Number of Guests</dt>
                      <dd className="font-medium tabular-nums text-right">{guests}</dd>
                    </div>
                    {requirements.trim() && (
                      <div className="pt-2 border-t border-[#E5E2DC]/60 dark:border-[#1F2A3E]/60">
                        <dt className="text-[#64748B] dark:text-[#94A3B8] mb-1">
                          Additional Requirements
                        </dt>
                        <dd className="text-[#0F172A] dark:text-[#E2E8F0]">{requirements.trim()}</dd>
                      </div>
                    )}
                  </dl>

                  <p className="mt-4 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                    Your request will be saved with status <strong>Pending</strong>. Final confirmation
                    is sent after the Trilok Heights team approves your dates.
                  </p>

                  {formError && (
                    <p className="mt-3 text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                      {formError}
                    </p>
                  )}

                  <div className="mt-6 flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={() => setReviewStep(false)}
                      disabled={submitting}
                      className="px-5 py-3 text-sm font-medium border border-[#E5E2DC] dark:border-[#1F2A3E] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] cursor-pointer"
                    >
                      Edit Details
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitBooking}
                      disabled={submitting}
                      className="flex-1 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-6 py-3 text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Submitting Request...' : 'Submit Booking Request'}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReviewBooking} className="space-y-5" noValidate>
                  <p className="text-xs font-medium text-[#0B1220] dark:text-[#F8FAFC]">
                    2. Enter Guest Details
                  </p>

                  <div>
                    <label
                      htmlFor="guest-name"
                      className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5"
                    >
                      Customer Full Name *
                    </label>
                    <input
                      id="guest-name"
                      type="text"
                      required
                      maxLength={MAX_NAME_LENGTH}
                      disabled={!publicConfig.isOpen}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Srinivas Rao"
                      className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#A87E2D] dark:focus:border-[#D9B86A] disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="guest-mobile"
                      className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5"
                    >
                      Indian Mobile Number *
                    </label>
                    <input
                      id="guest-mobile"
                      type="tel"
                      required
                      disabled={!publicConfig.isOpen}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="e.g., 9876543210 or +919876543210"
                      className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#A87E2D] dark:focus:border-[#D9B86A] disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="guest-count"
                      className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5"
                    >
                      Number of Guests * (Max {publicConfig.maxGuests})
                    </label>
                    <div className="flex items-center border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16]">
                      <Users className="w-4 h-4 ml-3 text-[#64748B] shrink-0" />
                      <input
                        id="guest-count"
                        type="number"
                        min={1}
                        max={publicConfig.maxGuests}
                        required
                        disabled={!publicConfig.isOpen}
                        value={guests}
                        onChange={(e) => setGuests(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full bg-transparent px-3 py-2.5 text-sm tabular-nums text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="guest-req"
                      className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1] mb-1.5"
                    >
                      Additional Requirements (Optional)
                    </label>
                    <textarea
                      id="guest-req"
                      rows={3}
                      maxLength={MAX_REQUIREMENTS_LENGTH}
                      disabled={!publicConfig.isOpen}
                      value={requirements}
                      onChange={(e) => setRequirements(e.target.value)}
                      placeholder="Early check-in time, extra bedding, senior citizen ground floor preference..."
                      className="w-full border border-[#CBD5E1] dark:border-[#26344E] bg-[#FCFCFB] dark:bg-[#090D16] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#A87E2D] dark:focus:border-[#D9B86A] disabled:opacity-50"
                    />
                    <p className="mt-1 text-right text-[11px] text-[#64748B] tabular-nums">
                      {requirements.length}/{MAX_REQUIREMENTS_LENGTH}
                    </p>
                  </div>

                  {formError && (
                    <p className="text-xs font-medium text-[#991B1B] dark:text-[#FCA5A5]">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!publicConfig.isOpen}
                    className="w-full bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] py-3.5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {publicConfig.isOpen ? 'Review Booking Summary' : 'Currently Not Available'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
        </div>
      </section>

      {/* Location Section */}
      <section id="location" className="max-w-7xl mx-auto px-5 sm:px-8 py-20 lg:py-28">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#A87E2D] dark:text-[#D9B86A]">
              Location &amp; Arrival
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl lg:text-5xl font-semibold text-[#0B1220] dark:text-[#F8FAFC]">
              Visit Trilok Heights
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#475569] dark:text-[#CBD5E1] max-w-lg">
              Conveniently located with straightforward road access for wedding convoys and family
              vehicles. Open our exact Google Maps pin for turn-by-turn navigation directly in your
              browser or mobile Maps app.
            </p>

            <div className="mt-7 space-y-3 text-sm text-[#475569] dark:text-[#CBD5E1]">
              <p className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#A87E2D] dark:text-[#D9B86A] shrink-0" />
                <a
                  href={`tel:${OWNER_PHONE_DISPLAY.replace(/\s/g, '')}`}
                  className="font-mono tabular-nums hover:underline"
                >
                  {OWNER_PHONE_DISPLAY}
                </a>
              </p>
              <p className="flex items-center gap-2.5">
                <MapPin className="w-4 h-4 text-[#A87E2D] dark:text-[#D9B86A] shrink-0" />
                <span>{BUSINESS_NAME} · Wedding Guest Accommodation ({TELUGU_TAGLINE})</span>
              </p>
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-6 py-3 text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <MapPin className="w-4 h-4" />
                <span>Visit Trilok Heights</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 border border-[#CBD5E1] dark:border-[#26344E] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] px-6 py-3 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <Navigation className="w-4 h-4" />
                <span>Directions</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <a
              href={GOOGLE_MAPS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative block h-full min-h-[340px] lg:min-h-[440px] overflow-hidden rounded-2xl border border-[#C9A14A]/40 dark:border-[#C9A14A]/30 bg-[#0B1220]"
            >
              <SafeImage
                src="/assets/aistudio/Screenshot_20261225_052735_Maps_5ca36de3.jpg"
                alt="Trilok Heights lounge and entertainment hall"
                className="w-full h-full object-cover opacity-75 transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090D16]/90 via-[#090D16]/35 to-transparent flex flex-col justify-end p-6 sm:p-8">
                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-[#E8D097]">
                  <MapPin className="w-4 h-4" />
                  GOOGLE MAPS PIN
                </span>
                <p className="mt-1.5 font-display text-2xl sm:text-3xl font-semibold text-white">
                  Open live directions to {BUSINESS_NAME}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-white/90 underline underline-offset-4">
                  Launch Google Maps
                  <ExternalLink className="w-3.5 h-3.5" />
                </span>
              </div>
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0B1220] text-[#E2E8F0] border-t border-[#1E2B45]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-14 sm:py-16">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-8 pb-10 border-b border-[#1E2B45]">
            <div>
              <LogoMark variant="footer" enableAdminTrigger />
              <p className="mt-3 text-sm text-[#94A3B8]">
                Wedding Guest Accommodation · {TELUGU_TAGLINE}
              </p>
              <p className="mt-1.5 text-sm font-mono tabular-nums text-[#E8D097]">
                Contact: {OWNER_PHONE_DISPLAY}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#1F7A4D] hover:bg-[#196640] text-white px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                Chat on WhatsApp
              </a>
              <a
                href={GOOGLE_MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 border border-[#334155] hover:border-[#D9B86A] text-white px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap"
              >
                <MapPin className="w-4 h-4" />
                Visit Location
              </a>
              <a
                href="#booking"
                className="inline-flex items-center gap-2 bg-[#D9B86A] hover:bg-[#E8D097] text-[#0B1220] px-5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Book Your Stay
              </a>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#94A3B8]">
            <p>© 2026 Trilok Heights. All Rights Reserved.</p>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-[#D9B86A] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
            </button>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Button */}
      <FloatingWhatsApp />

      {/* Fullscreen Lightbox Modal */}
      <AnimatePresence>
        {lightboxIndex !== null && filteredGallery[lightboxIndex] && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-4 sm:p-8"
            role="dialog"
            aria-modal="true"
            onClick={() => setLightboxIndex(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label="Close fullscreen preview"
              className="absolute top-4 right-4 sm:top-6 sm:right-6 p-2.5 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {filteredGallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIndex(
                      (lightboxIndex - 1 + filteredGallery.length) % filteredGallery.length
                    );
                  }}
                  aria-label="Previous photo"
                  className="absolute left-3 sm:left-6 p-2.5 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIndex((lightboxIndex + 1) % filteredGallery.length);
                  }}
                  aria-label="Next photo"
                  className="absolute right-3 sm:right-6 p-2.5 text-white/80 hover:text-white bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </>
            )}

            <div
              className="max-w-5xl w-full flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <SafeImage
                src={filteredGallery[lightboxIndex].imageUrl}
                alt={filteredGallery[lightboxIndex].title}
                loading="eager"
                className="max-h-[75vh] w-auto object-contain"
              />
              <div className="mt-4 text-center max-w-xl">
                <p className="text-xs text-[#D9B86A]">
                  {filteredGallery[lightboxIndex].category} · {lightboxIndex + 1} /{' '}
                  {filteredGallery.length}
                </p>
                <h3 className="mt-1 font-display text-2xl font-semibold text-white">
                  {filteredGallery[lightboxIndex].title}
                </h3>
                {filteredGallery[lightboxIndex].description && (
                  <p className="mt-1 text-sm text-[#CBD5E1]">
                    {filteredGallery[lightboxIndex].description}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
