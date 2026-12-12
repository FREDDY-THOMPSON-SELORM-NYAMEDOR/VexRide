import React, { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { CalendarIcon, ClockIcon } from './Icons';
import {
  MONTH_NAMES,
  SHORT_MONTH_NAMES,
  WEEKDAY_LABELS,
  addDays,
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

  const quickDateOptions = useMemo(() => {
    const anchorNow = parseDateKey(todayKey) || new Date();
    return [
      { label: 'Today', dateKey: formatDateKey(anchorNow) },
      { label: 'Tomorrow', dateKey: formatDateKey(addDays(anchorNow, 1)) },
      { label: '+3 days', dateKey: formatDateKey(addDays(anchorNow, 3)) },
      { label: 'Next week', dateKey: formatDateKey(addDays(anchorNow, 7)) }
    ].filter((option) => !isDateDisabled(option.dateKey, { minDate, maxDate }));
  }, [minDate, maxDate, todayKey]);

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
      <View className="flex-1 bg-[#050c1a]/85 items-center justify-center px-4 py-6">
        <View className="w-full max-w-sm max-h-[90%] bg-[#0b172a] border border-[#00f2fe]/35 rounded-3xl p-5 shadow-2xl">
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            {/* Header */}
            <View className="flex-row items-center gap-3 mb-3">
              <View className="w-10 h-10 rounded-2xl bg-[#00f2fe]/15 border border-[#00f2fe]/35 items-center justify-center">
                {activeTab === 'time'
                  ? <ClockIcon size={19} color="#00f2fe" />
                  : <CalendarIcon size={19} color="#00f2fe" />}
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-white text-lg font-black">{headerTitle}</Text>
                <Text className="text-[#8eb4c6] text-xs" numberOfLines={1}>
                  {subtitle || summaryText}
                </Text>
              </View>
            </View>

            {/* Live selection pill */}
            <View className="bg-[#061426] border border-[#00f2fe]/25 rounded-2xl px-3.5 py-2.5 mb-3.5 flex-row items-center justify-between">
              <Text className="text-[#8eb4c6] text-[10px] font-extrabold uppercase tracking-wider">Selected</Text>
              <Text className="text-[#00f2fe] text-xs font-black">{summaryText}</Text>
            </View>

            {/* Date / Time Tabs for combined datetime mode */}
            {mode === 'datetime' ? (
              <View className="flex-row bg-[#050e1d] p-1 rounded-2xl border border-white/[0.08] mb-4">
                <TouchableOpacity
                  className={`flex-1 py-2 rounded-xl items-center flex-row justify-center gap-1.5 ${activeTab === 'date' ? 'bg-[#00f2fe]' : ''}`}
                  onPress={() => setActiveTab('date')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'date' }}
                >
                  <CalendarIcon size={13} color={activeTab === 'date' ? '#061426' : '#8eb4c6'} />
                  <Text className={`font-black text-xs ${activeTab === 'date' ? 'text-[#061426]' : 'text-[#8eb4c6]'}`}>Date</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  className={`flex-1 py-2 rounded-xl items-center flex-row justify-center gap-1.5 ${activeTab === 'time' ? 'bg-[#00f2fe]' : ''}`}
                  onPress={() => setActiveTab('time')}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === 'time' }}
                >
                  <ClockIcon size={13} color={activeTab === 'time' ? '#061426' : '#8eb4c6'} />
                  <Text className={`font-black text-xs ${activeTab === 'time' ? 'text-[#061426]' : 'text-[#8eb4c6]'}`}>Time</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* CALENDAR DATE VIEW */}
            {activeTab === 'date' ? (
              <View>
                {/* Quick date shortcuts */}
                {quickDateOptions.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5 mb-3.5">
                    {quickDateOptions.map((option) => {
                      const isSelected = draftDate === option.dateKey;
                      return (
                        <TouchableOpacity
                          key={option.label}
                          className={`px-3 py-1.5 rounded-xl border ${
                            isSelected
                              ? 'bg-[#00f2fe] border-[#00f2fe]'
                              : 'bg-white/[0.05] border-white/[0.12]'
                          }`}
                          onPress={() => selectDateKey(option.dateKey)}
                          accessibilityRole="button"
                          accessibilityLabel={`Select ${option.label}`}
                        >
                          <Text className={`text-[11px] font-black ${isSelected ? 'text-[#061426]' : 'text-[#c9e5f4]'}`}>
                            {option.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : null}

                {/* Month & Year Navigation Header */}
                <View className="flex-row items-center justify-between mb-3">
                  <TouchableOpacity
                    className={`w-9 h-9 rounded-xl border items-center justify-center ${
                      canGoPrevMonth
                        ? 'bg-white/[0.06] border-white/[0.14]'
                        : 'bg-white/[0.02] border-white/[0.06] opacity-35'
                    }`}
                    onPress={() => shiftMonth(-1)}
                    disabled={!canGoPrevMonth}
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                  >
                    <Text className="text-white text-lg font-black leading-5">‹</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    className="px-3.5 py-2 rounded-xl bg-white/[0.05] border border-white/[0.12] flex-row items-center gap-1.5"
                    onPress={() => setMonthSelectorOpen((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityLabel="Choose month and year"
                  >
                    <Text className="text-white text-sm font-black">
                      {MONTH_NAMES[viewMonth]} {viewYear}
                    </Text>
                    <Text className="text-[#00f2fe] text-[10px] font-black">
                      {monthSelectorOpen ? '▲' : '▼'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    className={`w-9 h-9 rounded-xl border items-center justify-center ${
                      canGoNextMonth
                        ? 'bg-white/[0.06] border-white/[0.14]'
                        : 'bg-white/[0.02] border-white/[0.06] opacity-35'
                    }`}
                    onPress={() => shiftMonth(1)}
                    disabled={!canGoNextMonth}
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                  >
                    <Text className="text-white text-lg font-black leading-5">›</Text>
                  </TouchableOpacity>
                </View>

                {monthSelectorOpen ? (
                  <View className="bg-[#061426] rounded-2xl p-3 border border-white/[0.1] mb-2">
                    {yearChoices.length > 1 ? (
                      <View className="flex-row gap-2 mb-3">
                        {yearChoices.map((year) => {
                          const active = viewYear === year;
                          return (
                            <TouchableOpacity
                              key={year}
                              className={`flex-1 py-2 rounded-xl items-center border ${
                                active
                                  ? 'bg-[#ff5e36] border-[#ff5e36]'
                                  : 'bg-white/[0.05] border-white/[0.12]'
                              }`}
                              onPress={() => setViewYear(year)}
                            >
                              <Text className="text-white font-black text-xs">{year}</Text>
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
                                  ? 'bg-[#00f2fe] border-[#00f2fe]'
                                  : disabled
                                    ? 'bg-white/[0.02] border-white/[0.05] opacity-30'
                                    : 'bg-white/[0.05] border-white/[0.12]'
                              }`}
                              disabled={disabled}
                              onPress={() => {
                                setViewMonth(monthIdx);
                                setMonthSelectorOpen(false);
                              }}
                            >
                              <Text className={`font-black text-xs ${active ? 'text-[#061426]' : 'text-white'}`}>
                                {SHORT_MONTH_NAMES[monthIdx]}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                ) : (
                  <View className="bg-[#061426]/80 rounded-2xl p-2.5 border border-white/[0.08]">
                    {/* Weekday labels */}
                    <View className="flex-row mb-1.5">
                      {WEEKDAY_LABELS.map((dayName) => (
                        <View key={dayName} className="flex-1 items-center py-1">
                          <Text className="text-[#8eb4c6] text-[11px] font-extrabold">{dayName}</Text>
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
                                    ? 'bg-[#00f2fe] border-[#00f2fe]'
                                    : isToday
                                      ? 'bg-[#00f2fe]/10 border-[#00f2fe]/55'
                                      : 'border-transparent'
                                } ${disabled ? 'opacity-25' : !cell.inCurrentMonth ? 'opacity-40' : ''}`}
                                disabled={disabled}
                                onPress={() => selectDateKey(cell.dateKey)}
                                accessibilityRole="button"
                                accessibilityLabel={formatFullDisplayDate(cell.dateKey)}
                                accessibilityState={{ selected, disabled }}
                              >
                                <Text
                                  className={`text-xs font-black ${
                                    selected
                                      ? 'text-[#061426]'
                                      : isToday
                                        ? 'text-[#00f2fe]'
                                        : 'text-white'
                                  }`}
                                >
                                  {cell.day}
                                </Text>
                                {isToday && !selected ? (
                                  <View className="w-1 h-1 rounded-full bg-[#00f2fe] mt-0.5" />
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
                <Text className="text-[#c9e5f4] text-xs font-extrabold mb-2">Hour</Text>
                {HOUR_ROWS.map((row, rowIndex) => (
                  <View key={rowIndex} className="flex-row gap-1.5 mb-1.5">
                    {row.map((hour) => {
                      const selected = parsedTime.hour === hour;
                      return (
                        <TouchableOpacity
                          key={hour}
                          className={`flex-1 py-2.5 rounded-xl items-center border ${
                            selected
                              ? 'bg-[#00f2fe] border-[#00f2fe]'
                              : 'bg-white/[0.05] border-white/[0.12]'
                          }`}
                          onPress={() => updateTimePart(hour, parsedTime.minutes, parsedTime.period)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text className={`font-black text-sm ${selected ? 'text-[#061426]' : 'text-white'}`}>
                            {hour}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                <Text className="text-[#c9e5f4] text-xs font-extrabold mt-3 mb-2">Minutes</Text>
                {MINUTE_ROWS.map((row, rowIndex) => (
                  <View key={rowIndex} className="flex-row gap-1.5 mb-1.5">
                    {row.map((minutes) => {
                      const selected = parsedTime.minutes === minutes;
                      return (
                        <TouchableOpacity
                          key={minutes}
                          className={`flex-1 py-2.5 rounded-xl items-center border ${
                            selected
                              ? 'bg-[#00f2fe] border-[#00f2fe]'
                              : 'bg-white/[0.05] border-white/[0.12]'
                          }`}
                          onPress={() => updateTimePart(parsedTime.hour, minutes, parsedTime.period)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text className={`font-black text-xs ${selected ? 'text-[#061426]' : 'text-white'}`}>
                            {minutes}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                <Text className="text-[#c9e5f4] text-xs font-extrabold mt-3 mb-2">Period</Text>
                <View className="flex-row gap-2">
                  {PERIOD_OPTIONS.map((period) => {
                    const selected = parsedTime.period === period;
                    return (
                      <TouchableOpacity
                        key={period}
                        className={`flex-1 py-2.5 rounded-xl items-center border ${
                          selected
                            ? 'bg-[#ff5e36] border-[#ff5e36]'
                            : 'bg-white/[0.05] border-white/[0.12]'
                        }`}
                        onPress={() => updateTimePart(parsedTime.hour, parsedTime.minutes, period)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text className="text-white font-black text-sm">{period}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Action Buttons */}
            <View className="flex-row gap-3 mt-5">
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-white/[0.06] border border-white/[0.12] items-center"
                onPress={onCancel}
                accessibilityRole="button"
              >
                <Text className="text-[#c9e5f4] font-extrabold text-sm">Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-[#ff5e36] border border-[#ff5e36]/60 items-center"
                onPress={handleConfirm}
                accessibilityRole="button"
              >
                <Text className="text-white font-black text-sm">Apply</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
