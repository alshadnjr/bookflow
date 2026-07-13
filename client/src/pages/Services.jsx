import { useEffect, useState } from 'react';
import api from '../api/client';

export default function Services() {
  const [services, setServices] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', duration: 30, price: 0, description: '' });

  const fetchServices = async () => {
    const { data } = await api.get('/services');
    setServices(data.services);
  };

  useEffect(() => { fetchServices(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (editing) {
      await api.put(`/services/${editing}`, form);
    } else {
      await api.post('/services', form);
    }
    setForm({ name: '', duration: 30, price: 0, description: '' });
    setEditing(null);
    fetchServices();
  };

  const handleEdit = (s) => {
    setEditing(s._id);
    setForm({ name: s.name, duration: s.duration, price: s.price, description: s.description || '' });
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this service?')) return;
    await api.delete(`/services/${id}`);
    fetchServices();
  };

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Services</h2>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 p-6 mb-6 space-y-4">
        <h3 className="font-semibold text-gray-900">{editing ? 'Edit service' : 'Add a service'}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Haircut"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Duration (min)</label>
            <input
              type="number"
              required
              min={5}
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Price ($)</label>
            <input
              type="number"
              required
              min={0}
              step="0.01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description (optional)</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            rows={2}
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700">
            {editing ? 'Update' : 'Add'} service
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm({ name: '', duration: 30, price: 0, description: '' }); }} className="text-gray-600 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-100">
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="space-y-3">
        {services.map((s) => (
          <div key={s._id} className="bg-white rounded-xl border border-gray-200 p-5 flex items-center justify-between">
            <div>
              <h4 className="font-semibold text-gray-900">{s.name}</h4>
              <p className="text-sm text-gray-500">{s.duration} min · ${s.price.toFixed(2)}{s.description && ` · ${s.description}`}</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => handleEdit(s)} className="text-sm text-blue-600 hover:text-blue-700 font-medium">Edit</button>
              <button onClick={() => handleDelete(s._id)} className="text-sm text-red-600 hover:text-red-700 font-medium">Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
