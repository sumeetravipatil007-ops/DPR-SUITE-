import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList } from 'lucide-react';
import { Project } from '../../types/project';

interface DprCalendarViewProps {
  project: Project;
  selectedDate: string;
  onSelectDate: (date: string) => void;
}

const toDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const DprCalendarView: React.FC<DprCalendarViewProps> = ({ project, selectedDate, onSelectDate }) => {
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const anchorDate = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
    return new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
  });

  const recordsByDate = useMemo(() => {
    const records = new Map<string, number>();
    project.dprRecords.forEach((record) => records.set(record.date, (records.get(record.date) || 0) + 1));
    return records;
  }, [project.dprRecords]);

  const days = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const leadingBlanks = new Date(year, month, 1).getDay();
    const dayCount = new Date(year, month + 1, 0).getDate();
    return [
      ...Array.from({ length: leadingBlanks }, (_, index) => ({ key: `blank-${index}`, date: '', day: 0 })),
      ...Array.from({ length: dayCount }, (_, index) => {
        const date = new Date(year, month, index + 1);
        return { key: toDateKey(date), date: toDateKey(date), day: index + 1 };
      }),
    ];
  }, [visibleMonth]);

  const monthLabel = visibleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const todayKey = toDateKey(new Date());

  return (
    <section className="flex h-full flex-col overflow-hidden bg-neutral-950 text-xs text-neutral-100">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 bg-neutral-900 px-6 py-4">
        <div className="flex items-center gap-3">
          <CalendarDays className="h-5 w-5 text-cyan-400" />
          <div>
            <h2 className="text-base font-semibold">DPR Calendar</h2>
            <p className="mt-0.5 text-neutral-400">{project.name} · {project.dprRecords.length} entries</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setVisibleMonth(new Date())} className="rounded border border-neutral-700 px-3 py-1.5 text-neutral-300 hover:bg-neutral-800">Today</button>
          <button type="button" aria-label="Previous month" title="Previous month" onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded border border-neutral-700 p-1.5 text-neutral-300 hover:bg-neutral-800">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h3 className="w-36 text-center text-sm font-semibold">{monthLabel}</h3>
          <button type="button" aria-label="Next month" title="Next month" onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded border border-neutral-700 p-1.5 text-neutral-300 hover:bg-neutral-800">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-6xl">
          <div className="grid grid-cols-7 border-l border-t border-neutral-800">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((weekday) => (
              <div key={weekday} className="border-b border-r border-neutral-800 bg-neutral-900 px-2 py-2 text-center font-medium text-neutral-400">{weekday}</div>
            ))}
            {days.map(({ key, date, day }) => {
              if (!date) return <div key={key} className="min-h-20 border-b border-r border-neutral-800 bg-neutral-950/50 sm:min-h-28" />;
              const recordCount = recordsByDate.get(date) || 0;
              const isSelected = selectedDate === date;
              const isToday = todayKey === date;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectDate(date)}
                  aria-label={`${date}${recordCount ? `, ${recordCount} DPR ${recordCount === 1 ? 'entry' : 'entries'}` : ', no DPR entries'}`}
                  className={`flex min-h-20 flex-col items-start border-b border-r border-neutral-800 p-2 text-left transition-colors hover:bg-cyan-500/10 sm:min-h-28 sm:p-3 ${isSelected ? 'bg-cyan-500/10 ring-1 ring-inset ring-cyan-500/50' : 'bg-neutral-950'} ${isToday ? 'text-cyan-300' : 'text-neutral-200'}`}
                >
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full font-mono ${isToday ? 'bg-cyan-500/20 text-cyan-300' : ''}`}>{day}</span>
                  {recordCount > 0 && (
                    <span className="mt-2 inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-1 text-[10px] font-medium text-emerald-300">
                      <ClipboardList className="h-3 w-3" />{recordCount} {recordCount === 1 ? 'entry' : 'entries'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};