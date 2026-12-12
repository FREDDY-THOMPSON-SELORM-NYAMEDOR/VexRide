import React, { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, ClockIcon } from './Icons';
import {
  MONTH_NAMES,
  SHORT_MONTH_NAMES,
  WEEKDAY_LABELS,
  buildCalendarWeeks,
  clampDateKey,
  compareDateKeys,
  formatDateKey,
  formatFullDisplayDate,
  isDateDisabled,
  parseDateKey,
  parseTime12h
} from '../utils/dateTime';

const HOUR_ROWS = [
  ['1', '2', '3', '4', '5', '6'],
  ['7', '8', '9', '10', '11', '12']
];

const MINUTE_ROWS = [
  ['00', '05', '10', '15', '20', '25'],
  ['30', '35', '40', '45', '50', '55']
];

const PERIOD_OPTIONS = ['AM', 'PM'];

export default function DateTimePickerModal({
  visible,
  mode = 'date',
  initialTab = 'date',
  title,
  subtitle,
  dateValue,
  timeValue = '7:00 PM',
  minDate,
  maxDate,
  onCancel,
  onConfirm
}) {
  const todayKey = formatDateKey(new Date());
  const normalizedInitialTab = mode === 'datetime'
    ? (initialTab === 'time' ? 'time' : 'date')
    : mode;

  const [activeTab, setActiveTab] = useState(normalizedInitialTab);
  const [draftDate, setDraftDate] = useState(() => clampDateKey(dateValue || todayKey, { minDate, maxDate }));
  const [draftTime, setDraftTime] = useState(() => timeValue || '7:00 PM');
  const [viewYear, setViewYear] = useState(() => (parseDateKey(dateValue) || new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parseDateKey(dateValue) || new Date()).getMonth());
  const [monthSelectorOpen, setMonthSelectorOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const clampedDate = clampDateKey(dateValue || todayKey, { minDate, maxDate });
    const anchor = parseDateKey(clampedDate) || new Date();
    setDraftDate(clampedDate);
    setDraftTime(timeValue || '7:00 PM');
    setViewYear(anchor.getFullYear());
    setViewMonth(anchor.getMonth());
    setActiveTab(mode === 'datetime' ? (initialTab === 'time' ? 'time' : 'date') : mode);
    setMonthSelectorOpen(false);
  }, [visible, dateValue, timeValue, minDate, maxDate, mode, initialTab, todayKey]);

  const calendarWeeks = useMemo(
    () => buildCalendarWeeks(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const parsedTime = parseTime12h(draftTime);
  const canGoPrevMonth = useMemo(() => {
    if (!minDate) return true;
    const prevMonthLastDay = formatDateKey(new Date(viewYear, viewMonth, 0));
    return compareDateKeys(prevMonthLastDay, minDate) >= 0;
  }, [viewYear, viewMonth, minDate]);

  const canGoNextMonth = useMemo(() => {
    if (!maxDate) return true;
    const nextMonthFirstDay = formatDateKey(new Date(viewYear, viewMonth + 1, 1));
    return compareDateKeys(nextMonthFirstDay, maxDate) <= 0;
  }, [viewYear, viewMonth, maxDate]);

  const yearChoices = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const minYear = parseDateKey(minDate)?.getFullYear() ?? currentYear;
    const defaultMaxYear = parseDateKey(maxDate)?.getFullYear() ?? Math.max(currentYear + 2, viewYear);
    const years = [];
    for (let y = minYear; y <= Math.max(minYear, defaultMaxYear); y += 1) {
      years.push(y);
    }
    return years;
  }, [minDate, maxDate, viewYear]);

  function selectDateKey(nextDateKey) {
    if (isDateDisabled(nextDateKey, { minDate, maxDate })) return;
    setDraftDate(nextDateKey);
    const parsed = parseDateKey(nextDateKey);
    if (parsed) {
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
    setMonthSelectorOpen(false);
  }

  function shiftMonth(delta) {
    const shifted = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(shifted.getFullYear());
    setViewMonth(shifted.getMonth());
  }

  function isMonthDisabled(year, monthIndex) {
    const monthStart = formatDateKey(new Date(year, monthIndex, 1));
    const monthEnd = formatDateKey(new Date(year, monthIndex + 1, 0));
    if (minDate && compareDateKeys(monthEnd, minDate) < 0) return true;
    if (maxDate && compareDateKeys(monthStart, maxDate) > 0) return true;
    return false;
  }

  function updateTimePart(nextHour, nextMinutes, nextPeriod) {
    setDraftTime(`${nextHour}:${nextMinutes} ${nextPeriod}`);
  }

  function handleConfirm() {
    onConfirm?.({
      date: draftDate,
      time: `${parsedTime.hour}:${parsedTime.minutes} ${parsedTime.period}`
    });
  }

  const headerTitle = title || (
    mode === 'date'
      ? 'Choose date'
      : mode === 'time'
        ? 'Choose time'
        : 'Choose date & time'
  );

  const summaryText = mode === 'time'
    ? `${parsedTime.hour}:${parsedTime.minutes} ${parsedTime.period}`
    : mode === 'date'
      ? formatFullDisplayDate(draftDate)
      : `${formatFullDisplayDate(draftDate)} • ${parsedTime.hour}:${parsedTime.minutes} ${parsedTime.period}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 bg-black/75 items-center justify-center px-4 py-6">
        <View className="w-full max-w-sm max-h-[90%] bg-[#0C1424] border border-white/[0.12] rounded-3xl p-5 shadow-2xl">
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            {/* Header */}
            <View className="flex-row items-center gap-3 mb-3.5">
              <View className="w-10 h-10 rounded-2xl bg-[#00E5FF]/[0.12] border border-[#00E5FF]/25 items-center justify-center">
                {activeTab === 'time'
                  ? <ClockIcon size={18} color="#00E5FF" />
                  : <CalendarIcon size={18} color="#00E5FF" />}
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-white text-lg font-extrabold">{headerTitle}</Text>
                <Text className="text-slate-400 text-xs" numberOfLines={1}>
                  {subtitle || summaryText}
                </Text>
              </View>
            </View>

            {/* Live selection pill */}
            <View className="bg-[#121D33] border border-white/[0.08] rounded-2xl px-3.5 py-2.5 mb-3.5 flex-row items-center justify-between">
              <Text className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Selected</Text>
              <Text className="text-[#00E5FF] text-xs font-extrabold">{summaryText}</Text>
            </View>

            {/* Date / Time Tabs */}
            {mode === 'datetime' ? (
              <View className="flex-row bg-[#070D19] p-1 rounded-2xl border border-white/[0.08] mb-4">
                <TouchableOpacity
                  className={`flex-1 py-2 rounded-xl items-center flex-row justify-center gap-1.5 ${activeTab === 'date' ? 'bg-[#00E5FF]' : ''}`}
                  onPress={() => setActiveTab('date')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'date' }}
                >
                  <CalendarIcon size={13} color={activeTab === 'date' ? '#060B14' : '#94A3B8'} />
                  <Text className={`font-extrabold text-xs ${activeTab === 'date' ? 'text-[#060B14]' : 'text-slate-400'}`}>Date</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  className={`flex-1 py-2 rounded-xl items-center flex-row justify-center gap-1.5 ${activeTab === 'time' ? 'bg-[#00E5FF]' : ''}`}
                  onPress={() => setActiveTab('time')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'time' }}
                >
                  <ClockIcon size={13} color={activeTab === 'time' ? '#060B14' : '#94A3B8'} />
                  <Text className={`font-extrabold text-xs ${activeTab === 'time' ? 'text-[#060B14]' : 'text-slate-400'}`}>Time</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* CALENDAR DATE VIEW */}
            {activeTab === 'date' ? (
              <View>
                {/* Month & Year Navigation Header */}
                <View className="flex-row items-center justify-between mb-3">
                  <TouchableOpacity
                    className={`w-9 h-9 rounded-xl border items-center justify-center ${
                      canGoPrevMonth
                        ? 'bg-[#121D33] border-white/[0.12]'
                        : 'bg-white/[0.02] border-white/[0.05] opacity-30'
                    }`}
                    onPress={() => shiftMonth(-1)}
                    disabled={!canGoPrevMonth}
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                  >
                    <ChevronLeftIcon size={17} color="#FFFFFF" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    className="px-3.5 py-2 rounded-xl bg-[#121D33] border border-white/[0.10] flex-row items-center gap-1.5"
                    onPress={() => setMonthSelectorOpen((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityLabel="Choose month and year"
                  >
                    <Text className="text-white text-sm font-extrabold">
                      {MONTH_NAMES[viewMonth]} {viewYear}
                    </Text>
                    {monthSelectorOpen
                      ? <ChevronUpIcon size={14} color="#00E5FF" />
                      : <ChevronDownIcon size={14} color="#00E5FF" />}
                  </TouchableOpacity>

                  <TouchableOpacity
                    className={`w-9 h-9 rounded-xl border items-center justify-center ${
                      canGoNextMonth
                        ? 'bg-[#121D33] border-white/[0.12]'
                        : 'bg-white/[0.02] border-white/[0.05] opacity-30'
                    }`}
                    onPress={() => shiftMonth(1)}
                    disabled={!canGoNextMonth}
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                  >
                    <ChevronRightIcon size={17} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                {monthSelectorOpen ? (
                  <View className="bg-[#080F1D] rounded-2xl p-3 border border-white/[0.08] mb-2">
                    {yearChoices.length > 1 ? (
                      <View className="flex-row gap-2 mb-3">
                        {yearChoices.map((year) => {
                          const active = viewYear === year;
                          return (
                            <TouchableOpacity
                              key={year}
                              className={`flex-1 py-2 rounded-xl items-center border ${
                                active
                                  ? 'bg-[#FF5E36] border-[#FF5E36]'
                                  : 'bg-[#121D33] border-white/[0.10]'
                              }`}
                              onPress={() => setViewYear(year)}
                            >
                              <Text className="text-white font-extrabold text-xs">{year}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : null}

                    {[0, 3, 6, 9].map((rowStart) => (
                      <View key={rowStart} className="flex-row gap-2 mb-2 last:mb-0">
                        {[0, 1, 2].map((colOffset) => {
                          const monthIdx = rowStart + colOffset;
                          const disabled = isMonthDisabled(viewYear, monthIdx);
                          const active = viewMonth === monthIdx;
                          return (
                            <TouchableOpacity
                              key={monthIdx}
                              className={`flex-1 py-2.5 rounded-xl items-center border ${
                                active
                                  ? 'bg-[#00E5FF] border-[#00E5FF]'
                                  : disabled
                                    ? 'bg-white/[0.02] border-white/[0.04] opacity-25'
                                    : 'bg-[#121D33] border-white/[0.08]'
                              }`}
                              disabled={disabled}
                              onPress={() => {
                                setViewMonth(monthIdx);
                                setMonthSelectorOpen(false);
                              }}
                            >
                              <Text className={`font-extrabold text-xs ${active ? 'text-[#060B14]' : 'text-white'}`}>
                                {SHORT_MONTH_NAMES[monthIdx]}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View className="bg-[#080F1D] rounded-2xl p-2.5 border border-white/[0.08]">
                    {/* Weekday labels */}
                    <View className="flex-row mb-1.5">
                      {WEEKDAY_LABELS.map((dayName) => (
                        <View key={dayName} className="flex-1 items-center py-1">
                          <Text className="text-slate-400 text-[11px] font-bold">{dayName}</Text>
                        </View>
                      ))}
                    </View>

                    {/* Calendar day rows */}
                    {calendarWeeks.map((week, weekIndex) => (
                      <View key={weekIndex} className="flex-row mb-1 last:mb-0">
                        {week.map((cell) => {
                          const disabled = isDateDisabled(cell.dateKey, { minDate, maxDate });
                          const selected = draftDate === cell.dateKey;
                          const isToday = cell.dateKey === todayKey;

                          return (
                            <View key={cell.dateKey} className="flex-1 p-0.5">
                              <TouchableOpacity
                                className={`h-10 rounded-xl items-center justify-center border ${
                                  selected
                                    ? 'bg-[#00E5FF] border-[#00E5FF]'
                                    : isToday
                                      ? 'bg-[#00E5FF]/10 border-[#00E5FF]/50'
                                      : 'border-transparent'
                                } ${disabled ? 'opacity-20' : !cell.inCurrentMonth ? 'opacity-35' : ''}`}
                                disabled={disabled}
                                onPress={() => selectDateKey(cell.dateKey)}
                                accessibilityRole="button"
                                accessibilityLabel={formatFullDisplayDate(cell.dateKey)}
                                accessibilityState={{ selected, disabled }}
                              >
                                <Text
                                  className={`text-xs font-extrabold ${
                                    selected
                                      ? 'text-[#060B14]'
                                      : isToday
                                        ? 'text-[#00E5FF]'
                                        : 'text-slate-100'
                                  }`}
                                >
                                  {cell.day}
                                </Text>
                                {isToday && !selected ? (
                                  <View className="w-1 h-1 rounded-full bg-[#00E5FF] mt-0.5" />
                                ) : null}
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ) : (
              /* TIME PICKER VIEW */
              <View>
                <Text className="text-slate-300 text-xs font-bold mb-2">Hour</Text>
                {HOUR_ROWS.map((row, rowIndex) => (
                  <View key={rowIndex} className="flex-row gap-1.5 mb-1.5">
                    {row.map((hour) => {
                      const selected = parsedTime.hour === hour;
                      return (
                        <TouchableOpacity
                          key={hour}
                          className={`flex-1 py-2.5 rounded-xl items-center border ${
                            selected
                              ? 'bg-[#00E5FF] border-[#00E5FF]'
                              : 'bg-[#121D33] border-white/[0.08]'
                          }`}
                          onPress={() => updateTimePart(hour, parsedTime.minutes, parsedTime.period)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text className={`font-extrabold text-sm ${selected ? 'text-[#060B14]' : 'text-white'}`}>
                            {hour}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                <Text className="text-slate-300 text-xs font-bold mt-3 mb-2">Minutes</Text>
                {MINUTE_ROWS.map((row, rowIndex) => (
                  <View key={rowIndex} className="flex-row gap-1.5 mb-1.5">
                    {row.map((minutes) => {
                      const selected = parsedTime.minutes === minutes;
                      return (
                        <TouchableOpacity
                          key={minutes}
                          className={`flex-1 py-2.5 rounded-xl items-center border ${
                            selected
                              ? 'bg-[#00E5FF] border-[#00E5FF]'
                              : 'bg-[#121D33] border-white/[0.08]'
                          }`}
                          onPress={() => updateTimePart(parsedTime.hour, minutes, parsedTime.period)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text className={`font-extrabold text-xs ${selected ? 'text-[#060B14]' : 'text-white'}`}>
                            {minutes}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                <Text className="text-slate-300 text-xs font-bold mt-3 mb-2">Period</Text>
                <View className="flex-row gap-2">
                  {PERIOD_OPTIONS.map((period) => {
                    const selected = parsedTime.period === period;
                    return (
                      <TouchableOpacity
                        key={period}
                        className={`flex-1 py-2.5 rounded-xl items-center border ${
                          selected
                            ? 'bg-[#FF5E36] border-[#FF5E36]'
                            : 'bg-[#121D33] border-white/[0.08]'
                        }`}
                        onPress={() => updateTimePart(parsedTime.hour, parsedTime.minutes, period)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text className="text-white font-extrabold text-sm">{period}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Action Buttons */}
            <View className="flex-row gap-3 mt-5">
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-[#121D33] border border-white/[0.10] items-center"
                onPress={onCancel}
                accessibilityRole="button"
              >
                <Text className="text-slate-200 font-bold text-sm">Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-[#FF5E36] items-center"
                onPress={handleConfirm}
                accessibilityRole="button"
              >
                <Text className="text-white font-extrabold text-sm">Apply</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
