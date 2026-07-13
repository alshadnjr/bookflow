import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function Billing() {
  const { user, refreshUser } = useAuth();

  const handleSubscribe = async () => {
    const { data } = await api.post('/billing/create-checkout-session');
    window.location.href = data.url;
  };

  const handlePortal = async () => {
    const { data } = await api.get('/billing/portal');
    window.location.href = data.url;
  };

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Billing</h2>

      <div className="bg-white rounded-xl border border-gray-200 p-6">
        {user.subscriptionActive ? (
          <div>
            <div className="flex items-center gap-2 mb-4">
              <span className="h-2 w-2 rounded-full bg-green-500" />
              <span className="font-semibold text-green-700">Active subscription</span>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              Your subscription is active. You can manage your billing details from the Stripe customer portal.
            </p>
            <button
              onClick={handlePortal}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
            >
              Manage billing
            </button>
          </div>
        ) : (
          <div>
            <h3 className="font-semibold text-gray-900 mb-2">Subscribe to BookFlow</h3>
            <p className="text-sm text-gray-500 mb-4">
              A subscription is required to use the dashboard. You'll be redirected to Stripe to complete payment.
            </p>
            <button
              onClick={handleSubscribe}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
            >
              Subscribe now
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
