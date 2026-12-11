import { useState, useEffect } from 'react';
import { collection, doc, query, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { watchCollection } from '../../shared/watchCollection';
import { trackWrite, reportWriteError } from '../writeStatus';
import { currentDirectorEmail, currentDirectorName, currentDirectorRole } from '../currentDirector';
import { deleteRecordId, payableCents, paymentRecord, type PaymentData } from '../personnel/contractMoney';
import type { Payment } from '../types';
import { usePersonnelGate } from './personnelGate';
import { FIXTURES_ON } from './fixtures';
import { FIXTURE_PAYMENTS } from './fixturesAdult';

/**
 * Money paid against contracts (#personnel). Owner/Director only, the same
 * gate as every sibling; see the /payments rule for why this is its own
 * collection and not fields on the (frozen-once-signed) contract. Whole
 * cents only, and more than nothing: the rule makes anything else
 * unwritable, and the guard here says so before Firestore does.
 *
 * Every write goes in ONE batch with its record in /paymentLog
 * (paymentRecord, #payment-log): the rule refuses a payment write without a
 * new record, so there is never a payment change nobody can account for.
 */
export function usePayments() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settled, setSettled] = useState(false);
  const gate = usePersonnelGate();
  const loading = Boolean(db) && gate !== 'blocked' && !settled;

  useEffect(() => {
    if (!db || gate !== 'open') return;
    return watchCollection(query(collection(db, 'payments')), 'payments', snap => {
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() } as Payment));
      rows.sort((a, b) => a.paidOn.localeCompare(b.paidOn));
      setPayments(rows);
    }, () => setSettled(true));
  }, [gate]);

  const stamps = () => ({ updatedAt: Date.now(), updatedBy: currentDirectorName(), updatedByRole: currentDirectorRole() });

  const who = () => ({ byEmail: currentDirectorEmail(), byName: currentDirectorName()?.slice(0, 120) });

  async function addPayment(data: Omit<Payment, 'id' | 'updatedAt' | 'updatedBy' | 'updatedByRole' | 'logId'>) {
    if (!db) return;
    if (!payableCents(data.amountCents)) {
      reportWriteError('Payment not saved: the amount must be whole cents, more than $0');
      return;
    }
    const dbRef = db;
    const ref = doc(collection(dbRef, 'payments'));
    const log = doc(collection(dbRef, 'paymentLog'));
    // Optional strings are left off when blank: the rule wants a string or nothing.
    const clean: PaymentData = { ...data, ...stamps(), logId: log.id };
    if (!clean.reference) delete clean.reference;
    if (!clean.note) delete clean.note;
    const batch = writeBatch(dbRef);
    batch.set(ref, clean);
    batch.set(log, paymentRecord(ref.id, null, clean, serverTimestamp(), who()));
    await trackWrite('Payment', () => batch.commit());
  }

  /** Takes a mistaken "Mark paid" back. The screen asks first
   *  (removePaymentQuestion); there is no undo, since a restore would be a
   *  write with no record of its own. */
  async function deletePayment(id: string) {
    if (!db) return;
    const gone = payments.find(p => p.id === id);
    if (!gone) return;
    const { id: _id, ...before } = gone;
    void _id;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'payments', id));
    batch.set(doc(db, 'paymentLog', deleteRecordId(id, before.logId)), paymentRecord(id, before, null, serverTimestamp(), who()));
    await trackWrite('Payment removed', () => batch.commit());
  }

  const fixtures = !db && FIXTURES_ON && gate === 'open';
  return { payments: fixtures ? FIXTURE_PAYMENTS : payments, loading, addPayment, deletePayment };
}
