import type { Timestamp } from 'firebase/firestore';

export type BookingStatus = 'Pending' | 'Confirmed' | 'Declined' | 'Cancelled';
export type GalleryCategory = 'Exterior' | 'Suites' | 'Living' | 'Dining' | 'Facilities';
export type AvailabilityType = 'confirmed' | 'blocked';
export type NotificationType =
  | 'new_booking'
  | 'booking_cancelled'
  | 'booking_confirmed'
  | 'booking_declined'
  | 'system';

export interface Booking {
  id: string;
  bookingCode: string;
  fullName: string;
  mobile: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  requirements: string;
  status: BookingStatus;
  adminNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GalleryItem {
  id: string;
  title: string;
  description: string;
  category: GalleryCategory;
  imageUrl: string;
  storagePath?: string;
  order: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AvailabilityDate {
  dateKey: string;
  type: AvailabilityType;
  bookingRefId?: string;
  note?: string;
  updatedAt?: Timestamp | null;
}

export interface AdminPublicConfig {
  isOpen: boolean;
  statusMessage: string;
  maxGuests: number;
  updatedAt?: Timestamp | null;
}

export interface AdminNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  bookingId?: string;
  read: boolean;
  createdAt?: Timestamp | null;
}

// Validation constants synced verbatim with firebase-blueprint.json & firestore.rules
export const BOOKING_CODE_PATTERN = /^TH-[0-9]{8}-[A-Z0-9]{4}$/;
export const INDIAN_MOBILE_PATTERN = /^(\+91)?[6-9][0-9]{9}$/;
export const DATE_KEY_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const MAX_NAME_LENGTH = 100;
export const MAX_REQUIREMENTS_LENGTH = 600;
export const MAX_ADMIN_NOTE_LENGTH = 500;
export const MAX_GALLERY_TITLE_LENGTH = 120;
export const MAX_GALLERY_DESC_LENGTH = 400;
export const MAX_STATUS_MESSAGE_LENGTH = 240;

// Brand constants
export const BUSINESS_NAME = 'TRILOK HEIGHTS';
export const TELUGU_TAGLINE = 'విడిది ఇల్లు';
export const OWNER_PHONE_DISPLAY = '+91 9154177339';
export const WHATSAPP_URL = 'https://wa.me/919154177339';
export const GOOGLE_MAPS_URL = 'https://maps.app.goo.gl/XHqyyCLgSraZYPHP8?g_st=ac';
export const LOGO_URL = '/assets/trilok-logo-circle.png';
export const HERO_IMAGE_URL = '/assets/aistudio/Screenshot_20261225_052720_Maps_d4723b49.jpg';
export const ADMIN_EMAIL = 'trilok.heights1@gmail.com';

export const GALLERY_CATEGORIES: GalleryCategory[] = [
  'Exterior',
  'Suites',
  'Living',
  'Dining',
  'Facilities',
];

export const DEFAULT_SHOWCASE_GALLERY: Omit<GalleryItem, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    title: 'Main Family Living Hall',
    description:
      'Spacious marble-floored hall with recliner sofas, crystal chandelier, false ceiling fans, and wall-mounted smart TV.',
    category: 'Living',
    imageUrl: '/assets/aistudio/Screenshot_20261225_052720_Maps_d4723b49.jpg',
    order: 0,
  },
  {
    title: 'Smart TV & Chandelier Lounge',
    description:
      'Feature wall entertainment area with smart TV, high-speed Wi-Fi router, ambient LED ceiling strip, and glowing chandelier.',
    category: 'Living',
    imageUrl: '/assets/aistudio/Screenshot_20261225_052735_Maps_5ca36de3.jpg',
    order: 1,
  },
  {
    title: 'AC Guest Bedroom Suite',
    description:
      'Air-conditioned bedroom featuring a carved wooden double bed, crisp white linens, built-in wardrobe, and loft storage.',
    category: 'Suites',
    imageUrl: '/assets/aistudio/Screenshot_20261225_052754_Maps_736a3369.jpg',
    order: 2,
  },
  {
    title: 'Window View Guest Bedroom',
    description:
      'Bright marble-tiled room with grilled window ventilation, fresh double bedding, recessed cove lighting, and voltage stabilizer.',
    category: 'Suites',
    imageUrl: '/assets/aistudio/Screenshot_20261225_052808_Maps_0ff362e0.jpg',
    order: 3,
  },
  {
    title: 'Cozy TV Guest Bedroom',
    description:
      'Comfortable double bedroom equipped with carved wooden bed, wall-mounted flat-screen TV, ceiling fan, and warm ambient lighting.',
    category: 'Suites',
    imageUrl: '/assets/aistudio/Screenshot_20261225_052656_Maps_2bbe8523.jpg',
    order: 4,
  },
];

export const DEFAULT_PUBLIC_CONFIG: AdminPublicConfig = {
  isOpen: true,
  statusMessage: 'Accepting family and wedding guest accommodation requests.',
  maxGuests: 100,
};
