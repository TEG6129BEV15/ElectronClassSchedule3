import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import {
  AddRegular,
  ArrowDownloadRegular,
  ArrowSyncRegular,
  ArrowUploadRegular,
  BookRegular,
  CalendarLtrRegular,
  ClockRegular,
  NavigationRegular,
  RenameRegular,
  SaveRegular,
} from '@fluentui/react-icons';
import Select from '../../common/WinSelect.jsx';
import { AppTheme } from '../../common/theme.jsx';
import { useThemePack } from '../../common/themePack.js';
import TitleBar from '../../common/TitleBar.jsx';
import PageFrame from '../../common/PageFrame.jsx';
import { ipcRenderer } from '../../common/electron.js';
import { useNavIndicator } from '../../common/navIndicator.js';
import SubjectPage from './SubjectPage.jsx';
import TimetablePage from './TimetablePage.jsx';
import DailyPage from './DailyPage.jsx';
import {
  collectTimetableCards,
  createCardId,
  getInvalidCardIndexes,
  getTimetableSlotCount,
  mergeImportedTimetable,
  migrateLegacyDividers,
  parseTimetableEntry,
  sortCardsByTime,
} from './config-utils.js';
import { csesToConfig, configToCses } from './cses.js';
import { useStyles } from './styles.js';

const {
  Button,
  Dialog,
  DialogSurface,
  DialogBody,
  DialogTitle,
  DialogContent,
  DialogActions,
  Field,
  Input,
  Nav,
  NavItem,
  Radio,
  RadioGroup,
  Toolbar,
  ToolbarButton,
  ToolbarDivider,
} = fluentComponents;

const NAV_ITEMS = [
  { page: 'subject', label: '科目名称', icon: <BookRegular /> },
  { page: 'timetable', label: '时间表', icon: <ClockRegular /> },
  { page: 'daily', label: '课表', icon: <CalendarLtrRegular /> },
];

// 页面标题与说明集中到窗口头部的一行里（标题在左、文件与命令在右），
// 避免“全局工具栏 + 页面大标题”两层头部。
const PAGE_META = {
  subject: { title: '科目名称', intro: '设置每个课程简称对应的完整名称。' },
  timetable: { title: '时间表', intro: '配置不同日程下的时间段与类型。' },
  daily: { title: '课表', intro: '新建并编辑静态课表，再设置每天需要加载的课表。' },
};

// 导入来源：每条一个带描边的可点击卡片（Fluent Button subtle + 自定义底色）
function ImportOptionButton({ title, desc, onClick }) {
  const styles = useStyles();
  return (
    <Button appearance="subtle" className={styles.importOption} onClick={onClick}>
      <span className={styles.importOptionText}>
        <span className={styles.importOptionTitle}>{title}</span>
        <span className={styles.importOptionDesc}>{desc}</span>
      </span>
    </Button>
  );
}

// 每天加载配置（daily_rotation_mode 每天轮换模式 / daily_rotation 每天轮换序列）
// 由本编辑器维护并随“保存到 scheduleConfig.js”一起落盘。旧版在 settings.js 保存
// “整周多课表轮换”（rotation_mode==='multi' + multi_rotation_entries），在此幂等
// 迁移为 7 天相同序列的多课表轮换。学期级字段（开学日期/轮换偏移）自本版起由
// 软件设置基础设置页维护（settings.js），草稿中清除旧版本迁移残留，避免写回
// scheduleConfig.js 造成两处配置歧义
function applyRotationDefaults(data, settingsData) {
  if (!data || typeof data !== 'object') return;
  const s = settingsData || {};
  if (!data.daily_rotation_mode || typeof data.daily_rotation_mode !== 'object') {
    data.daily_rotation_mode = {};
  }
  if (!data.daily_rotation || typeof data.daily_rotation !== 'object') {
    data.daily_rotation = {};
  }
  const legacyMulti = s.rotation_mode === 'multi';
  const legacyEntries = Array.isArray(s.multi_rotation_entries) ? s.multi_rotation_entries : [];
  if (legacyMulti && legacyEntries.length >= 2
    && Object.keys(data.daily_rotation_mode).length === 0
    && Object.keys(data.daily_rotation).length === 0) {
    for (let day = 0; day <= 6; day += 1) {
      data.daily_rotation_mode[String(day)] = 'multi';
      data.daily_rotation[String(day)] = legacyEntries.slice();
    }
  }
  delete data.rotation_mode;
  delete data.semester_start_date;
  delete data.semester_start_week;
  delete data.rotation_offset;
  delete data.multi_rotation_entries;
}

// Electron 会把主进程抛出的错误包成 "Error invoking remote method 'xxx': Error: 原因"，
// 弹窗里只显示原因本身
function ipcErrorMessage(error, fallback) {
  return String((error && error.message) || '')
    .replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/, '')
    .trim() || fallback;
}

function ConfigEditorApp() {
  const styles = useStyles();
  const configRef = useRef(null);
  const settingsRef = useRef(null);
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((tick) => tick + 1), []);
  const config = configRef.current;

  const [activePage, setActivePage] = useState('subject');
  const [subjectRows, setSubjectRows] = useState([]);
  const [activeTimetableName, setActiveTimetableName] = useState(null);
  const [ttCards, setTtCards] = useState([]);
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [invalidIndexes, setInvalidIndexes] = useState(() => new Set());
  // 时间表“新增/重命名”页内弹窗：{ mode: 'add' | 'rename', oldName, value, error }
  const [nameModal, setNameModal] = useState(null);
  // “导入”来源选择弹窗
  const [importModalOpen, setImportModalOpen] = useState(false);
  // 导入方式：'merge' 合并到当前课表 / 'new' 作为新课表（新建独立课表文件）
  const [importTarget, setImportTarget] = useState('merge');
  // 无分钟时间的课表（图片/节次表）导入前的时间推导设置
  const [timingModal, setTimingModal] = useState(null);
  // 课表文件：js/scheduleConfig/ 下的多个 .js 文件，可切换当前生效文件
  const [scheduleFileState, setScheduleFileState] = useState({ files: [], active: '' });
  // 课表文件弹窗：{ mode: 'create' | 'rename', value, error }
  const [fileModal, setFileModal] = useState(null);
  // 保存按钮的临时状态提示：保存成功后按钮文字短暂变为“已保存”，不弹窗、不退出编辑器
  const [saveState, setSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved'
  const saveStateTimerRef = useRef(null);
  // 左侧导航折叠状态持久化
  const [navCollapsed, setNavCollapsed] = useState(() => localStorage.getItem('configEditorNavCollapsed') === '1');
  // Win11 选中指示条：共享元素，切换时伸长→移动→缩短
  const { navRef, indicatorRef, setItemRef } = useNavIndicator(activePage, navCollapsed);
  const toggleNav = useCallback(() => {
    setNavCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('configEditorNavCollapsed', next ? '1' : '0');
      return next;
    });
  }, []);
  const modalInputRef = useRef(null);
  // 切页时回到内容顶部：上一个页面较高时会保留滚动位置，新页面看起来像“空白”
  const scrollRef = useRef(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activePage]);

  // 读取 js/scheduleConfig/ 下的课表文件列表与当前生效文件
  const refreshScheduleFiles = useCallback(() => ipcRenderer.invoke('list-schedule-config-files')
    .then((data) => {
      const files = Array.isArray(data?.files) ? data.files : [];
      const active = String(data?.active || files[0] || '');
      setScheduleFileState({ files, active });
      return active;
    })
    .catch((error) => {
      console.error(error);
      return '';
    }), []);

  const groupNames = useMemo(
    () => (config && config.timetable ? Object.keys(config.timetable) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config, activePage, ttCards],
  );
  const subjectEntries = config && config.subject_name && typeof config.subject_name === 'object'
    ? Object.entries(config.subject_name)
    : [];

  // 从配置读入的卡片同样按开始时间排序，保证打开即为时间顺序
  const cardsFromGroup = (group) => sortCardsByTime(Object.entries(group || {})
    .map(([range, value]) => ({ id: createCardId(), ...parseTimetableEntry(range, value) })));

  // 读取/导入配置时统一迁移：旧版顶层 divider 数字数组写入 timetable 单点时间，
  // 迁移后删除顶层 divider（幂等，覆盖刷新、从 js 导入、从 CSES 导入三条入口）
  const initFromConfig = useCallback((data) => {
    migrateLegacyDividers(data);
    applyRotationDefaults(data, settingsRef.current);
    configRef.current = data;
    const rows = data && data.subject_name && typeof data.subject_name === 'object'
      ? Object.entries(data.subject_name).map(([key, value]) => ({ key, value }))
      : [];
    setSubjectRows(rows);
    const names = data && data.timetable ? Object.keys(data.timetable) : [];
    const firstName = names[0] || null;
    setActiveTimetableName(firstName);
    setTtCards(firstName ? cardsFromGroup(data.timetable[firstName]) : []);
    setActiveDayIndex(0);
    setInvalidIndexes(new Set());
    bump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump]);

  const updateCards = (next) => {
    setTtCards(next);
    setInvalidIndexes(new Set());
    syncDailySlotCounts(next, activeTimetableName);
  };

  // 时间表“课程”卡片数变化后，立即同步“课表”页引用该时间表的节次行数（无需保存）：
  // 按卡片类型统计课程数（不看时间有效性，避免编辑中途的临时无效时间误删行）；
  // 课程数增加 → 末尾补空栏；课程数减少 → 强制截掉末尾多余的节次（即使该节已有课程）。
  const syncDailySlotCounts = (cards, timetableName) => {
    const data = configRef.current;
    if (!data || !Array.isArray(data.daily_class) || !timetableName) return;
    const expectedCount = (Array.isArray(cards) ? cards : [])
      .filter((card) => card && card.type === 'class').length;
    data.daily_class.forEach((day) => {
      if (!day || day.timetable !== timetableName) return;
      const classList = Array.isArray(day.classList) ? day.classList : [];
      if (classList.length === expectedCount) return;
      const nextClassList = classList.slice(0, expectedCount);
      while (nextClassList.length < expectedCount) nextClassList.push('');
      day.classList = nextClassList;
    });
  };

  // 校验并把当前卡片写回 config.timetable（与旧版切换/保存前的收集行为一致）
  const commitActiveTimetable = () => {
    const name = activeTimetableName;
    if (!name || !configRef.current?.timetable
      || !Object.prototype.hasOwnProperty.call(configRef.current.timetable, name)) {
      return { ok: true, group: {} };
    }
    const { group, errors } = collectTimetableCards(ttCards);
    setInvalidIndexes(getInvalidCardIndexes(ttCards));
    if (errors.length) return { ok: false, errors };
    configRef.current.timetable[name] = group;
    return { ok: true, group };
  };

  const switchTimetable = (name) => {
    if (name === activeTimetableName) return;
    const result = commitActiveTimetable();
    if (!result.ok) {
      alert(`当前时间表存在无效时间段，无法切换：\n${result.errors.join('\n')}`);
      return;
    }
    setActiveTimetableName(name);
    setTtCards(cardsFromGroup(configRef.current.timetable[name]));
    setInvalidIndexes(new Set());
  };

  const openAddTimetableModal = () => {
    const groups = configRef.current && configRef.current.timetable ? configRef.current.timetable : {};
    const currentNames = Object.keys(groups);
    let candidate = '新时间表';
    let index = 1;
    while (currentNames.includes(candidate)) {
      candidate = `新时间表${index}`;
      index += 1;
    }
    setNameModal({ mode: 'add', oldName: null, value: candidate, error: '' });
  };

  const openRenameTimetableModal = (oldName) => {
    if (!configRef.current?.timetable
      || !Object.prototype.hasOwnProperty.call(configRef.current.timetable, oldName)) return;
    setNameModal({ mode: 'rename', oldName, value: oldName, error: '' });
  };

  const closeNameModal = () => setNameModal(null);

  const confirmNameModal = () => {
    if (!nameModal) return;
    const trimmedName = String(nameModal.value).trim();
    const currentNames = Object.keys(configRef.current?.timetable || {});
    if (!trimmedName) {
      setNameModal({ ...nameModal, error: '时间表名称不能为空' });
      return;
    }
    if (nameModal.mode === 'add') {
      if (currentNames.includes(trimmedName)) {
        setNameModal({ ...nameModal, error: '时间表名称已存在，请换个名称' });
        return;
      }
      if (!configRef.current.timetable) configRef.current.timetable = {};
      configRef.current.timetable[trimmedName] = {};
      setActiveTimetableName(trimmedName);
      setTtCards([]);
      setInvalidIndexes(new Set());
      setNameModal(null);
      bump();
      return;
    }

    const oldName = nameModal.oldName;
    if (trimmedName === oldName) {
      setNameModal(null);
      return;
    }
    if (Object.prototype.hasOwnProperty.call(configRef.current.timetable, trimmedName)) {
      setNameModal({ ...nameModal, error: '时间表名称已存在，请换个名称' });
      return;
    }

    const renamedTimetables = {};
    Object.entries(configRef.current.timetable).forEach(([name, timetable]) => {
      renamedTimetables[name === oldName ? trimmedName : name] = timetable;
    });
    configRef.current.timetable = renamedTimetables;

    if (Array.isArray(configRef.current.daily_class)) {
      configRef.current.daily_class.forEach((day) => {
        if (day && day.timetable === oldName) day.timetable = trimmedName;
      });
    }
    setActiveTimetableName(trimmedName);
    setTtCards(cardsFromGroup(renamedTimetables[trimmedName]));
    setInvalidIndexes(new Set());
    setNameModal(null);
    bump();
  };

  const addDayCard = () => {
    if (!configRef.current) return;
    const days = Array.isArray(configRef.current.daily_class)
      ? configRef.current.daily_class
      : (configRef.current.daily_class = []);
    const timetableNames = configRef.current.timetable ? Object.keys(configRef.current.timetable) : [];
    const timetable = timetableNames[0] || 'workday';
    const slotCount = getTimetableSlotCount(configRef.current.timetable?.[timetable]);
    days.push({
      Chinese: `新课表${days.length + 1}`,
      English: `NEW${days.length + 1}`,
      classList: Array.from({ length: Math.max(slotCount, 1) }, () => ''),
      timetable,
    });
    setActiveDayIndex(days.length - 1);
    bump();
  };

  const deleteDayCard = (dayIndex) => {
    const cfg = configRef.current;
    if (!cfg?.daily_class) return;
    cfg.daily_class.splice(dayIndex, 1);
    if (Array.isArray(cfg.daily_schedule)) {
      cfg.daily_schedule = cfg.daily_schedule.map((scheduleIndex) => {
        const index = Number(scheduleIndex);
        if (index === dayIndex) return 0;
        return index > dayIndex ? index - 1 : index;
      });
    }
    setActiveDayIndex((current) => Math.max(0, Math.min(current, cfg.daily_class.length - 1)));
    bump();
  };

  const addSlotToDay = (dayIndex) => {
    const day = configRef.current?.daily_class?.[dayIndex];
    if (!day || !Array.isArray(day.classList)) return;
    day.classList.push('');
    bump();
  };

  // 从 CSES（课程表交换格式，ClassIsland/奶酪课程表等可导出）导入：
  // 转换后载入编辑器，检查无误再点击“保存到 scheduleConfig.js”生效
  const importFromCses = () => {
    ipcRenderer.invoke('import-cses-file').then((cses) => {
      if (!cses) return;
      try {
        if (importTarget === 'new') {
          const converted = csesToConfig(cses, createStandaloneScheduleBase());
          saveAsNewScheduleFile(converted, 'CSES课表');
          return;
        }
        const converted = csesToConfig(cses, configRef.current);
        initFromConfig(converted);
        alert('已从 CSES 文件导入，请在“时间表/课表”页面核对后点击“保存”生效。');
      } catch (error) {
        console.error(error);
        alert(`CSES 导入失败：${error.message || '文件格式无效'}`);
      }
    }).catch((error) => {
      console.error(error);
      alert(`CSES 导入失败：${error.message || '读取文件失败'}`);
    });
  };

  // 导出为 CSES v1（YAML），供 ClassIsland、奶酪课程表等软件导入
  const exportToCses = () => {
    if (!configRef.current) return;
    let result;
    try {
      result = configToCses(configRef.current);
    } catch (error) {
      console.error(error);
      alert(`CSES 导出失败：${error.message || '配置无效'}`);
      return;
    }
    ipcRenderer.invoke('export-cses-file', result.cses).then((filePath) => {
      if (!filePath) return;
      const notice = result.warnings.length
        ? `\n\n需要注意：\n${result.warnings.join('\n')}`
        : '';
      alert(`已导出到：\n${filePath}${notice}`);
    }).catch((error) => {
      console.error(error);
      alert(`CSES 导出失败：${error.message || '写入文件失败'}`);
    });
  };

  const reloadConfig = () => {
    refreshScheduleFiles();
    ipcRenderer.invoke('read-config-file').then((data) => {
      initFromConfig(data);
    }).catch((error) => {
      console.error(error);
    });
  };

  // 切换当前课表文件：主进程落盘指针并重载主窗口，编辑器重新载入该文件内容
  const switchScheduleFile = (event) => {
    const file = event.target.value;
    const active = scheduleFileState.active;
    if (!file || file === active) return;
    if (!window.confirm(`切换到「${file}」会重新载入该文件的课表，当前未保存的修改将丢失，是否继续？`)) {
      event.target.value = active;
      return;
    }
    ipcRenderer.invoke('set-active-schedule-config-file', file)
      .then(() => Promise.all([refreshScheduleFiles(), ipcRenderer.invoke('read-config-file')]))
      .then(([, data]) => initFromConfig(data))
      .catch((error) => {
        console.error(error);
        alert(`切换课表文件失败：${error.message || '未知错误'}`);
        refreshScheduleFiles();
      });
  };

  // 新建课表文件：默认名避开已有文件（新课表、新课表1…）
  const openCreateFileModal = () => {
    const existing = new Set(scheduleFileState.files.map((name) => name.replace(/\.js$/i, '')));
    let candidate = '新课表';
    let index = 1;
    while (existing.has(candidate)) {
      candidate = `新课表${index}`;
      index += 1;
    }
    setFileModal({ mode: 'create', value: candidate, error: '' });
  };

  const openRenameFileModal = () => {
    if (!scheduleFileState.active) return;
    // 扩展名固定为 .js，输入框只允许修改文件名本身
    setFileModal({ mode: 'rename', value: scheduleFileState.active.replace(/\.js$/i, ''), error: '' });
  };

  const confirmFileModal = () => {
    if (!fileModal) return;
    const name = String(fileModal.value || '').replace(/\.js$/i, '').trim();
    if (!name) {
      setFileModal({ ...fileModal, error: '文件名不能为空' });
      return;
    }
    // 新建：以当前课表的通用设置（时间源、倒计时样式等）为底稿，清空时间表 / 科目 / 每日课表，
    // 写成独立文件后切换过去——只保留文件名输入，不额外弹窗。
    if (fileModal.mode === 'create') {
      ipcRenderer.invoke('create-schedule-config-file', createStandaloneScheduleBase(), name, { exact: true })
        .then(() => {
          // 文件已建成即关闭弹窗，避免后续载入异常时用户重试撞上“同名已存在”
          setFileModal(null);
          return Promise.all([
            refreshScheduleFiles(),
            ipcRenderer.invoke('read-config-file'),
          ]).then(([, data]) => {
            if (data && typeof data === 'object') initFromConfig(data);
          }).catch((error) => {
            console.error(error);
            alert(`新课表已创建，但载入失败：${ipcErrorMessage(error, '未知错误')}`);
          });
        })
        .catch((error) => {
          console.error(error);
          setFileModal((prev) => (prev ? { ...prev, error: ipcErrorMessage(error, '新建失败') } : prev));
        });
      return;
    }
    // 重命名当前课表文件：只改文件名，内容不动，因此不重新载入草稿
    const active = scheduleFileState.active;
    if (!active) return;
    ipcRenderer.invoke('rename-schedule-config-file', active, name)
      .then((next) => {
        setFileModal(null);
        setScheduleFileState((prev) => ({
          files: prev.files
            .map((name) => (name === active ? next : name))
            .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
          active: next,
        }));
      })
      .catch((error) => {
        console.error(error);
        setFileModal((prev) => (prev ? { ...prev, error: ipcErrorMessage(error, '重命名失败') } : prev));
      });
  };

  // “作为新课表”使用的空白底稿：保留倒计时/时间源等通用设置，
  // 剥离当前课表的时间表、每日课表与科目映射，避免旧内容混入新课表
  const createStandaloneScheduleBase = () => {
    const current = configRef.current && typeof configRef.current === 'object'
      ? JSON.parse(JSON.stringify(configRef.current))
      : {};
    return {
      ...current,
      timetable: {},
      subject_name: {},
      daily_class: [],
      daily_schedule: [0, 0, 0, 0, 0, 0, 0],
      divider: {},
      daily_rotation_mode: {},
      daily_rotation: {},
    };
  };

  // 把导入结果写成新的独立课表文件，并切换编辑器到该文件
  const saveAsNewScheduleFile = (config, baseName) => {
    const name = String(baseName || '').trim() || '导入课表';
    return ipcRenderer.invoke('create-schedule-config-file', config, name)
      .then((fileName) => Promise.all([
        refreshScheduleFiles(),
        ipcRenderer.invoke('read-config-file'),
      ]).then(([, data]) => {
        if (data && typeof data === 'object') initFromConfig(data);
        alert(`已作为新课表「${fileName}」导入，并切换为当前课表。`);
      }))
      .catch((error) => {
        console.error(error);
        alert(`导入失败：${error.message || '创建课表文件失败'}`);
      });
  };

  const importConfig = () => {
    ipcRenderer.invoke('import-config-file').then((importedConfig) => {
      if (!importedConfig) return;
      if (importTarget === 'new') {
        saveAsNewScheduleFile(importedConfig, '导入课表');
        return;
      }
      initFromConfig(importedConfig);
    }).catch((error) => {
      console.error(error);
      alert(`导入失败：${error.message || '配置文件格式无效'}`);
    });
  };

  // 从表格（Excel / CSV）或图片（Windows OCR）导入：解析结果合并进草稿，
  // 用户核对无误后再点击“保存到 scheduleConfig.js”生效
  // timing：没有分钟时间的课表按“上午/下午开始时间、每节课时长、放学时间”推导时间段
  const importFromTableOrImage = (timing) => {
    ipcRenderer.invoke('import-schedule-table', timing).then((result) => {
      if (!result) return;
      if (result.error) {
        alert(`导入失败：${result.error}`);
        return;
      }
      const { kind, parsed } = result;
      if (!parsed) return;
      if (kind === 'image'
        && !window.confirm(`已通过 OCR 识别图片，识别结果可能不准确。\n\n${parsed.summary}\n\n${importTarget === 'new' ? '导入将保存为一个新的课表文件并切换过去。' : '导入将合并到当前编辑中的课表。'}是否继续？`)) {
        return;
      }
      if (importTarget === 'new') {
        const standalone = mergeImportedTimetable(createStandaloneScheduleBase(), parsed);
        saveAsNewScheduleFile(standalone, parsed.timetableName);
        return;
      }
      const merged = mergeImportedTimetable(configRef.current, parsed, { mode: 'merge' });
      initFromConfig(merged);
      alert(`已导入：${parsed.summary}。\n请在“时间表 / 课表”页面核对后点击“保存”生效。`);
    }).catch((error) => {
      console.error(error);
      alert(`导入失败：${error.message || '读取文件失败'}`);
    });
  };

  // 从 ClassIsland（CI1 / CI2）或 Class Widgets（CW1 / CW2）导入课表文件
  const importFromExternal = (source, version) => {
    const channel = source === 'classisland' ? 'import-classisland-profile' : 'import-classwidgets-profile';
    const label = source === 'classisland'
      ? `ClassIsland ${version === '2' ? '2.x' : '1.x'}`
      : `Class Widgets ${version === '2' ? '2' : '1'}`;
    ipcRenderer.invoke(channel, version).then((result) => {
      if (!result) return;
      if (result.error) {
        alert(`导入失败：${result.error}`);
        return;
      }
      const { parsed } = result;
      if (!parsed) return;
      const targetText = importTarget === 'new'
        ? '导入将保存为一个新的课表文件并切换过去，当前课表文件不受影响。'
        : '导入将合并到当前编辑中的课表。';
      if (!window.confirm(`将导入 ${label} 课表：${parsed.summary}\n\n${targetText}是否继续？`)) {
        return;
      }
      if (importTarget === 'new') {
        const standalone = mergeImportedTimetable(createStandaloneScheduleBase(), parsed);
        saveAsNewScheduleFile(standalone, parsed.timetableName);
        return;
      }
      const merged = mergeImportedTimetable(configRef.current, parsed, { mode: 'merge' });
      initFromConfig(merged);
      alert(`已导入：${parsed.summary}。\n请在“时间表 / 课表”页面核对后点击“保存”生效。`);
    }).catch((error) => {
      console.error(error);
      alert(`导入失败：${error.message || '读取文件失败'}`);
    });
  };

  const saveConfig = () => {
    if (!configRef.current) return;
    const result = commitActiveTimetable();
    if (!result.ok) {
      alert(`保存失败：${result.errors.join('\n')}`);
      return;
    }
    try {
      const nextConfig = JSON.parse(JSON.stringify(configRef.current));

      // 科目
      const subjectName = {};
      subjectRows.forEach((row) => {
        const key = String(row.key ?? '').trim();
        const value = String(row.value ?? '').trim();
        if (!key) return;
        subjectName[key] = value || key;
      });
      nextConfig.subject_name = subjectName;

      // daily_class / daily_schedule 已在编辑过程中直接写入 draft
      if (!Array.isArray(nextConfig.daily_class) || !nextConfig.daily_class.length) {
        throw new Error('daily_class is empty');
      }

      // 分割线已写入各 timetable 的单点时间条目；旧版顶层 divider 不再落盘
      delete nextConfig.divider;

      setSaveState('saving');
      ipcRenderer.invoke('save-config-file', nextConfig)
        .then(() => {
          configRef.current = nextConfig;
          // 不弹窗、不退出：按钮文字临时变为“已保存”，1.6 秒后恢复
          setSaveState('saved');
          clearTimeout(saveStateTimerRef.current);
          saveStateTimerRef.current = setTimeout(() => setSaveState('idle'), 1600);
        })
        .catch((error) => {
          console.error(error);
          setSaveState('idle');
          alert('保存失败，请检查配置格式');
        });
    } catch (error) {
      console.error(error);
      alert(`保存失败：${error.message || '配置数据无效，请检查是否删除了所有课时。'}`);
    }
  };

  useEffect(() => {
    Promise.all([
      ipcRenderer.invoke('read-config-file'),
      ipcRenderer.invoke('read-settings-file').catch(() => null),
      refreshScheduleFiles(),
    ]).then(([data, settingsData]) => {
      settingsRef.current = settingsData;
      initFromConfig(data);
    }).catch((error) => {
      console.error(error);
      alert('读取配置文件失败，无法打开编辑器');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 弹窗打开时自动聚焦并全选名称。
  // 注意：只能在“打开瞬间”执行一次——nameModal 在每次按键时都会产生新对象，
  // 若每次都 select() 全选文本，英文输入时下一个按键会替换掉刚输入的全部内容，
  // 最终只剩最后一个字母（中文输入法在组词期间不受 select 影响，故此前未暴露）。
  const nameModalOpenRef = useRef(false);
  useEffect(() => {
    if (nameModal) {
      if (!nameModalOpenRef.current && modalInputRef.current) {
        modalInputRef.current.focus();
        modalInputRef.current.select();
      }
      nameModalOpenRef.current = true;
    } else {
      nameModalOpenRef.current = false;
    }
  }, [nameModal]);

  // 左侧导航：Fluent Nav 负责选中项、指示条与键盘导航
  const handleNavSelect = (_event, data) => {
    if (typeof data?.value === 'string') setActivePage(data.value);
  };

  return (
    <>
      <TitleBar title="课表配置编辑器" />
      <div className={styles.shell}>
        <aside className={mergeClasses(styles.sidebar, navCollapsed && styles.sidebarCollapsed)}>
          <div className={styles.railTop}>
            <Button
              appearance="subtle"
              icon={<NavigationRegular />}
              title={navCollapsed ? '展开菜单' : '折叠菜单'}
              aria-label={navCollapsed ? '展开菜单' : '折叠菜单'}
              onClick={toggleNav}
            />
          </div>
          <Nav
            ref={navRef}
            className={styles.navScroll}
            selectedValue={activePage}
            onNavItemSelect={handleNavSelect}
            density="small"
          >
            <span ref={indicatorRef} className={styles.navIndicator} aria-hidden="true" />
            {NAV_ITEMS.map((item) => (
              <NavItem
                key={item.page}
                ref={setItemRef(item.page)}
                value={item.page}
                icon={item.icon}
                title={item.label}
                className={mergeClasses(styles.navItem, navCollapsed && styles.navItemCollapsed)}
              >
                {navCollapsed ? undefined : item.label}
              </NavItem>
            ))}
          </Nav>
        </aside>

        <div className={styles.main}>
          <div className={styles.headerBar}>
            <div className={styles.headerTitles}>
              <h1 className={styles.pageTitle}>{PAGE_META[activePage].title}</h1>
              <p className={styles.pageIntro}>{PAGE_META[activePage].intro}</p>
            </div>
            <div className={styles.headerTools}>
              <Field className={styles.fileField} label="课表文件">
                <Select
                  aria-label="课表文件"
                  value={scheduleFileState.active}
                  onChange={switchScheduleFile}
                  disabled={scheduleFileState.files.length === 0}
                >
                  {scheduleFileState.files.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </Select>
              </Field>
              <Toolbar className={styles.toolbar} aria-label="课表配置操作">
                <ToolbarButton
                  appearance="subtle"
                  icon={<AddRegular />}
                  onClick={openCreateFileModal}
                >
                  新建
                </ToolbarButton>
                <ToolbarButton
                  appearance="subtle"
                  icon={<RenameRegular />}
                  onClick={openRenameFileModal}
                  disabled={!scheduleFileState.active}
                >
                  重命名
                </ToolbarButton>
                <ToolbarButton appearance="subtle" icon={<ArrowSyncRegular />} title="刷新配置" onClick={reloadConfig}>刷新</ToolbarButton>
                <ToolbarButton appearance="subtle" icon={<ArrowUploadRegular />} onClick={() => setImportModalOpen(true)}>导入</ToolbarButton>
                <ToolbarButton appearance="subtle" icon={<ArrowDownloadRegular />} title="导出为 CSES" onClick={exportToCses}>导出</ToolbarButton>
                <ToolbarDivider />
                <ToolbarButton
                  appearance="primary"
                  icon={<SaveRegular />}
                  title={`保存到 ${scheduleFileState.active || '课表文件'}`}
                  disabled={saveState === 'saving'}
                  onClick={saveConfig}
                >
                  {saveState === 'saved' ? '已保存' : saveState === 'saving' ? '保存中…' : '保存'}
                </ToolbarButton>
              </Toolbar>
            </div>
          </div>
          <div className={styles.scroll} ref={scrollRef}>
            <PageFrame active={activePage === 'subject'}>
              <SubjectPage rows={subjectRows} onChange={setSubjectRows} />
            </PageFrame>
            <PageFrame active={activePage === 'timetable'}>
              <TimetablePage
                groupNames={groupNames}
                activeName={activeTimetableName}
                onSwitch={switchTimetable}
                cards={ttCards}
                onCardsChange={updateCards}
                onAddGroup={openAddTimetableModal}
                onRenameGroup={openRenameTimetableModal}
                invalidIndexes={invalidIndexes}
              />
            </PageFrame>
            <PageFrame active={activePage === 'daily'}>
              <DailyPage
                config={config}
                bump={bump}
                activeDayIndex={activeDayIndex}
                setActiveDayIndex={setActiveDayIndex}
                subjectEntries={subjectEntries}
                onAddDay={addDayCard}
                onDeleteDay={deleteDayCard}
                onAddSlot={addSlotToDay}
              />
            </PageFrame>
          </div>
        </div>
      </div>

      <Dialog
        open={importModalOpen}
        onOpenChange={(_event, data) => { if (!data.open) setImportModalOpen(false); }}
      >
        <DialogSurface className={styles.dialogSurface}>
          <DialogBody>
            <DialogTitle>导入</DialogTitle>
            <DialogContent className={styles.dialogContent}>
              <div className={styles.importOptions}>
                <ImportOptionButton
                  title="从 Class Schedule 导入"
                  desc="导入其他 Class Schedule 实例的课表 js 配置文件。"
                  onClick={() => { setImportModalOpen(false); importConfig(); }}
                />
                <ImportOptionButton
                  title="从 CSES 导入"
                  desc="导入 CSES 通用课表交换文件（YAML / JSON，ClassIsland、奶酪课程表等支持）。"
                  onClick={() => { setImportModalOpen(false); importFromCses(); }}
                />
                <ImportOptionButton
                  title="从表格 / 图片导入"
                  desc="支持 Excel（xlsx / xls）、CSV 表格，或课表截图（使用 Windows OCR 识别，图片结果可能有误需核对）。无分钟时间的课表会按“午休/中午”分界推导上课时间。"
                  onClick={() => {
                    setImportModalOpen(false);
                    setTimingModal({ morningStart: '08:00', afternoonStart: '14:00', duration: 45, endTime: '17:30' });
                  }}
                />
                <ImportOptionButton
                  title="从 ClassIsland 导入（CI1）"
                  desc="导入 ClassIsland 1.x 的档案 JSON（Default.json 等）。"
                  onClick={() => { setImportModalOpen(false); importFromExternal('classisland', '1'); }}
                />
                <ImportOptionButton
                  title="从 ClassIsland 导入（CI2）"
                  desc="导入 ClassIsland 2.x 的档案 JSON。"
                  onClick={() => { setImportModalOpen(false); importFromExternal('classisland', '2'); }}
                />
                <ImportOptionButton
                  title="从 Class Widgets 导入（CW1）"
                  desc="导入 Class Widgets 1.x 的课表文件（含 part / timeline / schedule）。"
                  onClick={() => { setImportModalOpen(false); importFromExternal('classwidgets', '1'); }}
                />
                <ImportOptionButton
                  title="从 Class Widgets 导入（CW2）"
                  desc="导入 Class Widgets 2 的课表文件（含 subjects / days）。"
                  onClick={() => { setImportModalOpen(false); importFromExternal('classwidgets', '2'); }}
                />
              </div>
              <RadioGroup
                className={styles.importTargetGroup}
                aria-label="导入方式"
                value={importTarget}
                onChange={(_event, data) => setImportTarget(data.value)}
              >
                <Radio
                  value="merge"
                  label={(
                    <span className={styles.importTargetLabel}>
                      <span className={styles.importTargetTitle}>合并到当前课表</span>
                      <span className={styles.importTargetDesc}>导入内容合并进当前正在编辑的课表文件</span>
                    </span>
                  )}
                />
                <Radio
                  value="new"
                  label={(
                    <span className={styles.importTargetLabel}>
                      <span className={styles.importTargetTitle}>作为新课表</span>
                      <span className={styles.importTargetDesc}>新建独立课表文件并切换，未保存的修改会丢失</span>
                    </span>
                  )}
                />
              </RadioGroup>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setImportModalOpen(false)}>取消</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        open={Boolean(timingModal)}
        onOpenChange={(_event, data) => { if (!data.open) setTimingModal(null); }}
      >
        <DialogSurface className={styles.dialogSurface}>
          <DialogBody>
            <DialogTitle>推导上课时间</DialogTitle>
            <DialogContent className={styles.dialogContent}>
              <p className={styles.fieldHelp}>
                表格或图片中没有分钟时间（只有节次和科目）时，以“午休/中午”作为上下午分界，
                按下面的设置生成时间表。含有明确时间的表格会直接使用表格中的时间。
              </p>
              {timingModal && (
                <>
                  <Field label="上午开始时间">
                    <Input
                      className={styles.wideControl}
                      type="time"
                      step="60"
                      value={timingModal.morningStart}
                      onChange={(event) => setTimingModal({ ...timingModal, morningStart: event.target.value })}
                    />
                  </Field>
                  <Field label="下午开始时间">
                    <Input
                      className={styles.wideControl}
                      type="time"
                      step="60"
                      value={timingModal.afternoonStart}
                      onChange={(event) => setTimingModal({ ...timingModal, afternoonStart: event.target.value })}
                    />
                  </Field>
                  <Field label="每节课持续时间（分钟）">
                    <Input
                      className={styles.wideControl}
                      type="number"
                      min="15"
                      max="120"
                      value={String(timingModal.duration)}
                      onChange={(event) => setTimingModal({ ...timingModal, duration: event.target.value })}
                    />
                  </Field>
                  <Field label="放学时间（最后一节下课）">
                    <Input
                      className={styles.wideControl}
                      type="time"
                      step="60"
                      value={timingModal.endTime}
                      onChange={(event) => setTimingModal({ ...timingModal, endTime: event.target.value })}
                    />
                  </Field>
                </>
              )}
              <p className={styles.fieldHelp}>放学时间用于推算课间休息；如果与课程节数不匹配，将按 10 分钟课间处理。</p>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setTimingModal(null)}>取消</Button>
              <Button
                appearance="primary"
                onClick={() => {
                  if (!timingModal) return;
                  const timing = { ...timingModal, duration: Number(timingModal.duration) || 45 };
                  setTimingModal(null);
                  importFromTableOrImage(timing);
                }}
              >
                选择文件并导入
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        open={Boolean(nameModal)}
        onOpenChange={(_event, data) => { if (!data.open) closeNameModal(); }}
      >
        <DialogSurface
          className={styles.dialogSurface}
          onKeyDown={(event) => {
            // 中文输入法组合期间的回车/ESC 是候选词上屏/取消，不能当成弹窗确认/关闭
            if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              closeNameModal();
            } else if (event.key === 'Enter') {
              event.preventDefault();
              confirmNameModal();
            }
          }}
        >
          <DialogBody>
            <DialogTitle>{nameModal?.mode === 'add' ? '新增时间表' : '重命名时间表'}</DialogTitle>
            <DialogContent className={styles.dialogContent}>
              {nameModal && (
                <>
                  <Field label="时间表名称">
                    <Input
                      className={styles.wideControl}
                      ref={modalInputRef}
                      value={nameModal.value}
                      onChange={(event) => setNameModal({ ...nameModal, value: event.target.value, error: '' })}
                    />
                  </Field>
                  <div className={styles.modalError} aria-live="polite">{nameModal.error}</div>
                </>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={closeNameModal}>取消</Button>
              <Button appearance="primary" onClick={confirmNameModal}>确定</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog
        open={Boolean(fileModal)}
        onOpenChange={(_event, data) => { if (!data.open) setFileModal(null); }}
      >
        <DialogSurface
          className={styles.dialogSurface}
          onKeyDown={(event) => {
            // 中文输入法组合期间的回车/ESC 是候选词上屏/取消，不能当成弹窗确认/关闭
            if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              setFileModal(null);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              confirmFileModal();
            }
          }}
        >
          <DialogBody>
            <DialogTitle>{fileModal?.mode === 'create' ? '新建课表文件' : '重命名课表文件'}</DialogTitle>
            <DialogContent className={styles.dialogContent}>
              {fileModal && (
                <>
                  <Field label="文件名">
                    <Input
                      className={styles.wideControl}
                      autoFocus
                      contentAfter=".js"
                      value={fileModal.value}
                      onChange={(event) => setFileModal({ ...fileModal, value: event.target.value.replace(/\.js$/i, ''), error: '' })}
                    />
                  </Field>
                  <div className={styles.modalError} aria-live="polite">{fileModal.error}</div>
                </>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setFileModal(null)}>取消</Button>
              <Button appearance="primary" onClick={confirmFileModal}>确定</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}

function ConfigEditorRoot() {
  useThemePack();
  return (
    <AppTheme>
      <ConfigEditorApp />
    </AppTheme>
  );
}

createRoot(document.getElementById('root')).render(<ConfigEditorRoot />);
