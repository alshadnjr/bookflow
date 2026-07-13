import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900">404</h1>
        <p className="text-gray-500 mt-2">Page not found</p>
        <Link to="/" className="inline-block mt-4 text-blue-600 hover:text-blue-700 font-medium">
          Go home
        </Link>
      </div>
    </div>
  );
}
