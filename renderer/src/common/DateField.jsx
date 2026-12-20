import { useMemo, useState } from 'react';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { CalendarLtrRegular, ChevronDownRegular, ChevronUpRegular } from '@fluentui/react-icons';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';

const { Button, Popover, PopoverSurface, PopoverTrigger } = fluentComponents;

// WinUI 风格的日期字段：下划线式输入框 + Fluent Popover 承载的日历浮层
// （月份标题、上下月箭头、星期表头、日期格、选中日期强调色描边）。
// 没有引入第三方日历组件：浮层用 Fluent Popover，单元格用 Fluent Button。

const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];
const CELL_SIZE = `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalXS})`;
const PANEL_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 9 + ${tokens.spacingHorizontalM})`;

function parseValue(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function toValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

const useStyles = makeStyles({
  trigger: {
    width: '100%',
    justifyContent: 'space-between',
    fontWeight: tokens.fontWeightRegular,
  },
  placeholder: {
    color: tokens.colorNeutralForeground3,
  },
  panel: {
    width: PANEL_WIDTH,
    padding: tokens.spacingVerticalMNudge,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow16,
  },
  head: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalXXS,
  },
  month: {
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  nav: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalXXS,
  },
  week: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    justifyItems: 'center',
    paddingBottom: tokens.spacingVerticalSNudge,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    justifyItems: 'center',
  },
  cell: {
    width: CELL_SIZE,
    minWidth: CELL_SIZE,
    height: CELL_SIZE,
    minHeight: CELL_SIZE,
    padding: 0,
    borderRadius: tokens.borderRadiusCircular,
    fontWeight: tokens.fontWeightRegular,
  },
  cellOut: {
    color: tokens.colorNeutralForeground3,
  },
  cellToday: {
    fontWeight: tokens.fontWeightSemibold,
  },
  cellSelected: {
    border: `1px solid ${tokens.colorCompoundBrandStroke}`,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorBrandForeground1,
  },
});

export default function DateField({ id, value, onChange, disabled = false, placeholder = '选择日期' }) {
  const styles = useStyles();
  const selected = parseValue(value);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => startOfMonth(selected || new Date()));

  // 从当月 1 号所在周的周一开始，固定排满 6 行 7 列
  const cells = useMemo(() => {
    const first = startOfMonth(view);
    const mondayOffset = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, index) => (
      new Date(first.getFullYear(), first.getMonth(), 1 - mondayOffset + index)
    ));
  }, [view]);

  const today = new Date();
  const monthLabel = `${view.getFullYear()}年${view.getMonth() + 1}月`;
  const display = selected
    ? `${selected.getFullYear()}/${selected.getMonth() + 1}/${selected.getDate()}`
    : '';

  const shiftMonth = (delta) => {
    setView(new Date(view.getFullYear(), view.getMonth() + delta, 1));
  };

  const pick = (date) => {
    onChange?.(toValue(date));
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(_event, data) => {
        if (data.open) setView(startOfMonth(selected || new Date()));
        setOpen(data.open);
      }}
      positioning="below-start"
    >
      <PopoverTrigger disableButtonEnhancement>
        <Button
          id={id}
          type="button"
          className={styles.trigger}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          icon={<CalendarLtrRegular />}
          iconPosition="after"
        >
          <span className={display ? undefined : styles.placeholder}>{display || placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverSurface className={styles.panel} role="dialog" aria-label="选择日期">
        <div className={styles.head}>
          <span className={styles.month}>{monthLabel}</span>
          <div className={styles.nav}>
            <Button
              appearance="subtle"
              title="上个月"
              aria-label="上个月"
              icon={<ChevronUpRegular />}
              onClick={() => shiftMonth(-1)}
            />
            <Button
              appearance="subtle"
              title="下个月"
              aria-label="下个月"
              icon={<ChevronDownRegular />}
              onClick={() => shiftMonth(1)}
            />
          </div>
        </div>
        <div className={styles.week}>
          {WEEK_LABELS.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div className={styles.grid}>
          {cells.map((date) => (
            <Button
              key={toValue(date)}
              appearance="subtle"
              className={mergeClasses(
                styles.cell,
                date.getMonth() !== view.getMonth() && styles.cellOut,
                isSameDay(date, today) && styles.cellToday,
                selected && isSameDay(date, selected) && styles.cellSelected,
              )}
              onClick={() => pick(date)}
            >
              {date.getDate()}
            </Button>
          ))}
        </div>
      </PopoverSurface>
    </Popover>
  );
}
