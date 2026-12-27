export default function SlotPicker({ slots, selected, onSelect }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {slots.map(({ time }) => (
        <button
          key={time}
          type="button"
          aria-pressed={selected === time}
          onClick={() => onSelect(time)}
          className={`min-h-11 p-2 rounded-lg text-sm font-medium border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            selected === time
              ? 'bg-blue-600 text-white border-blue-600'
              : 'border-gray-200 text-gray-700 hover:border-blue-300'
          }`}
        >
          {time}
        </button>
      ))}
    </div>
  );
}
