import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AvailabilityDate } from '../types';
import { enumerateNights, formatDateKey } from '../lib/firebase';

interface BookingCalendarProps {
  availabilityMap: Record<string, AvailabilityDate>;
  mode?: 'range' | 'admin-toggle';
  checkIn?: string;
  checkOut?: string;
  onRangeChange?: (checkIn: string, checkOut: string) => void;
  onAdminDateClick?: (dateKey: string) => void;
  disabled?: boolean;
  onOverlapError?: (message: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const BookingCalendar: React.FC<BookingCalendarProps> = ({
  availabilityMap,
  mode = 'range',
  checkIn = '',
  checkOut = '',
  onRangeChange,
  onAdminDateClick,
  disabled = false,
  onOverlapError,
}) => {
  const todayKey = useMemo(() => formatDateKey(new Date()), []);
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayOffset = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthLabel = viewDate.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const list: (string | null)[] = [];
    for (let i = 0; i < firstDayOffset; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      list.push(formatDateKey(new Date(year, month, d)));
    }
    return list;
  }, [year, month, firstDayOffset, daysInMonth]);

  const handlePrevMonth = () => {
    setViewDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setViewDate(new Date(year, month + 1, 1));
  };

  const handleDayClick = (dateKey: string) => {
    if (disabled) return;

    if (mode === 'admin-toggle') {
      onAdminDateClick?.(dateKey);
      return;
    }

    // Customer range selection
    if (dateKey < todayKey) return;
    const avail = availabilityMap[dateKey];

    // If no checkIn yet, or both checkIn and checkOut already chosen -> start new range
    if (!checkIn || (checkIn && checkOut)) {
      if (avail) {
        onOverlapError?.('This date is already reserved or unavailable. Please pick another check-in date.');
        return;
      }
      onOverlapError?.('');
      onRangeChange?.(dateKey, '');
      return;
    }

    // Selecting checkOut after checkIn
    if (dateKey <= checkIn) {
      if (avail) {
        onOverlapError?.('This date is already reserved or unavailable.');
        return;
      }
      onOverlapError?.('');
      onRangeChange?.(dateKey, '');
      return;
    }

    // Check every night in [checkIn, dateKey) does not overlap unavailable date
    const nights = enumerateNights(checkIn, dateKey);
    const conflict = nights.find((n) => Boolean(availabilityMap[n]));
    if (conflict) {
      onOverlapError?.(
        `Dates overlap with an unavailable date (${conflict}). Please choose a range with no reserved dates in between.`
      );
      return;
    }

    onOverlapError?.('');
    onRangeChange?.(checkIn, dateKey);
  };

  const now = new Date();
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  return (
    <div className="border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-4 sm:p-5 select-none">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={handlePrevMonth}
          disabled={mode === 'range' && isCurrentMonth}
          aria-label="Previous month"
          className="p-2 text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="font-display text-xl font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
          {monthLabel}
        </span>
        <button
          type="button"
          onClick={handleNextMonth}
          aria-label="Next month"
          className="p-2 text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#F4F2ED] dark:hover:bg-[#1A243A] transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 gap-1 mb-2">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="text-center text-xs font-medium text-[#64748B] dark:text-[#94A3B8] py-1"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((dateKey, idx) => {
          if (!dateKey) {
            return <div key={`empty-${idx}`} className="h-10 sm:h-11" />;
          }
          const dayNum = Number(dateKey.slice(8, 10));
          const isPast = dateKey < todayKey;
          const avail = availabilityMap[dateKey];
          const isConfirmed = avail?.type === 'confirmed';
          const isBlocked = avail?.type === 'blocked';
          const isStart = mode === 'range' && dateKey === checkIn;
          const isEnd = mode === 'range' && dateKey === checkOut;
          const isBetween =
            mode === 'range' && Boolean(checkIn && checkOut && dateKey > checkIn && dateKey < checkOut);

          const isCustomerDisabled =
            mode === 'range' && (disabled || isPast || (avail && !(checkIn && !checkOut && dateKey > checkIn)));

          let cellClass =
            'h-10 sm:h-11 w-full flex flex-col items-center justify-center text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A14A] ';

          if (isStart || isEnd) {
            cellClass +=
              'bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] font-semibold cursor-pointer';
          } else if (isBetween) {
            cellClass +=
              'bg-[#C9A14A]/20 dark:bg-[#D9B86A]/20 text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer';
          } else if (isConfirmed) {
            cellClass +=
              'bg-[#991B1B]/12 dark:bg-[#EF4444]/18 text-[#991B1B] dark:text-[#FCA5A5] font-medium ' +
              (mode === 'admin-toggle' ? 'cursor-pointer hover:bg-[#991B1B]/20' : 'line-through cursor-not-allowed');
          } else if (isBlocked) {
            cellClass +=
              'bg-[#B45309]/12 dark:bg-[#F59E0B]/18 text-[#92400E] dark:text-[#FCD34D] font-medium ' +
              (mode === 'admin-toggle' ? 'cursor-pointer hover:bg-[#B45309]/25' : 'line-through cursor-not-allowed');
          } else if (isPast && mode === 'range') {
            cellClass += 'text-[#CBD5E1] dark:text-[#334155] cursor-not-allowed';
          } else {
            cellClass +=
              'text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F4F2ED] dark:hover:bg-[#1E2B45] ' +
              (disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer');
          }

          return (
            <button
              key={dateKey}
              type="button"
              onClick={() => handleDayClick(dateKey)}
              disabled={Boolean(isCustomerDisabled)}
              aria-label={`${dateKey}${isConfirmed ? ' (Confirmed booking)' : isBlocked ? ' (Blocked)' : ''}`}
              title={
                isConfirmed
                  ? 'Confirmed booking'
                  : isBlocked
                  ? avail?.note || 'Blocked by admin'
                  : dateKey
              }
              className={cellClass}
            >
              <span className="leading-none">{dayNum}</span>
              {(isConfirmed || isBlocked) && (
                <span className="text-[9px] leading-none mt-0.5 font-normal no-underline">
                  {isConfirmed ? 'Booked' : 'Closed'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Clean Legend */}
      <div className="mt-4 pt-3 border-t border-[#E5E2DC] dark:border-[#1F2A3E] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#475569] dark:text-[#94A3B8]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 bg-[#0B1220] dark:bg-[#D9B86A]" />
          Selected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 bg-[#991B1B]/20 dark:bg-[#EF4444]/30 border border-[#991B1B]/40" />
          Confirmed / Booked
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 bg-[#B45309]/20 dark:bg-[#F59E0B]/30 border border-[#B45309]/40" />
          Blocked
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 border border-[#CBD5E1] dark:border-[#334155]" />
          Available
        </span>
      </div>
    </div>
  );
};
