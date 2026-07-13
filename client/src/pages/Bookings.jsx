import { useEffect, useState } from 'react';
import api from '../api/client';

export default function Bookings() {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState('confirmed');

  useEffect(() => {
    api.get('/bookings').then(({ data }) => setBookings(data.bookings));
  }, []);

  const cancelBooking = async (id) => {
    if (!confirm('Cancel this booking?')) return;
    await api.patch(`/bookings/${id}/cancel`);
    setBookings(bookings.map((b) => (b._id === id ? { ...b, status: 'cancelled' } : b)));
  };

  const filtered = bookings.filter((b) => filter === 'all' || b.status === filter);

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Bookings</h2>

      <div className="flex gap-2 mb-4">
        {['confirmed', 'cancelled', 'all'].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium capitalize ${
              filter === f ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 && (
          <p className="text-gray-500 text-sm">No bookings found.</p>
        )}
        {filtered.map((b) => (
          <div key={b._id} className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-start justify-between">
              <div>
                <h4 className="font-semibold text-gray-900">{b.customerName}</h4>
                <p className="text-sm text-gray-500">{b.service?.name}</p>
                <p className="text-sm text-gray-500">{b.date} · {b.startTime} - {b.endTime}</p>
                <p className="text-sm text-gray-400 mt-1">
                  {b.customerEmail} · {b.customerPhone}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                  b.status === 'confirmed' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
                }`}>
                  {b.status}
                </span>
                {b.status === 'confirmed' && (
                  <button onClick={() => cancelBooking(b._id)} className="text-sm text-red-600 hover:text-red-700 font-medium">
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
