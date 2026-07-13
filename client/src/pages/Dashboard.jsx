import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatsCard from '../components/StatsCard';

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ services: 0, upcoming: 0, today: 0 });

  useEffect(() => {
    Promise.all([
      api.get('/services').catch(() => ({ data: { services: [] } })),
      api.get('/bookings').catch(() => ({ data: { bookings: [] } })),
    ]).then(([sRes, bRes]) => {
      const services = sRes.data.services.length;
      const upcoming = bRes.data.bookings.filter(b => b.status === 'confirmed').length;
      const today = bRes.data.bookings.filter(
        b => b.date === new Date().toISOString().slice(0, 10) && b.status === 'confirmed'
      ).length;
      setStats({ services, upcoming, today });
    });
  }, []);

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Dashboard</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <StatsCard title="Services" value={stats.services} />
        <StatsCard title="Upcoming Bookings" value={stats.upcoming} />
        <StatsCard title="Today" value={stats.today} />
      </div>

      {!stats.services && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-6 text-center">
          <h3 className="text-lg font-semibold text-blue-900">Get started</h3>
          <p className="text-blue-700 mt-1">Create your first service to start accepting bookings.</p>
          <Link
            to="/dashboard/services"
            className="inline-block mt-3 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
          >
            Add a service
          </Link>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="font-semibold text-gray-900 mb-2">Your booking page</h3>
        <p className="text-sm text-gray-500 mb-3">
          Share this link so customers can book with you:
        </p>
        <a
          href={`/book/${user?.slug || ''}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 font-mono text-sm hover:underline"
        >
          /book/{user?.slug || ''}
        </a>
      </div>
    </div>
  );
}
