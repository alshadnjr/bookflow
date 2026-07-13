import { useEffect, useState } from 'react';
import api from '../api/client';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export default function Availability() {
  const [schedule, setSchedule] = useState({});
  const [overrides, setOverrides] = useState([]);
  const [overrideDate, setOverrideDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/availability').then(({ data }) => {
      const av = data.availability;
      const sched = {};
      DAYS.forEach((d) => {
        sched[d] = av[d] || { enabled: false, start: '09:00', end: '17:00' };
      });
      setSchedule(sched);
      setOverrides(av.overrides || []);
    });
  }, []);

  const toggleDay = (day) => {
    setSchedule({ ...schedule, [day]: { ...schedule[day], enabled: !schedule[day].enabled } });
  };

  const updateTime = (day, field, value) => {
    setSchedule({ ...schedule, [day]: { ...schedule[day], [field]: value } });
  };

  const saveSchedule = async () => {
    setSaving(true);
    try {
      await api.put('/availability', schedule);
    } finally {
      setSaving(false);
    }
  };

  const addOverride = async () => {
    if (!overrideDate) return;
    await api.put('/availability/overrides', { date: overrideDate, available: false });
    setOverrides([...overrides, { date: overrideDate, available: false }]);
    setOverrideDate('');
  };

  const removeOverride = async (date) => {
    await api.delete(`/availability/overrides/${date}`);
    setOverrides(overrides.filter((o) => o.date !== date));
  };

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Availability</h2>

      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
        <h3 className="font-semibold text-gray-900 mb-4">Working hours</h3>
        <div className="space-y-3">
          {DAYS.map((day) => (
            <div key={day} className="flex items-center gap-4">
              <label className="flex items-center gap-2 w-28">
                <input
                  type="checkbox"
                  checked={schedule[day]?.enabled || false}
                  onChange={() => toggleDay(day)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-gray-700 capitalize">{day.slice(0, 3)}</span>
              </label>
              {schedule[day]?.enabled && (
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={schedule[day].start}
                    onChange={(e) => updateTime(day, 'start', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-sm"
                  />
                  <span className="text-gray-400">to</span>
                  <input
                    type="time"
                    value={schedule[day].end}
                    onChange={(e) => updateTime(day, 'end', e.target.value)}
                    className="px-2 py-1 border border-gray-300 rounded text-sm"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          onClick={saveSchedule}
          disabled={saving}
          className="mt-4 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save schedule'}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="font-semibold text-gray-900 mb-4">Blocked dates</h3>
        <div className="flex gap-2 mb-4">
          <input
            type="date"
            value={overrideDate}
            onChange={(e) => setOverrideDate(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          />
          <button onClick={addOverride} className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700">
            Block
          </button>
        </div>
        {overrides.length === 0 && <p className="text-sm text-gray-500">No blocked dates yet.</p>}
        <div className="space-y-2">
          {overrides.map((o) => (
            <div key={o.date} className="flex items-center justify-between text-sm">
              <span className="text-gray-700">{o.date}</span>
              <button onClick={() => removeOverride(o.date)} className="text-red-600 hover:text-red-700 font-medium">
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
