import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const links = [
  { to: '/dashboard', label: 'Dashboard', icon: '◉' },
  { to: '/dashboard/services', label: 'Services', icon: '✧' },
  { to: '/dashboard/availability', label: 'Availability', icon: '◷' },
  { to: '/dashboard/bookings', label: 'Bookings', icon: '◈' },
  { to: '/dashboard/billing', label: 'Billing', icon: '✦' },
];

export default function Sidebar() {
  const { user, logout } = useAuth();

  return (
    <aside className="w-64 bg-white border-r border-gray-200 min-h-screen flex flex-col">
      <div className="p-6 border-b border-gray-200">
        <h1 className="text-xl font-bold text-gray-900">BookFlow</h1>
        <p className="text-sm text-gray-500 mt-1">{user?.businessName}</p>
      </div>
      <nav className="flex-1 p-4 space-y-1">
        {links.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/dashboard'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              }`
            }
          >
            <span className="text-lg">{icon}</span>
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="p-4 border-t border-gray-200">
        <div className="text-sm text-gray-500 truncate">{user?.email}</div>
        <button
          onClick={logout}
          className="mt-2 text-sm text-red-600 hover:text-red-700 font-medium"
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
