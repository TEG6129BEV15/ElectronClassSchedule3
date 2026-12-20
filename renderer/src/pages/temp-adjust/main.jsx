import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { AppTheme } from '../../common/theme.jsx';
import { useThemePack } from '../../common/themePack.js';
import TitleBar from '../../common/TitleBar.jsx';
import { ipcRenderer } from '../../common/electron.js';
import { getQueryData } from '../../common/query.js';
import { useStyles } from './styles.js';

const { Button, Checkbox } = fluentComponents;

const initialContext = getQueryData();
const context = {
  weekStart: typeof initialContext.weekStart === 'string' ? initialContext.weekStart : '',
  today: typeof initialContext.today === 'string' ? initialContext.today : '',
  subjects: Array.isArray(initialContext.subjects) ? initialContext.subjects : [],
  days: Array.isArray(initialContext.days) ? initialContext.days : [],
};
const contextValid = /^\d{4}-\d{2}-\d{2}$/.test(context.weekStart)
  && /^\d{4}-\d{2}-\d{2}$/.test(context.today)
  && context.days.length === 7;
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function lessonKey(lesson) {
  return `${lesson.date}:${lesson.dayIndex}:${lesson.slotIndex}`;
}

function sameLesson(a, b) {
  return a && b && a.date === b.date && a.dayIndex === b.dayIndex && a.slotIndex === b.slotIndex;
}

function changeItem(lesson, subject) {
  return {
    date: lesson.date,
    dayIndex: lesson.dayIndex,
    slotIndex: lesson.slotIndex,
    subject,
  };
}

function upsertChange(items, lesson, subject) {
  return [...items.filter((item) => !sameLesson(item, lesson)), changeItem(lesson, subject)];
}

function formatDate(dateKey) {
  const [year, month, day] = String(dateKey).split('-');
  return `${year}年${Number(month)}月${Number(day)}日`;
}

function LessonButton({ lesson, position, selected, disabled, subjectName, onClick, compact }) {
  const styles = useStyles();
  return (
    <Button
      appearance="outline"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={mergeClasses(
        styles.tile,
        styles.lessonButton,
        compact && styles.weekLessonButton,
        selected && styles.tileSelected,
      )}
    >
      <span className={styles.tileText}>
        <span className={styles.tileMeta}>第 {position + 1} 节 · {lesson.startTime}</span>
        <span className={mergeClasses(styles.tileName, selected && styles.tileNameSelected)}>
          {subjectName(lesson.subject)}
        </span>
      </span>
    </Button>
  );
}

function TempAdjustApp() {
  const styles = useStyles();
  const [view, setView] = useState('day');
  const [selection, setSelection] = useState([]);
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [alwaysChange, setAlwaysChange] = useState(false);

  const selectedLessons = selection.filter((item) => item.type === 'lesson');
  const selectedSubjects = selection.filter((item) => item.type === 'subject');
  const canApply = contextValid && !submitting && (
    (selectedLessons.length === 2 && selectedSubjects.length === 0)
    || (selectedLessons.length === 1 && selectedSubjects.length === 1)
  );
  const todaySchedule = context.days.find((day) => day.date === context.today);
  const subjectNames = Object.fromEntries(context.subjects.map((subject) => [subject.value, subject.name]));
  const subjectName = (value) => subjectNames[value] || value || '未知课程';

  const closeWindow = () => ipcRenderer.send('window-control', 'close');

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) closeWindow();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitting]);

  const toggleSelection = (item) => {
    if (submitting) return;
    if (selection.some((selected) => selected.id === item.id)) {
      setSelection(selection.filter((selected) => selected.id !== item.id));
      setNotice('');
      return;
    }
    if (selection.length >= 2) {
      setNotice('最多只能选择两项。请先取消一项，再继续选择。');
      return;
    }
    if (item.type === 'subject' && selectedSubjects.length > 0) {
      setNotice('不能同时选择两个科目。请选择一节课与一个科目，或两节课。');
      return;
    }
    setSelection([...selection, item]);
    setNotice('');
  };

  const selectLesson = (lesson) => {
    toggleSelection({ ...lesson, type: 'lesson', id: `lesson:${lessonKey(lesson)}` });
  };

  const selectSubject = (subject) => {
    toggleSelection({ type: 'subject', id: `subject:${subject.value}`, value: subject.value });
  };

  const switchView = (nextView) => {
    setView(nextView);
    setSelection([]);
    setNotice('');
  };

  const applyChanges = async () => {
    if (!canApply) return;
    setSubmitting(true);
    setNotice('');
    try {
      const current = await ipcRenderer.invoke('get-temp-course-changes');
      if (current && current.weekStart !== context.weekStart) {
        throw new Error('本周课表已发生变化，请关闭后重新打开调课窗口。');
      }
      let items = current && Array.isArray(current.items) ? [...current.items] : [];

      if (alwaysChange) {
        const [first, second] = selectedLessons;
        if (second && first.dayIndex === second.dayIndex && first.slotIndex === second.slotIndex) {
          throw new Error('所选课程指向同一配置课节，无法永久互换。请取消“始终更改”后使用临时调课。');
        }
        const config = await ipcRenderer.invoke('read-config-file');
        if (!Array.isArray(config?.daily_class)) {
          throw new Error('课表配置文件缺少有效的 daily_class，无法保存。');
        }
        const writeSubject = (lesson, subject) => {
          const dailyClass = config.daily_class[lesson.dayIndex];
          if (!Array.isArray(dailyClass?.classList)
            || lesson.slotIndex < 0 || lesson.slotIndex >= dailyClass.classList.length) {
            throw new Error('课表配置已变化，请关闭窗口后重新选择。');
          }
          dailyClass.classList[lesson.slotIndex] = subject;
        };
        if (selectedLessons.length === 2) {
          writeSubject(first, second.subject);
          writeSubject(second, first.subject);
        } else {
          writeSubject(first, selectedSubjects[0].value);
        }

        await ipcRenderer.invoke('save-config-file', config);
        // 所选日期若已有临时覆盖，会被旧值遮住；永久保存后仅移除这些覆盖，保留其它调课。
        items = items.filter((item) => !selectedLessons.some((lesson) => sameLesson(item, lesson)));
        const cleanup = await ipcRenderer.invoke('set-temp-course-changes', {
          weekStart: context.weekStart,
          items,
        });
        if (!cleanup?.ok) {
          throw new Error('课表配置已保存，但临时覆盖未能同步，请重新打开调课窗口。');
        }
        closeWindow();
        return;
      }

      if (selectedLessons.length === 2) {
        const [first, second] = selectedLessons;
        items = items.filter((item) => !sameLesson(item, first) && !sameLesson(item, second));
        items.push(changeItem(first, second.subject), changeItem(second, first.subject));
      } else {
        items = upsertChange(items, selectedLessons[0], selectedSubjects[0].value);
      }
      const result = await ipcRenderer.invoke('set-temp-course-changes', {
        weekStart: context.weekStart,
        items,
      });
      if (!result?.ok) {
        setNotice(result?.error || '调课未能应用，请重试。');
        return;
      }
      closeWindow();
    } catch (error) {
      setNotice(error?.message || '调课未能应用，请重试。');
    } finally {
      setSubmitting(false);
    }
  };

  const renderLesson = (lesson, position, compact = false) => {
    const id = `lesson:${lessonKey(lesson)}`;
    return (
      <LessonButton
        key={id}
        lesson={lesson}
        position={position}
        compact={compact}
        selected={selection.some((item) => item.id === id)}
        disabled={submitting}
        subjectName={subjectName}
        onClick={() => selectLesson(lesson)}
      />
    );
  };

  const renderSubjects = (listClassName) => (
    <div className={listClassName}>
      {context.subjects.length === 0 ? (
        <div className={styles.empty}>“科目名称”中暂无可用科目。</div>
      ) : context.subjects.map((subject) => {
        const id = `subject:${subject.value}`;
        const selected = selection.some((item) => item.id === id);
        return (
          <Button
            key={id}
            appearance="outline"
            aria-pressed={selected}
            disabled={submitting}
            onClick={() => selectSubject(subject)}
            className={mergeClasses(
              styles.tile,
              styles.subjectButton,
              selected && styles.tileSelected,
            )}
          >
            <span className={styles.tileText}>
              <span className={mergeClasses(styles.tileName, selected && styles.tileNameSelected)}>
                {subject.name}
              </span>
              {subject.name !== subject.value && (
                <span className={styles.subjectValue}>{subject.value}</span>
              )}
            </span>
          </Button>
        );
      })}
    </div>
  );

  let status = '请选择两节课进行互换，或选择一节课和一个科目进行替换。';
  if (selectedLessons.length === 1 && selectedSubjects.length === 0) {
    status = '再选择一节课进行互换，或选择一个科目替换当前课程。';
  } else if (selectedLessons.length === 0 && selectedSubjects.length === 1) {
    status = '请选择一节需要调整为该科目的课程。';
  } else if (selectedLessons.length === 2) {
    status = alwaysChange
      ? '确认后将永久互换这两节课，并保存到当前课表配置文件。'
      : '确认后将互换这两节课，原有调课记录仍会保留。';
  } else if (selectedLessons.length === 1 && selectedSubjects.length === 1) {
    status = alwaysChange
      ? '确认后将永久替换所选课程，并保存到当前课表配置文件。'
      : '确认后将把所选课程替换为所选科目。';
  }
  if (submitting) status = alwaysChange ? '正在保存课表配置…' : '正在应用调课…';
  if (!contextValid) status = '读取本周课表失败，请关闭窗口后重试。';

  return (
    <>
      <TitleBar title="临时调课" />
      <main className={styles.app}>
        <p className={styles.intro}>
          点击两节课可互换，点击一节课和一个科目可替换。默认仅本周有效；勾选“始终更改”后将写入当前课表配置文件，并作用于所有共用该课表条目的日期。
        </p>

        {contextValid && view === 'day' && (
          <div className={styles.dayLayout}>
            <section className={styles.pane}>
              <div className={styles.paneHeader}>
                <div className={styles.paneHeading}>
                  <h2 className={styles.paneTitle}>当日课表</h2>
                  <p className={styles.paneMeta}>
                    {formatDate(context.today)} · {weekdays[context.days.indexOf(todaySchedule)] || ''}
                  </p>
                </div>
                <span className={styles.paneTag}>{todaySchedule?.title || '未配置课表'}</span>
              </div>
              <div className={styles.lessonList}>
                {todaySchedule?.lessons?.length
                  ? todaySchedule.lessons.map((lesson, position) => renderLesson(lesson, position))
                  : <div className={styles.empty}>当日没有可调整的课程。</div>}
              </div>
            </section>

            <section className={styles.pane}>
              <div className={styles.paneHeader}>
                <div className={styles.paneHeading}>
                  <h2 className={styles.paneTitle}>全部科目</h2>
                  <p className={styles.paneMeta}>来自“课表配置编辑器 · 科目名称”</p>
                </div>
              </div>
              {renderSubjects(styles.subjectList)}
            </section>
          </div>
        )}

        {contextValid && view === 'week' && (
          <div className={styles.weekView}>
            <div className={styles.weekScroll}>
              <div className={styles.weekGrid}>
                {context.days.map((day, dayPosition) => (
                  <section className={mergeClasses(styles.pane, styles.weekDay)} key={day.date}>
                    <div className={styles.weekDayHeader}>
                      <h2 className={styles.weekDayTitle}>{weekdays[dayPosition]}</h2>
                      <time className={styles.weekDayDate}>{day.date.slice(5).replace('-', '/')}</time>
                      <p className={styles.weekDayMeta}>{day.title}</p>
                    </div>
                    <div className={styles.weekDayLessonList}>
                      {day.lessons?.length
                        ? day.lessons.map((lesson, position) => renderLesson(lesson, position, true))
                        : <div className={styles.empty}>无课程</div>}
                    </div>
                  </section>
                ))}
              </div>
            </div>
            <section className={mergeClasses(styles.pane, styles.weekSubjects)}>
              <div className={styles.paneHeader}>
                <div className={styles.paneHeading}>
                  <h2 className={styles.paneTitle}>全部科目</h2>
                  <p className={styles.paneMeta}>可选择任意一天的一节课进行替换，或选择任意两节课互换。</p>
                </div>
              </div>
              {renderSubjects(styles.weekSubjectList)}
            </section>
          </div>
        )}

        <div className={mergeClasses(styles.status, notice && styles.statusError)} role="status">
          {notice || status}
        </div>
        <footer className={styles.footer}>
          <div className={styles.footerLeading}>
            {view === 'day' ? (
              <Button disabled={submitting || !contextValid} onClick={() => switchView('week')}>高级</Button>
            ) : (
              <Button disabled={submitting} onClick={() => switchView('day')}>返回当日</Button>
            )}
            <Checkbox
              label="始终更改"
              checked={alwaysChange}
              disabled={submitting || !contextValid}
              onChange={(event, data) => setAlwaysChange(data.checked === true)}
            />
          </div>
          <div className={styles.footerActions}>
            <Button disabled={submitting} onClick={closeWindow}>取消</Button>
            <Button
              appearance="primary"
              disabled={!canApply}
              onClick={applyChanges}
            >
              确认
            </Button>
          </div>
        </footer>
      </main>
    </>
  );
}

function TempAdjustRoot() {
  useThemePack();
  return (
    <AppTheme>
      <TempAdjustApp />
    </AppTheme>
  );
}

createRoot(document.getElementById('root')).render(<TempAdjustRoot />);
