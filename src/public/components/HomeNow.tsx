import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import type { CalendarEvent, Ensemble } from '../../director/types';
import { useSignupForms, useStudentSlotBookings } from '../../director/hooks/useSignups';
import type { SavedStudent } from '../../shared/identity';
import { t, useLang } from '../../shared/i18n';
import { firstName } from '../../shared/personName';
import { resolveBookedSlots, upcomingBookedSlots } from '../../shared/signupBooking';
import { studentDay } from '../../shared/studentDay';
import { useStudentLessons } from '../hooks/usePublicLessons';
import { useOneStudent } from '../hooks/usePublicRoster';
import { usePastDimming } from './usePastDimming';
import { NowNext } from './NowNext';
import { SkeletonCards } from './PageHeader';

/**
 * Home's Now and next card for one saved student (#quiet-pages). What they
 * have is `studentDay()` (#student-day), from their own record and their own
 * pull-outs only: Home never loads the roster (spec 3.6).
 *
 * The groups saved on the phone are not used for it. They are a snapshot and
 * would miss a pull-out, a sub-in or a booked master class. When the record is
 * gone, no longer active or cannot be read, the card says nothing about the
 * day and `otherwise` (today's whole list) is drawn instead.
 */
export function HomeNow({ saved, events, loading, ensembles, ensembleMap, now, otherwise }: {
  saved: SavedStudent;
  events: CalendarEvent[];
  loading: boolean;
  ensembles: Ensemble[];
  ensembleMap: Record<string, Ensemble>;
  now: number;
  otherwise: ReactNode;
}) {
  useLang();
  const { today } = usePastDimming();
  const { student, overrides, loading: recordLoading } = useOneStudent(saved.id);
  const { lessons, loading: lessonsLoading } = useStudentLessons(saved.id);
  const { bookings, loading: bookingsLoading } = useStudentSlotBookings(saved.id);
  const { forms, loading: formsLoading } = useSignupForms();
  const day = useMemo(
    () => studentDay(saved.id, { from: today, now }, { students: student ? [student] : [], events, overrides, ensembles, forms, bookings, lessons }),
    [saved.id, today, now, student, events, overrides, ensembles, forms, bookings, lessons],
  );
  const slots = useMemo(() => upcomingBookedSlots(resolveBookedSlots(forms, bookings), today), [forms, bookings, today]);

  const heading = (
    <h2>
      <Link to={`/student/${saved.id}`}>{t('home.studentSchedule', { name: firstName(saved.name) })} <ChevronRight size={16} aria-hidden="true" /></Link>
    </h2>
  );
  if (loading || recordLoading || lessonsLoading || bookingsLoading || formsLoading) {
    return <><section className="pub-card pub-now">{heading}</section><SkeletonCards n={1} /></>;
  }
  if (student?.status !== 'Active') return <><section className="pub-card pub-now">{heading}</section>{otherwise}</>;
  return <NowNext day={day} slots={slots} ensembleMap={ensembleMap} heading={heading} />;
}
