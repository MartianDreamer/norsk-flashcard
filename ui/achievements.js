let achievementRequest = 0;
let achievementDayTimer;
let achievementData;
let calendarMonth;
let calendarDay;
let calendarMonthAnimation;
let calendarHeightAnimation;
let calendarSelectionAnimation;
let statisticsPreset = '1w';
let statisticsCustomDates;
let statisticsResult;
let statisticsAnimation;

const achievementWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const achievementDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
const achievementMonth = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const achievementRange = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const formatStreak = days => `${days} ${days === 1 ? 'day' : 'days'}`;

const achievementCalendar = document.getElementById('achievement-calendar');
const calendarGrid = document.getElementById('achievement-calendar-grid');
const calendarDays = document.getElementById('achievement-calendar-dates');
const calendarNext = document.getElementById('achievement-calendar-next');
const calendarSelection = document.getElementById('achievement-calendar-selection');
const calendarStudyDate = document.getElementById('calendar-study-date');
const calendarLearnedCount = document.getElementById('calendar-learned-count');
const calendarReviewedCount = document.getElementById('calendar-reviewed-count');
const calendarStudyNote = document.getElementById('calendar-study-note');
const monthOf = day => new Date(`${day.slice(0, 7)}-01`);
const dayKey = date => date.toISOString().slice(0, 10);
const currentMonth = () => monthOf(achievementData.today);

const shiftCalendarMonth = (month, offset) => {
  const date = new Date(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date;
};

const lastDayOfMonth = month => {
  const date = shiftCalendarMonth(month, 1);
  date.setUTCDate(0);
  return date;
};

const renderCalendarDays = (body, month, renderDay) => {
  const monthKey = dayKey(month).slice(0, 7);
  const lastNumber = lastDayOfMonth(month).getUTCDate();
  const startColumn = (month.getUTCDay() + 6) % 7;
  const rows = [];
  for (let index = 0; index < startColumn + lastNumber; index += 7) {
    const row = document.createElement('tr');
    for (let column = 0; column < 7; column++) {
      const cell = row.insertCell();
      const number = index + column - startColumn + 1;
      if (number < 1 || number > lastNumber) continue;
      const day = `${monthKey}-${String(number).padStart(2, '0')}`;
      renderDay(cell, day, number, column, lastNumber);
    }
    rows.push(row);
  }
  body.replaceChildren(...rows);
};

const animateCalendarDays = (body, direction) => body.animate({
  opacity: [0, 1],
  transform: [`translateX(${direction * 14}px)`, 'translateX(0)']
}, {
  duration: 220 * ANIM_SPEED_SCALES[currentAnimSpeed],
  easing: 'cubic-bezier(0.4, 0, 0.2, 1)'
});

const selectCalendarDay = (day, animate = false) => {
  calendarDay = day;
  for (const button of calendarDays.querySelectorAll('button:enabled')) {
    button.setAttribute('aria-pressed', String(button.dataset.day === day));
  }

  const { activity, streaks } = achievementData;
  const { added = 0, reviewed = 0 } = activity.find(entry => entry.day === day) ?? {};
  const streak = streaks.find(entry => entry.start <= day && entry.end >= day);
  calendarStudyDate.dateTime = day;
  calendarStudyDate.textContent = achievementDate.format(new Date(day));
  calendarLearnedCount.textContent = added;
  calendarReviewedCount.textContent = reviewed;
  calendarStudyNote.textContent = streak
    ? `${streak.days}-day streak · ${achievementRange.formatRange(new Date(streak.start), new Date(streak.end))}`
    : added || reviewed ? '' : 'No study activity.';

  calendarSelectionAnimation?.cancel();
  if (animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    calendarSelectionAnimation = calendarSelection.animate({ opacity: [0.7, 1] }, {
      duration: 120 * ANIM_SPEED_SCALES[currentAnimSpeed],
      easing: 'ease-out'
    });
  }
};

const renderAchievementCalendar = () => {
  const { today, currentStreak, longestStreak, streaks } = achievementData;
  const latestMonth = currentMonth();
  if (calendarMonth > latestMonth) calendarMonth = latestMonth;

  const focusedDate = calendarDays.contains(document.activeElement) ? document.activeElement : null;
  const focusNext = calendarNext.matches(':focus-visible') && calendarMonth >= latestMonth;
  document.getElementById('calendar-current-streak').textContent = formatStreak(currentStreak);
  document.getElementById('calendar-longest-streak').textContent = formatStreak(longestStreak);
  document.getElementById('achievement-calendar-month').textContent = achievementMonth.format(calendarMonth);
  calendarNext.disabled = calendarMonth >= latestMonth;

  const firstDay = dayKey(calendarMonth);
  const lastDay = dayKey(lastDayOfMonth(calendarMonth));
  const lastEligibleDay = lastDay < today ? lastDay : today;
  const selectedDay = calendarDay >= firstDay && calendarDay <= lastEligibleDay ? calendarDay : lastEligibleDay;
  const visibleStreaks = streaks.filter(streak => streak.end >= firstDay && streak.start <= lastDay);
  let dateToFocus;
  renderCalendarDays(calendarDays, calendarMonth, (cell, day, number, column, lastNumber) => {
    const streak = visibleStreaks.find(entry => entry.start <= day && entry.end >= day);
    const date = document.createElement('button');
    const label = document.createElement('span');
    const description = achievementDate.format(new Date(day));
    date.type = 'button';
    date.disabled = day > today;
    date.dataset.day = day;
    date.setAttribute('aria-label', streak ? `${description} · Complete` : description);
    label.textContent = number;
    date.append(label);
    if (day === today) date.setAttribute('aria-current', 'date');
    if (streak) {
      cell.classList.add('is-complete');
      cell.classList.toggle('is-start', number === 1 || column === 0 || streak.start === day);
      cell.classList.toggle('is-end', number === lastNumber || column === 6 || streak.end === day);
    }
    if (!date.disabled && day === focusedDate?.dataset.day) dateToFocus = date;
    cell.append(date);
  });
  selectCalendarDay(selectedDay);
  if (focusedDate || focusNext) {
    (dateToFocus ?? calendarDays.querySelector('[aria-pressed="true"]')).focus({ preventScroll: true });
  }
};

const moveCalendarMonth = (offset) => {
  const next = shiftCalendarMonth(calendarMonth, offset);
  if (next > currentMonth()) return;
  const animate = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  const fromHeight = animate ? achievementCalendar.getBoundingClientRect().height : 0;
  calendarHeightAnimation?.cancel();
  calendarMonthAnimation?.cancel();
  calendarMonth = next;
  renderAchievementCalendar();
  if (!animate) return;

  const toHeight = achievementCalendar.getBoundingClientRect().height;
  const timing = {
    duration: 220 * ANIM_SPEED_SCALES[currentAnimSpeed],
    easing: 'cubic-bezier(0.4, 0, 0.2, 1)'
  };
  if (fromHeight !== toHeight) {
    calendarHeightAnimation = achievementCalendar.animate({
      height: [`${fromHeight}px`, `${toHeight}px`]
    }, timing);
  }
  calendarMonthAnimation = animateCalendarDays(calendarDays, offset);
};

const renderCalendarWeekdays = row => {
  for (let index = 0; index < 7; index++) {
    const heading = document.createElement('th');
    heading.scope = 'col';
    heading.textContent = achievementWeekday.format(new Date(Date.UTC(2024, 0, 1 + index)));
    row.append(heading);
  }
};

renderCalendarWeekdays(document.getElementById('achievement-calendar-weekdays'));

document.getElementById('achievement-calendar-open').addEventListener('click', () => {
  if (!achievementData) return;
  calendarMonth = currentMonth();
  calendarDay = achievementData.today;
  renderAchievementCalendar();
  achievementCalendar.showModal();
});
document.getElementById('achievement-calendar-prev').addEventListener('click', () => moveCalendarMonth(-1));
calendarNext.addEventListener('click', () => moveCalendarMonth(1));

const bindCalendarDismiss = dialog => {
  let backdropPress;

  const isBackdrop = event => {
    if (event.target !== dialog) return false;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    return event.clientX < left || event.clientX > right ||
      event.clientY < top || event.clientY > bottom;
  };

  const dismiss = async () => {
    if (!dialog.open || dialog.classList.contains('is-closing')) return;
    if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      dialog.close();
      return;
    }

    const duration = 160 * ANIM_SPEED_SCALES[currentAnimSpeed];
    dialog.style.setProperty('--calendar-close-duration', `${duration}ms`);
    dialog.classList.add('is-closing');
    const animation = dialog.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px) scale(0.97)' }],
      { duration, easing: 'ease-in', fill: 'forwards' }
    );
    await animation.finished.catch(() => {});
    dialog.close();
    animation.cancel();
    dialog.classList.remove('is-closing');
  };

  dialog.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    backdropPress = isBackdrop(event) ? { x: event.clientX, y: event.clientY } : null;
  });
  for (const type of ['pointercancel', 'close']) {
    dialog.addEventListener(type, () => { backdropPress = null; });
  }
  dialog.addEventListener('click', event => {
    const press = backdropPress;
    backdropPress = null;
    if (dialog.classList.contains('is-closing')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (press && event.detail > 0 && isBackdrop(event) &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 8) dismiss();
  }, true);
  for (const type of ['submit', 'cancel']) {
    dialog.addEventListener(type, event => {
      event.preventDefault();
      dismiss();
    });
  }

  return dismiss;
};

bindCalendarDismiss(achievementCalendar);

const bindCalendarGrid = (dialog, grid, moveMonth, selectDate) => {
  let pointer;
  let swiped = false;
  grid.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    swiped = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  window.addEventListener('pointercancel', event => {
    if (pointer?.id === event.pointerId) pointer = null;
  });
  window.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer = null;
    if (!dialog.open || dialog.classList.contains('is-closing') || Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy) * 1.3) return;
    swiped = true;
    moveMonth(dx < 0 ? 1 : -1);
  });
  grid.addEventListener('click', event => {
    if (!swiped || event.detail === 0) selectDate(event);
  });
  dialog.addEventListener('close', () => {
    pointer = null;
    swiped = false;
  });
};

bindCalendarGrid(achievementCalendar, calendarGrid, moveCalendarMonth, event => {
  const day = event.target.closest('button:enabled')?.dataset.day;
  if (day && day !== calendarDay) selectCalendarDay(day, true);
});
achievementCalendar.addEventListener('close', () => {
  calendarHeightAnimation?.cancel();
  calendarMonthAnimation?.cancel();
  calendarSelectionAnimation?.cancel();
});

const renderAchievementGoal = (id, count, goal) => {
  const progress = document.getElementById(`achievement-${id}-progress`);
  progress.max = goal;
  progress.value = count;
  document.getElementById(`achievement-${id}-count`).textContent = `${count} / ${goal}`;
};

const renderAchievements = ({ today, currentStreak, longestStreak, recentDays, challenge }) => {
  document.getElementById('achievement-current-streak').textContent = formatStreak(currentStreak);
  document.getElementById('achievement-longest-streak').textContent = formatStreak(longestStreak);
  renderAchievementGoal('added', challenge.added, challenge.dailyWordGoal);
  renderAchievementGoal('reviewed', challenge.reviewed, challenge.dailyReviewGoal);
  document.getElementById('achievement-completed').classList.toggle('hidden', !challenge.completed);

  const days = recentDays.map(({ day, completed }) => {
    const date = new Date(day);
    const item = document.createElement('span');
    item.className = 'achievement-recent-day';
    item.classList.toggle('is-complete', completed);
    if (day === today) item.setAttribute('aria-current', 'date');

    const weekday = document.createElement('time');
    weekday.dateTime = day;
    weekday.textContent = achievementWeekday.format(date);
    const mark = document.createElement('span');
    mark.className = 'achievement-day-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = completed ? '✓' : '';
    const description = `${achievementDate.format(date)} · ${completed ? 'Complete' : 'Incomplete'}`;
    weekday.setAttribute('aria-label', description);
    item.title = description;
    item.append(mark, weekday);
    return item;
  });
  document.getElementById('achievement-recent-days').replaceChildren(...days);
};

const statisticsRanges = document.getElementById('achievement-statistics-ranges');
const statisticsResults = document.getElementById('achievement-statistics-results');
const statisticsNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const formatStatisticsNumber = value => value > 0 && value < 0.01
  ? `<${statisticsNumber.format(0.01)}` : statisticsNumber.format(value);

const renderActivityStatistics = (animate = false) => {
  const { today, activity } = achievementData;
  const range = statisticsPreset === 'custom' ? statisticsCustomDates : statisticsPreset;
  statisticsResult = AppApi.summarizeDailyActivity(activity, today, range);
  const { start, end, reviewed, added } = statisticsResult;
  const text = {
    period: achievementRange.formatRange(new Date(start), new Date(end)),
    'reviewed-mean': formatStatisticsNumber(reviewed.mean),
    'reviewed-median': formatStatisticsNumber(reviewed.median),
    'added-mean': formatStatisticsNumber(added.mean),
    'added-median': formatStatisticsNumber(added.median)
  };
  for (const [id, value] of Object.entries(text)) {
    const element = document.getElementById(`achievement-statistics-${id}`);
    if (element.textContent !== value) element.textContent = value;
  }

  if (animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    statisticsAnimation?.cancel();
    statisticsAnimation = statisticsResults.animate({ opacity: [0.45, 1], transform: ['translateY(3px)', 'translateY(0)'] }, {
      duration: 160 * ANIM_SPEED_SCALES[currentAnimSpeed],
      easing: 'ease-out'
    });
  }
};

const selectStatisticsPreset = preset => {
  statisticsPreset = preset;
  for (const button of statisticsRanges.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.range === preset));
  }
  renderActivityStatistics(true);
};

const datePicker = document.getElementById('achievement-statistics-custom');
const closeDatePicker = bindCalendarDismiss(datePicker);
const datePickerEndpoints = document.getElementById('achievement-date-picker-endpoints');
const datePickerGrid = document.getElementById('achievement-date-picker-grid');
const datePickerDays = document.getElementById('achievement-date-picker-days');
const datePickerMonth = document.getElementById('achievement-date-picker-month');
const datePickerPrev = document.getElementById('achievement-date-picker-prev');
const datePickerNext = document.getElementById('achievement-date-picker-next');
let datePickerDraft;
let datePickerEndpoint;
let datePickerDay;
let datePickerAnimation;

const earliestPickerDay = () => datePickerEndpoint === 'end' ? datePickerDraft.start : '0001-01-01';

const renderDatePicker = (focusDay = false) => {
  const month = monthOf(datePickerDay);
  const earliest = earliestPickerDay();
  const { start, end } = datePickerDraft;
  const { today } = achievementData;
  const heading = achievementMonth.format(month);
  if (datePickerMonth.textContent !== heading) datePickerMonth.textContent = heading;
  datePickerPrev.disabled = month <= monthOf(earliest);
  datePickerNext.disabled = month >= currentMonth();
  for (const button of datePickerEndpoints.querySelectorAll('button')) {
    const endpoint = button.dataset.endpoint;
    button.setAttribute('aria-pressed', String(endpoint === datePickerEndpoint));
    button.querySelector('strong').textContent = achievementRange.format(new Date(datePickerDraft[endpoint]));
  }

  renderCalendarDays(datePickerDays, month, (cell, day, number, column, lastNumber) => {
    const button = document.createElement('button');
    const isEndpoint = day === start || day === end;
    button.type = 'button';
    button.textContent = number;
    button.dataset.day = day;
    button.tabIndex = day === datePickerDay ? 0 : -1;
    button.disabled = day < earliest || day > today;
    button.setAttribute('aria-label', achievementDate.format(new Date(day)));
    button.setAttribute('aria-pressed', String(isEndpoint));
    if (day === today) button.setAttribute('aria-current', 'date');
    if (day >= start && day <= end) {
      cell.classList.add('is-in-range');
      cell.classList.toggle('is-start', day === start || number === 1 || column === 0);
      cell.classList.toggle('is-end', day === end || number === lastNumber || column === 6);
    }
    cell.append(button);
  });
  if (focusDay) datePickerDays.querySelector('[tabindex="0"]').focus({ preventScroll: true });
};

const showDatePickerDay = (day, focusDay = false) => {
  const earliest = earliestPickerDay();
  const { today } = achievementData;
  const previousMonth = datePickerDay.slice(0, 7);
  datePickerDay = day < earliest ? earliest : day > today ? today : day;
  const month = datePickerDay.slice(0, 7);
  renderDatePicker(focusDay);
  if (month !== previousMonth && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
    datePickerAnimation?.cancel();
    datePickerAnimation = animateCalendarDays(datePickerDays, month > previousMonth ? 1 : -1);
  }
};

const moveDatePickerMonth = (offset, focusDay = false) => {
  const month = shiftCalendarMonth(monthOf(datePickerDay), offset);
  const monthEnd = lastDayOfMonth(month).getUTCDate();
  month.setUTCDate(Math.min(Number(datePickerDay.slice(8)), monthEnd));
  showDatePickerDay(dayKey(month), focusDay);
};

renderCalendarWeekdays(document.getElementById('achievement-date-picker-weekdays'));

datePickerPrev.addEventListener('click', () => moveDatePickerMonth(-1));
datePickerNext.addEventListener('click', () => moveDatePickerMonth(1));
datePickerEndpoints.addEventListener('click', event => {
  const endpoint = event.target.closest('button')?.dataset.endpoint;
  if (!endpoint) return;
  datePickerEndpoint = endpoint;
  showDatePickerDay(datePickerDraft[endpoint]);
});

bindCalendarGrid(datePicker, datePickerGrid, moveDatePickerMonth, event => {
  const day = event.target.closest('button')?.dataset.day;
  if (!day) return;
  datePickerDraft[datePickerEndpoint] = day;
  if (datePickerEndpoint === 'start') {
    if (datePickerDraft.end < day) datePickerDraft.end = day;
    datePickerEndpoint = 'end';
  }
  showDatePickerDay(day, true);
});

const datePickerArrowDays = new Map([['ArrowLeft', -1], ['ArrowRight', 1], ['ArrowUp', -7], ['ArrowDown', 7]]);
datePickerGrid.addEventListener('keydown', event => {
  const offset = datePickerArrowDays.get(event.key);
  if (offset) {
    event.preventDefault();
    const date = new Date(datePickerDay);
    date.setUTCDate(date.getUTCDate() + offset);
    showDatePickerDay(dayKey(date), true);
  } else if (event.key === 'PageUp' || event.key === 'PageDown') {
    event.preventDefault();
    const direction = event.key === 'PageUp' ? -1 : 1;
    moveDatePickerMonth(direction * (event.shiftKey ? 12 : 1), true);
  }
});

datePicker.addEventListener('close', () => datePickerAnimation?.cancel());
document.getElementById('achievement-date-picker-apply').addEventListener('click', () => {
  statisticsCustomDates = datePickerDraft;
  closeDatePicker();
  selectStatisticsPreset('custom');
});

statisticsRanges.addEventListener('click', event => {
  const preset = event.target.closest('button')?.dataset.range;
  if (preset === 'custom') {
    const { start, end } = statisticsCustomDates ?? statisticsResult;
    datePickerDraft = { start, end };
    datePickerEndpoint = 'start';
    datePickerDay = start;
    renderDatePicker();
    datePicker.showModal();
  } else if (preset && preset !== statisticsPreset) {
    selectStatisticsPreset(preset);
  }
});

const refreshAchievements = () => {
  if (currentTab !== 'achievements' || !window.AppApi) return;
  const request = ++achievementRequest;
  const status = document.getElementById('achievements-status');
  const content = document.getElementById('achievements-content');

  clearTimeout(achievementDayTimer);
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  achievementDayTimer = setTimeout(refreshAchievements, midnight.getTime() - Date.now() + 50);

  AppApi.getAchievements().then(data => {
    if (request !== achievementRequest || currentTab !== 'achievements') return;
    const dayChanged = data.today !== achievementData?.today;
    achievementData = data;
    renderAchievements(data);
    renderActivityStatistics();
    if (achievementCalendar.open) renderAchievementCalendar();
    if (datePicker.open && dayChanged) renderDatePicker(datePickerDays.contains(document.activeElement));
    status.classList.add('hidden');
    content.classList.remove('hidden');
  }).catch(() => {
    if (request !== achievementRequest) return;
    status.textContent = 'Unable to load achievements.';
    status.classList.remove('hidden');
    content.classList.add('hidden');
  });
};

window.addEventListener('focus', refreshAchievements);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshAchievements();
});
