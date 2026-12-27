import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/client';
import SlotPicker from '../components/SlotPicker';
import { formatDate, todayIn } from '../utils/dates';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600';
const BUTTON = `inline-flex items-center justify-center min-h-11 px-4 rounded-lg text-sm font-medium disabled:opacity-50 ${FOCUS}`;
const PRIMARY = `${BUTTON} bg-blue-600 text-white hover:bg-blue-700`;
const SECONDARY = `${BUTTON} border border-gray-300 text-gray-700 hover:bg-gray-50`;
const DANGER = `${BUTTON} border border-red-200 text-red-700 hover:bg-red-50`;

const messageFrom = (err) =>
  err.response?.data?.error || 'Could not reach the server. Check your connection and try again.';

function Page({ children }) {
  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-lg mx-auto px-4 py-12">{children}</div>
    </main>
  );
}

function ReschedulePanel({ base, timezone, saving, onSave, onClose }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [slots, setSlots] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!date) return undefined;
    let stale = false;
    setSlots(null);
    setError('');
    api.get(`${base}/slots`, { params: { date } })
      .then(({ data }) => { if (!stale) setSlots(data.slots); })
      .catch((err) => { if (!stale) setError(messageFrom(err)); });
    return () => { stale = true; };
  }, [base, date, reloadKey]);

  const save = async () => {
    const saved = await onSave({ date, startTime: time });
    if (!saved) {
      setTime('');
      setReloadKey((key) => key + 1);
    }
  };

  return (
    <section aria-labelledby="reschedule-title" className="border-t border-gray-200 mt-6 pt-6">
      <h2 id="reschedule-title" className="text-lg font-semibold text-gray-900">Pick a new time</h2>
      <label htmlFor="new-date" className="block text-sm font-medium text-gray-700 mt-4 mb-1">New date</label>
      <input
        id="new-date"
        type="date"
        min={todayIn(timezone)}
        value={date}
        onChange={(e) => { setDate(e.target.value); setTime(''); }}
        className="w-full min-h-11 px-3 border border-gray-300 rounded-lg text-sm"
      />
      <div aria-live="polite" className="mt-4">
        {date && error && <p className="text-sm text-red-700">{error}</p>}
        {date && !error && slots === null && <p className="text-sm text-gray-600">Loading times...</p>}
        {date && slots?.length === 0 && (
          <p className="text-sm text-gray-600">No free times on this date. Try another day.</p>
        )}
        {date && slots?.length > 0 && (
          <>
            <p className="text-sm font-medium text-gray-700 mb-2">Free times ({timezone})</p>
            <SlotPicker slots={slots} selected={time} onSelect={setTime} />
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2 mt-6">
        <button type="button" className={PRIMARY} disabled={!time || saving} onClick={save}>
          {saving ? 'Saving...' : 'Save new time'}
        </button>
        <button type="button" className={SECONDARY} disabled={saving} onClick={onClose}>Keep current time</button>
      </div>
    </section>
  );
}

export default function ManageBooking() {
  const { token } = useParams();
  const base = `/bookings/manage/${encodeURIComponent(token)}`;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [panel, setPanel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoadError(null);
    api.get(base)
      .then((res) => setData(res.data))
      .catch((err) => setLoadError({ notFound: err.response?.status === 404, message: messageFrom(err) }));
  }, [base]);

  useEffect(load, [load]);

  const change = async (action, body, success) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post(`${base}/${action}`, body);
      setData(res.data);
      setPanel(null);
      setNotice(success);
      return true;
    } catch (err) {
      setError(messageFrom(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const open = (name) => {
    setPanel(name);
    setError('');
    setNotice('');
  };

  if (loadError) {
    return (
      <Page>
        <div className="text-center" role="alert">
          <h1 className="text-2xl font-bold text-gray-900">
            {loadError.notFound ? 'Booking not found' : 'Could not load your booking'}
          </h1>
          <p className="text-gray-600 mt-2 mb-6">
            {loadError.notFound
              ? 'Check that you opened the full link from your confirmation email, or contact the business.'
              : loadError.message}
          </p>
          {!loadError.notFound && <button type="button" className={PRIMARY} onClick={load}>Try again</button>}
        </div>
      </Page>
    );
  }

  if (!data) {
    return <Page><p role="status" className="text-center text-gray-600">Loading your booking...</p></Page>;
  }

  const { booking, business } = data;
  const cancelled = booking.status === 'cancelled';

  return (
    <Page>
      <header className="text-center mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Your booking</h1>
        <p className="text-gray-600 mt-1">{business.name}</p>
      </header>

      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <div role="status">
          {notice && <p className="bg-green-50 text-green-700 text-sm p-3 rounded-lg mb-4">{notice}</p>}
        </div>
        {error && <p role="alert" className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4">{error}</p>}

        <div className={cancelled ? 'line-through text-gray-600' : 'text-gray-900'}>
          <p className="text-xl font-bold">{formatDate(booking.date)}</p>
          <p className="text-xl font-bold">{booking.startTime} - {booking.endTime}</p>
        </div>
        <p className="text-sm text-gray-600 mt-1">Business time ({business.timezone})</p>
        <p className="text-gray-900 mt-4">{booking.serviceName}</p>

        {cancelled && (
          <div className="mt-4">
            <p className="text-sm font-medium text-red-700 mb-4">This booking is cancelled.</p>
            <Link to={`/book/${business.slug}`} className={PRIMARY}>Book again</Link>
          </div>
        )}
        {!cancelled && !booking.canChange && (
          <p className="text-sm text-gray-600 mt-4">
            This booking has started or passed, so it can no longer be changed online.
          </p>
        )}

        {booking.canChange && panel === null && (
          <div className="flex flex-wrap gap-2 mt-6">
            <button type="button" className={PRIMARY} onClick={() => open('reschedule')}>Reschedule</button>
            <a href={`/api${base}/calendar.ics`} className={SECONDARY}>Add to calendar</a>
            <button type="button" className={`${DANGER} sm:ml-auto`} onClick={() => open('cancel')}>Cancel booking</button>
          </div>
        )}

        {booking.canChange && panel === 'reschedule' && (
          <ReschedulePanel
            base={base}
            timezone={business.timezone}
            saving={saving}
            onClose={() => open(null)}
            onSave={(body) => change('reschedule', body, 'Your booking has a new time.')}
          />
        )}

        {booking.canChange && panel === 'cancel' && (
          <section aria-labelledby="cancel-title" className="border-t border-gray-200 mt-6 pt-6">
            <h2 id="cancel-title" className="text-lg font-semibold text-gray-900">Cancel this booking?</h2>
            <p className="text-sm text-gray-600 mt-1">Your time will be offered to other customers. This cannot be undone.</p>
            <div className="flex flex-wrap gap-2 mt-4">
              <button
                type="button"
                className={DANGER}
                disabled={saving}
                onClick={() => change('cancel', undefined, 'Your booking was cancelled.')}
              >
                {saving ? 'Cancelling...' : 'Yes, cancel it'}
              </button>
              <button type="button" className={SECONDARY} disabled={saving} onClick={() => open(null)}>Keep booking</button>
            </div>
          </section>
        )}
      </div>
    </Page>
  );
}
