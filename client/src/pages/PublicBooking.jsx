import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/client';
import SlotPicker from '../components/SlotPicker';
import { formatDate, todayIn } from '../utils/dates';

const STEPS = ['service', 'time', 'details', 'done'];

export default function PublicBooking() {
  const { slug } = useParams();
  const [business, setBusiness] = useState(null);
  const [services, setServices] = useState([]);
  const [step, setStep] = useState(0);
  const [selectedService, setSelectedService] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [form, setForm] = useState({ customerName: '', customerEmail: '', customerPhone: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookingDone, setBookingDone] = useState(false);
  const [manageToken, setManageToken] = useState('');

  useEffect(() => {
    api.get(`/bookings/public/${slug}`).then(({ data }) => {
      setBusiness(data.business);
      setServices(data.services);
    }).catch(() => setError('Business not found'));
  }, [slug]);

  const fetchSlots = async (date) => {
    if (!selectedService || !date) return;
    setSelectedDate(date);
    setSelectedSlot('');
    const { data } = await api.get(`/bookings/public/${slug}/slots`, {
      params: { date, serviceId: selectedService._id },
    });
    setSlots(data.slots);
  };

  const handleBooking = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post(`/bookings/public/${slug}`, {
        serviceId: selectedService._id,
        date: selectedDate,
        startTime: selectedSlot,
        ...form,
      });
      setManageToken(data.manageToken);
      setStep(4);
      setBookingDone(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Booking failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (error && !business) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900">Page not found</h1>
          <p className="text-gray-500 mt-2">{error}</p>
        </div>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  const today = todayIn(business.timezone);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">{business.name}</h1>
          <p className="text-gray-500 mt-1">Book an appointment</p>
        </div>

        {!bookingDone && (
          <div className="flex items-center justify-center gap-2 mb-8">
            {STEPS.slice(0, 4).map((s, i) => (
              <div key={s} className="flex items-center">
                <div className={`h-8 w-8 rounded-full flex items-center justify-center text-sm font-medium ${
                  i <= step ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-500'
                }`}>
                  {i + 1}
                </div>
                {i < 3 && <div className={`h-0.5 w-8 ${i < step ? 'bg-blue-600' : 'bg-gray-200'}`} />}
              </div>
            ))}
          </div>
        )}

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          {step === 0 && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Choose a service</h2>
              <div className="space-y-3">
                {services.map((s) => (
                  <button
                    key={s._id}
                    onClick={() => { setSelectedService(s); setStep(1); }}
                    className="w-full text-left p-4 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-colors"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-gray-900">{s.name}</span>
                      <span className="text-sm text-gray-500">${s.price.toFixed(2)}</span>
                    </div>
                    <p className="text-sm text-gray-500 mt-1">{s.duration} min{s.description && ` · ${s.description}`}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Pick a date</h2>
              <input
                type="date"
                min={today}
                value={selectedDate}
                onChange={(e) => fetchSlots(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm mb-4"
              />
              {selectedDate && slots.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-700 mb-1">Available times</h3>
                  <p className="text-sm text-gray-600 mb-2">Business time ({business.timezone})</p>
                  <SlotPicker slots={slots} selected={selectedSlot} onSelect={setSelectedSlot} />
                </div>
              )}
              {selectedDate && slots.length === 0 && (
                <p className="text-sm text-gray-500">No available slots for this date.</p>
              )}
              <div className="flex gap-2 mt-4">
                <button onClick={() => setStep(0)} className="text-sm text-gray-600 hover:text-gray-900 font-medium">
                  Back
                </button>
                {selectedSlot && (
                  <button onClick={() => setStep(2)} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
                    Continue
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <form onSubmit={handleBooking}>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Your details</h2>
              {error && <div className="bg-red-50 text-red-700 text-sm p-3 rounded-lg mb-4">{error}</div>}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
                  <input
                    required
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={form.customerEmail}
                    onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    placeholder="you@example.com"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    required
                    value={form.customerPhone}
                    onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    placeholder="+1 (555) 000-0000"
                  />
                </div>
              </div>
              <div className="flex gap-2 mt-6">
                <button type="button" onClick={() => setStep(1)} className="text-sm text-gray-600 hover:text-gray-900 font-medium">
                  Back
                </button>
                <button type="submit" disabled={submitting} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                  {submitting ? 'Booking...' : 'Confirm booking'}
                </button>
              </div>
            </form>
          )}

          {step === 4 && (
            <div className="text-center py-8">
              <div className="h-12 w-12 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <span className="text-green-600 text-xl font-bold">✓</span>
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">Booking confirmed!</h2>
              <p className="text-gray-500">
                {selectedService?.name} on {formatDate(selectedDate)} at {selectedSlot} ({business.timezone})
              </p>
              <p className="text-gray-500 text-sm mt-1">
                A confirmation email is on its way to {form.customerEmail}.
              </p>
              <div className="flex flex-wrap justify-center gap-2 mt-6">
                <Link
                  to={`/manage/${manageToken}`}
                  className="inline-flex items-center min-h-11 px-4 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700"
                >
                  Reschedule or cancel
                </Link>
                <a
                  href={`/api/bookings/manage/${manageToken}/calendar.ics`}
                  className="inline-flex items-center min-h-11 px-4 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50"
                >
                  Add to calendar
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
