let achievementRequest = 0;
let achievementDayTimer;
let achievementData;
let calendarMonth;
let calendarMonthAnimation;
let calendarHeightAnimation;
let calendarPointer;
let calendarSwiped = false;

const achievementWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const achievementDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });
const achievementMonth = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const achievementRange = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const formatStreak = days => `${days} ${days === 1 ? 'day' : 'days'}`;

const achievementCalendar = document.getElementById('achievement-calendar');
const calendarGrid = document.getElementById('achievement-calendar-grid');
const calendarDays = document.getElementById('achievement-calendar-dates');
const calendarSelection = document.getElementById('achievement-calendar-selection');
const currentMonth = () => new Date(`${achievementData.today.slice(0, 7)}-01`);

const shiftCalendarMonth = (month, offset) => {
  const date = new Date(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date;
};

const selectCalendarStreak = (streak) => {
  for (const button of calendarDays.querySelectorAll('button[data-streak]')) {
    button.setAttribute('aria-pressed', String(button.dataset.streak === streak?.start));
  }
  if (!streak) {
    calendarSelection.textContent = 'No completed challenges this month.';
    return;
  }
  const length = document.createElement('strong');
  length.textContent = `${streak.days}-day streak`;
  const dates = achievementRange.formatRange(new Date(streak.start), new Date(streak.end));
  calendarSelection.replaceChildren(length, dates);
};

const renderAchievementCalendar = () => {
  const { today, currentStreak, longestStreak, streaks } = achievementData;
  document.getElementById('calendar-current-streak').textContent = formatStreak(currentStreak);
  document.getElementById('calendar-longest-streak').textContent = formatStreak(longestStreak);
  document.getElementById('achievement-calendar-month').textContent = achievementMonth.format(calendarMonth);
  document.getElementById('achievement-calendar-next').disabled = calendarMonth >= currentMonth();

  const firstDay = calendarMonth.toISOString().slice(0, 10);
  const lastDate = shiftCalendarMonth(calendarMonth, 1);
  lastDate.setUTCDate(0);
  const lastDay = lastDate.toISOString().slice(0, 10);
  const lastNumber = lastDate.getUTCDate();
  const startColumn = (calendarMonth.getUTCDay() + 6) % 7;
  const visibleStreaks = streaks.filter(streak => streak.end >= firstDay && streak.start <= lastDay);
  const previouslySelected = calendarDays.querySelector('[aria-pressed="true"]')?.dataset.streak;
  const selected = visibleStreaks.find(streak => streak.start === previouslySelected) ?? visibleStreaks.at(-1);
  const rows = [];
  for (let index = 0; index < startColumn + lastNumber; index += 7) {
    const row = document.createElement('tr');
    for (let column = 0; column < 7; column++) {
      const cell = row.insertCell();
      const number = index + column - startColumn + 1;
      if (number < 1 || number > lastNumber) continue;
      const day = `${firstDay.slice(0, 7)}-${String(number).padStart(2, '0')}`;
      const streak = visibleStreaks.find(entry => entry.start <= day && entry.end >= day);
      const date = document.createElement(streak ? 'button' : 'span');
      const description = achievementDate.format(new Date(day));
      date.textContent = number;
      if (day === today) date.setAttribute('aria-current', 'date');
      if (day > today) cell.classList.add('is-future');
      if (streak) {
        date.type = 'button';
        date.dataset.streak = streak.start;
        date.setAttribute('aria-label', `${description} · Complete`);
        cell.classList.toggle('is-start', number === 1 || column === 0 || streak.start === day);
        cell.classList.toggle('is-end', number === lastNumber || column === 6 || streak.end === day);
      } else {
        cell.setAttribute('aria-label', description);
      }
      cell.append(date);
    }
    rows.push(row);
  }
  calendarDays.replaceChildren(...rows);
  selectCalendarStreak(selected);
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
  calendarMonthAnimation = calendarDays.animate({
    opacity: [0, 1],
    transform: [`translateX(${offset * 14}px)`, 'translateX(0)']
  }, timing);
};

const calendarWeekdays = document.getElementById('achievement-calendar-weekdays');
for (let index = 0; index < 7; index++) {
  const heading = document.createElement('th');
  heading.scope = 'col';
  heading.textContent = achievementWeekday.format(new Date(Date.UTC(2024, 0, 1 + index)));
  calendarWeekdays.append(heading);
}

document.getElementById('achievement-calendar-open').addEventListener('click', () => {
  if (!achievementData) return;
  calendarMonth = currentMonth();
  calendarDays.replaceChildren();
  renderAchievementCalendar();
  achievementCalendar.showModal();
});
document.getElementById('achievement-calendar-prev').addEventListener('click', () => moveCalendarMonth(-1));
document.getElementById('achievement-calendar-next').addEventListener('click', () => moveCalendarMonth(1));

calendarGrid.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  calendarSwiped = false;
  calendarPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
window.addEventListener('pointercancel', event => {
  if (calendarPointer?.id === event.pointerId) calendarPointer = null;
});
window.addEventListener('pointerup', event => {
  if (calendarPointer?.id !== event.pointerId) return;
  const dx = event.clientX - calendarPointer.x;
  const dy = event.clientY - calendarPointer.y;
  calendarPointer = null;
  if (!achievementCalendar.open || Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy) * 1.3) return;
  calendarSwiped = true;
  moveCalendarMonth(dx < 0 ? 1 : -1);
});
calendarGrid.addEventListener('click', event => {
  if (calendarSwiped && event.detail > 0) return;
  const date = event.target.closest('button[data-streak]');
  if (date) selectCalendarStreak(achievementData.streaks.find(streak => streak.start === date.dataset.streak));
});
achievementCalendar.addEventListener('close', () => {
  calendarHeightAnimation?.cancel();
  calendarMonthAnimation?.cancel();
  calendarPointer = null;
  calendarSwiped = false;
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
    achievementData = data;
    renderAchievements(data);
    if (achievementCalendar.open) renderAchievementCalendar();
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
