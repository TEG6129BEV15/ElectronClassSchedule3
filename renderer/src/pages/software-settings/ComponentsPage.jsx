import { Fragment, useEffect, useRef, useState } from 'react';
import { mergeClasses } from '@fluentui/react-components';
import {
  AddRegular,
  ArrowSyncRegular,
  BookRegular,
  CalendarLtrRegular,
  CalendarRegular,
  ChevronDownRegular,
  ChevronUpRegular,
  ClockRegular,
  DeleteRegular,
  DismissRegular,
  GridRegular,
  PuzzlePieceRegular,
  ReOrderDotsVerticalRegular,
  TextTRegular,
  TimerRegular,
  WeatherSunnyRegular,
} from '@fluentui/react-icons';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import Select from '../../common/WinSelect.jsx';
import DateField from '../../common/DateField.jsx';
import { beginPointerGesture, createDragGhost } from '../../common/pointerDnd.js';
import { contrastRatio, resolveAccentColors } from '../../common/accentColor.js';
import { ipcRenderer } from '../../common/electron.js';
import { useStyles } from './styles.js';

const { Button, Checkbox, Field, Input, Switch } = fluentComponents;

export const COMPONENT_LABELS = {
  schedule: '课表',
  week: '星期',
  date: '日期',
  countdown: '倒计日期',
  time: '时间',
  weather: '天气',
  customText: '自定义文本',
  merge: '合并',
  carousel: '轮播',
};

const COMPONENT_DESCRIPTIONS = {
  schedule: '每日课程和课程倒计时',
  week: '当前星期和日期',
  date: '当前日期和星期',
  countdown: '目标日期倒计时',
  time: '当前时间',
  weather: '当前位置气温与天气',
  customText: '自定义显示文本',
  merge: '多个组件合为一个大背景块',
  carousel: '按间隔轮播多个子组件',
};

const COMPONENT_ICONS = {
  schedule: <BookRegular />,
  week: <CalendarLtrRegular />,
  date: <CalendarRegular />,
  countdown: <TimerRegular />,
  time: <ClockRegular />,
  weather: <WeatherSunnyRegular />,
  customText: <TextTRegular />,
  merge: <GridRegular />,
  carousel: <ArrowSyncRegular />,
};

const isContainerType = (type) => type === 'merge' || type === 'carousel';

export function normalizeDateValue(value) {
  if (!value || value === 'hidden') return '';
  const match = String(value).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return match ? `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` : value;
}

export function createComponentId(type) {
  return `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeComponent(component, legacyIndex = 0, config, settings) {
  if (typeof component === 'string') {
    const legacyOptions = {
      week: { display: config?.week_display !== false },
      date: {},
      countdown: { target: normalizeDateValue(config?.countdown_target || '') },
      time: { source: config?.time_source === 'system' ? 'system' : 'offset' },
      customText: { text: settings?.custom_text || '' },
    };
    return { id: `${component}-${legacyIndex + 1}`, type: component, options: legacyOptions[component] || {} };
  }
  if (!component || typeof component.type !== 'string' || !component.type.trim()) return null;
  const options = { ...(component.options || {}) };
  // 容器组件（merge/carousel）：子组件递归归一化，支持套娃嵌套
  if (Array.isArray(options.children)) {
    options.children = options.children
      .map((child, index) => normalizeComponent(child, index, config, settings))
      .filter(Boolean);
  }
  return {
    id: component.id || createComponentId(component.type),
    type: component.type.trim(),
    options,
  };
}

export function getConfiguredComponentRows(settings, config) {
  const configured = Array.isArray(settings?.component_layout) && settings.component_layout.length
    ? settings.component_layout
    : [['schedule', 'week', 'countdown']];
  return configured
    .map((row) => (Array.isArray(row)
      ? row.map((component, index) => normalizeComponent(component, index, config, settings)).filter(Boolean)
      : []));
}

// ===== 布局树递归工具（容器组件的 options.children 也参与遍历） =====

// 递归拍平全部组件（含 merge/carousel 的子级）
export function flattenComponentRows(rows) {
  const out = [];
  const walk = (list) => (Array.isArray(list) ? list : []).forEach((component) => {
    if (!component) return;
    out.push(component);
    walk(component.options?.children);
  });
  (Array.isArray(rows) ? rows : []).forEach((row) => walk(row));
  return out;
}

export function findComponentInRows(rows, id) {
  return flattenComponentRows(rows).find((component) => component.id === id) || null;
}

export function countComponentType(rows, type) {
  return flattenComponentRows(rows).filter((component) => component.type === type).length;
}

// 深映射：对 id 匹配的组件应用 updater（容器子级递归），返回新 rows 引用
export function mapComponentInRows(rows, id, updater) {
  return rows.map((row) => row.map((component) => {
    if (component.id === id) return updater(component);
    const children = component.options?.children;
    if (Array.isArray(children) && children.length) {
      return { ...component, options: { ...component.options, children: mapComponentInRows([children], id, updater)[0] } };
    }
    return component;
  }));
}

function buildNewComponent(type, settings, pluginDefs) {
  const component = { id: createComponentId(type), type, options: {} };
  if (type === 'week') component.options = { display: true };
  if (type === 'schedule') component.options = { nextDay: 'afterSchool', visibility: 'all' };
  if (type === 'countdown') component.options = { mode: 'date', target: '', start: '', showProgress: true };
  if (type === 'time') component.options = { source: 'offset' };
  if (type === 'weather') component.options = { city: '' };
  if (type === 'customText') component.options = { text: settings?.custom_text || '' };
  // 容器组件：子组件列表初始为空，由编辑器按钮逐个添加
  if (type === 'merge') component.options = { children: [] };
  if (type === 'carousel') component.options = { children: [], interval: 5 };
  // 插件组件：按清单里的 options 模式填入默认值
  const definition = (Array.isArray(pluginDefs) ? pluginDefs : []).find((item) => item && item.type === type);
  if (definition) {
    const options = {};
    (Array.isArray(definition.options) ? definition.options : []).forEach((option) => {
      if (!option || !option.key) return;
      if (option.default !== undefined) options[option.key] = option.default;
      else options[option.key] = option.type === 'switch' ? false : '';
    });
    component.options = options;
  }
  return component;
}

export default function ComponentsPage({
  rows,
  setRows,
  selectedId,
  setSelectedId,
  settingsRef,
  bump,
  onStatus,
  pluginComponents,
}) {
  const styles = useStyles();
  // 组件名称/描述/图标：内置组件 + 启用插件声明的组件
  const pluginDefs = Array.isArray(pluginComponents) ? pluginComponents : [];
  const labels = { ...COMPONENT_LABELS };
  const descriptions = { ...COMPONENT_DESCRIPTIONS };
  const icons = { ...COMPONENT_ICONS };
  const pluginSchemas = {};
  pluginDefs.forEach((definition) => {
    if (!definition || !definition.type) return;
    labels[definition.type] = definition.name || definition.type;
    descriptions[definition.type] = definition.description || '插件提供的组件';
    icons[definition.type] = <PuzzlePieceRegular />;
    pluginSchemas[definition.type] = Array.isArray(definition.options) ? definition.options : [];
  });
  const dragRef = useRef(null); // {kind:'chip', id} | {kind:'row', index} | {kind:'library', type}
  const [draggingId, setDraggingId] = useState(null);
  const [overOrder, setOverOrder] = useState(null);
  const [overRow, setOverRow] = useState(null);
  // 容器组件（合并/轮播）子组件浮动面板：当前展开的容器 id
  const [panelId, setPanelId] = useState(null);
  const [overContainerId, setOverContainerId] = useState(null);
  // 触屏手势通道（HTML5 DnD 在触屏下不触发）
  const gestureRef = useRef(null);
  const ghostRef = useRef(null);
  const suppressTapRef = useRef(false);

  const commitRows = (nextRows) => {
    settingsRef.current.component_layout = nextRows;
    setRows(nextRows);
    setSelectedId(null);
    setPanelId(null);
    bump();
  };

  // 向指定容器（含嵌套容器）追加一个子组件
  const addChildComponent = (containerId, type) => {
    updateComponent(containerId, (current) => {
      const children = Array.isArray(current.options?.children) ? current.options.children : [];
      return {
        ...current,
        options: { ...current.options, children: [...children, buildNewComponent(type, settingsRef.current, pluginDefs)] },
      };
    });
  };

  const findChip = (id, sourceRows) => {
    for (let rowIndex = 0; rowIndex < sourceRows.length; rowIndex += 1) {
      const colIndex = sourceRows[rowIndex].findIndex((item) => item.id === id);
      if (colIndex !== -1) return { rowIndex, colIndex };
    }
    return null;
  };

  // 将组件插入到目标行的指定位置（按指针 X 与目标 chip 中点比较）
  const insertComponent = (componentIdOrObj, targetRowIndex, event) => {
    const sourceRows = rows.map((row) => [...row]);
    let component;
    let sourcePos;
    if (typeof componentIdOrObj === 'string') {
      sourcePos = findChip(componentIdOrObj, sourceRows);
      if (!sourcePos) return;
      [component] = sourceRows[sourcePos.rowIndex].splice(sourcePos.colIndex, 1);
    } else {
      component = componentIdOrObj;
    }
    const targetRow = [...sourceRows[targetRowIndex]];
    const targetChipEl = event.target.closest?.('[data-component-id]');
    // 落在两个组件中间的空隙时，event.target 是行容器而不是某个组件
    const rowEl = event.target.closest?.('.component-order')
      || (targetChipEl && targetChipEl.parentElement) || null;
    const pointerX = typeof event.clientX === 'number' ? event.clientX : null;
    const draggedId = typeof componentIdOrObj === 'string' ? componentIdOrObj : null;
    let insertAt = targetRow.length;
    if (targetChipEl) {
      const chipId = targetChipEl.dataset.componentId;
      // 拖回自己身上：位置不变
      if (chipId === draggedId) return;
      const chipIndex = targetRow.findIndex((item) => item.id === chipId);
      if (chipIndex !== -1) {
        const rect = targetChipEl.getBoundingClientRect();
        const insertBefore = pointerX === null || pointerX < rect.left + rect.width / 2;
        insertAt = insertBefore ? chipIndex : chipIndex + 1;
      }
    } else if (rowEl) {
      // 落在空隙里：按指针与各组件中点的位置决定插到哪，
      // 插到第一个“中点仍在指针右侧”的组件前面；指针在所有组件右边才放到行尾。
      // （以前的写法在空隙里找不到目标组件，会一律 push 到最右侧）
      const chipEls = Array.from(rowEl.querySelectorAll(':scope > [data-component-id]'));
      let domIndex = chipEls.length;
      if (pointerX !== null) {
        for (let i = 0; i < chipEls.length; i++) {
          const rect = chipEls[i].getBoundingClientRect();
          if (pointerX < rect.left + rect.width / 2) { domIndex = i; break; }
        }
      }
      // DOM 里还留着正在拖动的旧组件，换算成“这一行实际剩余组件”里的插入位置
      insertAt = chipEls.slice(0, domIndex)
        .filter((el) => el.dataset.componentId !== draggedId)
        .length;
    }
    targetRow.splice(insertAt, 0, component);
    sourceRows[targetRowIndex] = targetRow;
    commitRows(sourceRows);
  };

  const clearDragState = () => {
    dragRef.current = null;
    setDraggingId(null);
    setOverOrder(null);
    setOverRow(null);
    setOverContainerId(null);
  };

  // ===== 触屏（Pointer Events）拖拽：命中检测与落点逻辑 =====
  const orderRowFromPoint = (x, y) => {
    const hitEl = document.elementFromPoint(x, y);
    const orderEl = hitEl?.closest?.('.component-order');
    if (!orderEl) return null;
    return { orderEl, rowIndex: Number(orderEl.dataset.rowIndex), hitEl };
  };

  const rowFromPoint = (x, y) => {
    const hitEl = document.elementFromPoint(x, y);
    const rowEl = hitEl?.closest?.('.component-row');
    if (!rowEl) return null;
    return { rowEl, rowIndex: Number(rowEl.dataset.rowIndex), hitEl };
  };

  const containerFromPoint = (x, y) => {
    const hitEl = document.elementFromPoint(x, y);
    const zone = hitEl?.closest?.('.container-dropzone');
    return zone?.dataset.containerId || null;
  };

  const dropComponentAt = (x, y) => {
    const drag = dragRef.current;
    if (!drag || drag.kind === 'row') return;
    // 落在容器子组件面板的拖拽区内：作为该容器的子组件
    if (drag.kind === 'library') {
      const containerId = containerFromPoint(x, y);
      if (containerId) {
        addChildComponent(containerId, drag.type);
        return;
      }
    }
    const hit = orderRowFromPoint(x, y);
    if (!hit) return;
    const fakeEvent = { target: hit.hitEl, clientX: x, preventDefault() {} };
    if (drag.kind === 'library') {
      insertComponent(buildNewComponent(drag.type, settingsRef.current, pluginDefs), hit.rowIndex, fakeEvent);
    } else {
      insertComponent(drag.id, hit.rowIndex, fakeEvent);
    }
  };

  const dropRowAt = (x, y) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== 'row') return;
    const hit = rowFromPoint(x, y);
    if (!hit || drag.index === hit.rowIndex) return;
    const rect = hit.rowEl.getBoundingClientRect();
    const insertBefore = y < rect.top + rect.height / 2;
    const nextRows = rows.map((row) => [...row]);
    const [moved] = nextRows.splice(drag.index, 1);
    let destination = hit.rowIndex;
    if (drag.index < hit.rowIndex) destination -= 1;
    destination = insertBefore ? destination : destination + 1;
    nextRows.splice(destination, 0, moved);
    commitRows(nextRows);
  };

  const finishTouchGesture = (cancelTap = true) => {
    gestureRef.current = null;
    ghostRef.current?.dispose();
    ghostRef.current = null;
    clearDragState();
    if (cancelTap) {
      // 拖拽松手后浏览器可能仍合成一次 click，需抑制，避免误打开实例编辑器
      suppressTapRef.current = true;
      setTimeout(() => { suppressTapRef.current = false; }, 0);
    }
  };

  // 已放置组件（chip）触屏拖动
  const beginChipTouchDrag = (event, component) => {
    if (event.pointerType === 'mouse') return;
    if (event.target.closest?.('.chip-remove')) return;
    const sourceEl = event.currentTarget;
    const gesture = beginPointerGesture(event, {
      onActivate: ({ x, y }) => {
        dragRef.current = { kind: 'chip', id: component.id };
        setDraggingId(component.id);
        ghostRef.current = createDragGhost(sourceEl);
        ghostRef.current.move(x, y);
        const hit = orderRowFromPoint(x, y);
        setOverOrder(hit ? hit.rowIndex : null);
      },
      onMove: ({ x, y }) => {
        ghostRef.current?.move(x, y);
        const hit = orderRowFromPoint(x, y);
        setOverOrder((prev) => (prev === (hit ? hit.rowIndex : null) ? prev : (hit ? hit.rowIndex : null)));
      },
      onEnd: ({ x, y, canceled }) => {
        if (!canceled) dropComponentAt(x, y);
        finishTouchGesture();
      },
    });
    if (gesture) gestureRef.current = gesture;
  };

  // 行标题触屏拖动（调整行顺序）
  const beginRowTouchDrag = (event, rowIndex) => {
    if (event.pointerType === 'mouse') return;
    const sourceEl = event.currentTarget;
    const gesture = beginPointerGesture(event, {
      onActivate: ({ x, y }) => {
        dragRef.current = { kind: 'row', index: rowIndex };
        ghostRef.current = createDragGhost(sourceEl);
        ghostRef.current.move(x, y);
        const hit = rowFromPoint(x, y);
        setOverRow(hit && hit.rowIndex !== rowIndex ? hit.rowIndex : null);
      },
      onMove: ({ x, y }) => {
        ghostRef.current?.move(x, y);
        const hit = rowFromPoint(x, y);
        setOverRow(hit && hit.rowIndex !== rowIndex ? hit.rowIndex : null);
      },
      onEnd: ({ x, y, canceled }) => {
        if (!canceled) dropRowAt(x, y);
        finishTouchGesture(false);
      },
    });
    if (gesture) gestureRef.current = gesture;
  };

  // 组件库卡片触屏拖动
  const beginLibraryTouchDrag = (event, type) => {
    if (event.pointerType === 'mouse') return;
    const sourceEl = event.currentTarget;
    const gesture = beginPointerGesture(event, {
      onActivate: ({ x, y }) => {
        dragRef.current = { kind: 'library', type };
        sourceEl.dataset.dragging = 'true';
        ghostRef.current = createDragGhost(sourceEl);
        ghostRef.current.move(x, y);
        const containerId = containerFromPoint(x, y);
        setOverContainerId(containerId);
        const hit = containerId ? null : orderRowFromPoint(x, y);
        setOverOrder(hit ? hit.rowIndex : null);
      },
      onMove: ({ x, y }) => {
        ghostRef.current?.move(x, y);
        const containerId = containerFromPoint(x, y);
        setOverContainerId(containerId);
        const hit = containerId ? null : orderRowFromPoint(x, y);
        setOverOrder(hit ? hit.rowIndex : null);
      },
      onEnd: ({ x, y, canceled }) => {
        delete sourceEl.dataset.dragging;
        if (!canceled) dropComponentAt(x, y);
        finishTouchGesture();
      },
    });
    if (gesture) gestureRef.current = gesture;
  };

  // ===== 以下为鼠标（HTML5 Drag and Drop）通道，触屏不触发，保留原行为 =====
  const handleOrderDragOver = (event, rowIndex) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'row') return;
    event.preventDefault();
    event.dataTransfer.dropEffect = drag.kind === 'library' ? 'copy' : 'move';
    if (overOrder !== rowIndex) setOverOrder(rowIndex);
  };

  const handleRowDragOver = (event, rowIndex) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== 'row' || drag.index === rowIndex) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (overRow !== rowIndex) setOverRow(rowIndex);
  };

  const handleOrderDrop = (event, rowIndex) => {
    const drag = dragRef.current;
    if (!drag) return;
    event.preventDefault();
    if (drag.kind === 'library') {
      insertComponent(buildNewComponent(drag.type, settingsRef.current, pluginDefs), rowIndex, event);
    } else if (drag.kind === 'chip') {
      insertComponent(drag.id, rowIndex, event);
    }
    clearDragState();
  };

  const handleRowDrop = (event, targetRowIndex) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== 'row' || drag.index === targetRowIndex) {
      clearDragState();
      return;
    }
    event.preventDefault();
    const sourceIndex = drag.index;
    const rect = event.currentTarget.getBoundingClientRect();
    const insertBefore = event.clientY < rect.top + rect.height / 2;
    const nextRows = rows.map((row) => [...row]);
    const [moved] = nextRows.splice(sourceIndex, 1);
    let destination = targetRowIndex;
    if (sourceIndex < targetRowIndex) destination -= 1;
    destination = insertBefore ? destination : destination + 1;
    nextRows.splice(destination, 0, moved);
    commitRows(nextRows);
    clearDragState();
  };

  // 课表组件必须至少保留一个：统计含容器子级在内的全部课表实例
  const scheduleCount = countComponentType(rows, 'schedule');

  const removeChip = (event, rowIndex, component) => {
    event.stopPropagation();
    // 组件子树内含课表时，删除后不得让课表总数归零（容器可能包着最后一个课表）
    const subtreeSchedules = countComponentType([[component]], 'schedule');
    if (subtreeSchedules > 0 && scheduleCount - subtreeSchedules <= 0) return;
    const nextRows = rows.map((row) => [...row]);
    nextRows[rowIndex] = nextRows[rowIndex].filter((item) => item.id !== component.id);
    commitRows(nextRows);
  };

  const deleteRow = (event, rowIndex) => {
    event.stopPropagation();
    if (rows.length === 1) return;
    // 不允许通过删除整行带走最后一个课表组件（含行内容器子级里的课表）
    const rowScheduleCount = countComponentType([rows[rowIndex]], 'schedule');
    if (rowScheduleCount > 0 && scheduleCount - rowScheduleCount <= 0) return;
    const nextRows = rows.map((row) => [...row]);
    nextRows.splice(rowIndex, 1);
    commitRows(nextRows);
  };

  const addRow = () => {
    commitRows([...rows.map((row) => [...row]), []]);
  };

  const selected = (selectedId ? findComponentInRows(rows, selectedId) : null) || null;

  // 按 id 深更新任意组件（含容器子级）：产出新 rows 引用触发父页防抖落盘
  const updateComponent = (id, updater) => {
    const nextRows = mapComponentInRows(rows, id, updater);
    settingsRef.current.component_layout = nextRows;
    setRows(nextRows);
    bump();
  };

  const updateOption = (field, value) => {
    if (!selected) return;
    // 必须生成新的 rows 引用：父页面的防抖落盘 effect 依赖 rows 变化，
    // 原地 mutate + bump() 只会重绘 UI，不会触发保存。
    updateComponent(selected.id, (component) => ({
      ...component,
      options: { ...component.options, [field]: value },
    }));
  };

  // 指定组件的 option 更新（容器面板内的容器与子组件共用同一条深更新通道）
  const updateOptionFor = (id) => (field, value) => {
    updateComponent(id, (component) => ({
      ...component,
      options: { ...component.options, [field]: value },
    }));
  };

  return (
    <div className={styles.panel}>
      <div className={styles.componentsToolbar}>
        <strong>布局与组件</strong>
        <Button size="small" icon={<AddRegular />} onClick={addRow}>新增一行</Button>
      </div>
      <p className={styles.fieldHelp}>从组件库拖动卡片到任意一行；点击已放置的卡片可编辑当前实例。</p>

      <div className={styles.componentRows}>
        {rows.map((components, rowIndex) => {
          // 容器组件（合并/轮播）的子组件面板挂在容器所在行的正下方
          const panelComponent = panelId && components.some((item) => item.id === panelId)
            ? findComponentInRows(rows, panelId)
            : null;
          return (
          <Fragment key={rowIndex}>
          <div
            className={mergeClasses(styles.componentRow, 'component-row', overRow === rowIndex && styles.componentRowOver)}
            data-row-index={rowIndex}
            onDragOver={(event) => handleRowDragOver(event, rowIndex)}
            onDrop={(event) => handleRowDrop(event, rowIndex)}
          >
            <span
              className={styles.componentRowTitle}
              draggable
              title="拖动调整行顺序"
              onPointerDown={(event) => beginRowTouchDrag(event, rowIndex)}
              onDragStart={(event) => {
                dragRef.current = { kind: 'row', index: rowIndex };
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={clearDragState}
            >
              第 {rowIndex + 1} 行
            </span>
            <div>
              <div
                className={mergeClasses(styles.componentOrder, 'component-order', overOrder === rowIndex && styles.componentOrderOver)}
                data-row-index={rowIndex}
                onDragOver={(event) => handleOrderDragOver(event, rowIndex)}
                onDragLeave={(event) => {
                  if (overOrder === rowIndex && !event.currentTarget.contains(event.relatedTarget)) {
                    setOverOrder(null);
                  }
                }}
                onDrop={(event) => handleOrderDrop(event, rowIndex)}
              >
                {components.map((component) => {
                  // 子树内含课表的组件（含课表本体与包着课表的容器）：删除后课表总数不得归零
                  const chipSchedules = countComponentType([[component]], 'schedule');
                  const removeDisabled = chipSchedules > 0 && scheduleCount - chipSchedules <= 0;
                  return (
                  <div
                    key={component.id}
                    className={mergeClasses(styles.componentChip, draggingId === component.id && styles.componentChipDragging)}
                    draggable
                    tabIndex={0}
                    data-component-id={component.id}
                    title="点击编辑，拖动调整组件顺序"
                    onClick={() => {
                      if (suppressTapRef.current) return;
                      setSelectedId(component.id);
                      setPanelId(isContainerType(component.type) ? component.id : null);
                    }}
                    onPointerDown={(event) => beginChipTouchDrag(event, component)}
                    onDragStart={(event) => {
                      dragRef.current = { kind: 'chip', id: component.id };
                      setDraggingId(component.id);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={clearDragState}
                  >
                    <span className={styles.componentDragHandle} aria-hidden="true">
                      <ReOrderDotsVerticalRegular />
                    </span>
                    <span className={styles.componentTypeIcon}>
                      {icons[component.type] || <TextTRegular />}
                    </span>
                    <span>{labels[component.type] || component.type}</span>
                    <Button
                      appearance="subtle"
                      size="small"
                      className={styles.chipRemove}
                      disabled={removeDisabled}
                      title={removeDisabled ? '至少保留一个课表组件' : '从布局中删除'}
                      aria-label="从布局中删除"
                      onClick={(event) => removeChip(event, rowIndex, component)}
                      icon={<DeleteRegular />}
                    />
                  </div>
                  );
                })}
              </div>
            </div>
            <div>
              <Button
                appearance="subtle"
                disabled={rows.length === 1 || (countComponentType([components], 'schedule') > 0 && scheduleCount - countComponentType([components], 'schedule') <= 0)}
                title={countComponentType([components], 'schedule') > 0 && scheduleCount - countComponentType([components], 'schedule') <= 0 ? '该行包含最后一个课表组件，不能删除' : '删除该行'}
                aria-label="删除该行"
                onClick={(event) => deleteRow(event, rowIndex)}
                icon={<DeleteRegular />}
              />
            </div>
          </div>
          {panelComponent && (
            <ContainerEditor
              component={panelComponent}
              onOption={updateOptionFor(panelComponent.id)}
              onClose={() => {
                setPanelId(null);
                setSelectedId(null);
              }}
              labels={labels}
              icons={icons}
              pluginSchemas={pluginSchemas}
              scheduleCount={scheduleCount}
              updateComponent={updateComponent}
              dragRef={dragRef}
              overContainerId={overContainerId}
              addChild={addChildComponent}
              clearDragState={clearDragState}
            />
          )}
          </Fragment>
          );
        })}
      </div>

      <div
        className={styles.componentLibrary}
        onDragStart={(event) => {
          const card = event.target.closest?.('[data-library-type]');
          if (!card) return;
          dragRef.current = { kind: 'library', type: card.dataset.libraryType };
          event.dataTransfer.effectAllowed = 'copy';
        }}
        onDragEnd={clearDragState}
      >
        {Object.keys(labels).map((type) => (
          <div
            key={type}
            className={styles.componentLibraryCard}
            draggable
            data-library-type={type}
            onPointerDown={(event) => beginLibraryTouchDrag(event, type)}
          >
            <span className={styles.componentTypeIcon}>
              {icons[type] || <TextTRegular />}
            </span>
            <div className={styles.componentLibraryText}>
              <strong className={styles.componentLibraryName}>{labels[type]}</strong>
              <span className={styles.componentLibraryDesc}>{descriptions[type]}</span>
            </div>
          </div>
        ))}
      </div>

      <div className={mergeClasses(styles.componentEditor, selected && !isContainerType(selected.type) && styles.componentEditorActive)}>
        {!selected ? (
          <div className={styles.componentEditorEmpty}>点击已放置的组件卡片编辑该实例的设置。</div>
        ) : isContainerType(selected.type) ? null : (
          <>
            <div className={styles.componentEditorTitle}>
              <strong className={styles.componentEditorName}>{labels[selected.type] || selected.type}实例设置</strong>
            </div>
            <div className={styles.componentEditorFields}>
              <ComponentEditorFields
                component={selected}
                onOption={updateOption}
                pluginSchema={pluginSchemas[selected.type] || null}
                containerContext={{
                  labels,
                  icons,
                  pluginSchemas,
                  scheduleCount,
                  updateComponent,
                  dragRef,
                  overContainerId,
                  addChild: addChildComponent,
                  clearDragState,
                }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
// 强调色编辑：用户只选基础色（色相意图），深浅两套文字色自动派生；
// 关闭自动适配后可分别覆盖浅色/深色；始终给出浅/深半透明底上的实时预览。
function AccentColorEditor({ options, onOption }) {
  const styles = useStyles();
  const [draft, setDraft] = useState(null);
  // 壁纸调色板：预览底色与对比度都按实际浅色基底计算
  const [palette, setPalette] = useState(null);
  useEffect(() => {
    let cancelled = false;
    ipcRenderer.invoke('wallpaper-palette')
      .then((value) => { if (!cancelled) setPalette(value || null); })
      .catch(() => { /* 取不到时用兜底浅色 */ });
    return () => { cancelled = true; };
  }, []);
  const lightBg = palette?.bg || '#F7F8F7';
  const previewBg = palette
    ? `hsla(${palette.hue}, ${palette.saturation}%, 90%, 0.92)`
    : 'rgba(250, 251, 250, 0.92)';
  const { base, auto, light, dark } = resolveAccentColors(options, lightBg);
  const effectiveBase = base || '#FF3A3A';
  const lightContrast = light ? contrastRatio(light, lightBg) : 0;
  return (
    <>
      <Field label="基础颜色">
        <Input
          className={styles.colorInput}
          type="color"
          title="取色过程中不会保存，关闭取色器或点击其它位置后才保存"
          value={draft ?? effectiveBase}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (draft && draft !== options.color) onOption('color', draft);
            setDraft(null);
          }}
        />
      </Field>
      <Switch
        label="自动适配浅色/深色（推荐）"
        checked={auto}
        onChange={(_event, data) => onOption('autoAdapt', data.checked === true)}
      />
      <div className={styles.accentPreview}>
        <div
          className={mergeClasses(styles.accentPreviewTile, styles.accentPreviewLight)}
          style={{ '--accent-preview-bg': previewBg }}
        >
          <span className={styles.accentPreviewValue} style={{ '--accent-preview': light || '#2B3035' }}>169</span>
          <span className={styles.accentPreviewBar} style={{ '--accent-preview': effectiveBase }} />
          <span className={styles.accentPreviewLabel}>浅色（跟随壁纸）</span>
        </div>
        <div className={mergeClasses(styles.accentPreviewTile, styles.accentPreviewDark)}>
          <span className={styles.accentPreviewValue} style={{ '--accent-preview': dark || '#00FF0A' }}>169</span>
          <span className={styles.accentPreviewBar} style={{ '--accent-preview': effectiveBase }} />
          <span className={styles.accentPreviewLabel}>深色</span>
        </div>
      </div>
      <div className={styles.fieldHelp}>
        {auto
          ? `浅色文字色 ${light || '—'}（对比度 ${lightContrast.toFixed(1)}:1，基于壁纸色相），进度条保留基础色。`
          : `手动文字色：浅色 ${light || '跟随基础色'} / 深色 ${dark || '跟随基础色'}`}
      </div>
      {lightContrast > 0 && lightContrast < 4.5 && (
        <div className={styles.accentWarning}>
          <span>浅色下对比度不足 4.5:1，文本可能发虚。</span>
          <Button size="small" appearance="secondary" onClick={() => onOption('autoAdapt', true)}>自动修正</Button>
        </div>
      )}
      {!auto && (
        <div className={styles.settingsGrid}>
          <Field label="浅色文字色">
            <Input
              className={styles.colorInput}
              type="color"
              value={light || effectiveBase}
              onChange={(event) => onOption('colorLight', event.target.value)}
            />
          </Field>
          <Field label="深色文字色">
            <Input
              className={styles.colorInput}
              type="color"
              value={dark || effectiveBase}
              onChange={(event) => onOption('colorDark', event.target.value)}
            />
          </Field>
        </div>
      )}
    </>
  );
}

function ComponentEditorFields({ component, onOption, pluginSchema, containerContext }) {
  const styles = useStyles();
  const options = component.options || {};
  // 容器组件（合并/轮播）：子组件管理与轮播间隔
  if (component.type === 'merge' || component.type === 'carousel') {
    return (
      <ContainerEditor
        component={component}
        onOption={onOption}
        {...containerContext}
      />
    );
  }
  // 插件组件：按清单声明的 options 模式渲染通用表单
  if (Array.isArray(pluginSchema) && pluginSchema.length) {
    return (
      <div className={styles.field}>
        {pluginSchema.map((option) => {
          if (!option || !option.key) return null;
          if (option.type === 'switch') {
            return (
              <Checkbox
                key={option.key}
                label={option.label}
                checked={options[option.key] === true}
                onChange={(event, data) => onOption(option.key, data.checked === true)}
              />
            );
          }
          return (
            <Field key={option.key} label={option.label}>
              <Input
                type={option.type === 'number' ? 'number' : 'text'}
                value={String(options[option.key] ?? '')}
                onChange={(event) => onOption(option.key, event.target.value)}
              />
            </Field>
          );
        })}
      </div>
    );
  }
  if (component.type === 'schedule') {
    return (
      <div className={styles.field}>
        <Checkbox
          label="显示倒计时进度条（上课/课间时间段进度）"
          checked={options.showProgress !== false}
          onChange={(event, data) => onOption('showProgress', data.checked === true)}
        />
        <Field
          label="显示课表"
          hint="“仅显示区间课表”只显示两条分割线之间（第一节课前、最后一节课后也算边界）的课程；区间内课程全部上完而下一区间还没开始时，提前显示下一区间并在前面标注“接下来”。"
        >
          <Select
            value={options.visibility || 'all'}
            onChange={(event) => onOption('visibility', event.target.value)}
          >
            <option value="all">显示全部课表</option>
            <option value="hideFinished">不显示已上完的课表</option>
            <option value="interval">仅显示区间课表</option>
          </Select>
        </Field>
        <Field label="次日课表" hint="每个课表组件独立设置">
          <Select
            value={options.nextDay || 'afterSchool'}
            onChange={(event) => onOption('nextDay', event.target.value)}
          >
            <option value="always">始终显示</option>
            <option value="afterSchool">放学后显示</option>
            <option value="never">不显示</option>
          </Select>
        </Field>
      </div>
    );
  }
  if (component.type === 'week') {
    return (
      <Checkbox
        label="显示星期组件"
        checked={options.display !== false}
        onChange={(event, data) => onOption('display', data.checked === true)}
      />
    );
  }
  if (component.type === 'countdown') {
    return (
      <div className={styles.field}>
        <Field label="起始日期">
          <DateField
            value={normalizeDateValue(options.start || '')}
            onChange={(next) => onOption('start', next)}
          />
        </Field>
        <Field label="终止日期">
          <DateField
            value={normalizeDateValue(options.target || '')}
            onChange={(next) => onOption('target', next)}
          />
        </Field>
        <Field label="目标名称（如：高考）">
          <Input
            type="text"
            placeholder="留空则只显示天数"
            value={String(options.name || '')}
            onChange={(event) => onOption('name', event.target.value)}
          />
        </Field>
        <Checkbox
          label="显示进度条（起始日 → 终止日）"
          checked={options.showProgress === true}
          onChange={(event, data) => onOption('showProgress', data.checked === true)}
        />
        <AccentColorEditor options={options} onOption={onOption} />
      </div>
    );
  }
  if (component.type === 'time') {
    return (
      <Field label="时间来源">
        <Select
          value={options.source === 'system' ? 'system' : 'offset'}
          onChange={(event) => onOption('source', event.target.value)}
        >
          <option value="offset">偏移时间</option>
          <option value="system">系统时间</option>
        </Select>
      </Field>
    );
  }
  if (component.type === 'weather') {
    return (
      <Field label="城市（留空则按网络自动定位）">
        <Input
          type="text"
          placeholder="如：北京 / Shanghai"
          value={String(options.city || '')}
          onChange={(event) => onOption('city', event.target.value)}
        />
      </Field>
    );
  }
  if (component.type === 'customText') {
    return (
      <>
        <Field label="显示文本">
          <Input
            type="text"
            value={String(options.text || '')}
            onChange={(event) => onOption('text', event.target.value)}
          />
        </Field>
        <AccentColorEditor options={options} onOption={onOption} />
      </>
    );
  }
  return <div className={styles.componentEditorEmpty}>该组件暂无特定设置。</div>;
}
// ===== 容器组件（合并/轮播）子组件浮动面板：拖入组件库卡片添加子组件，点击子组件即编辑 =====
function ContainerEditor({
  component,
  onOption,
  onClose,
  labels,
  icons,
  pluginSchemas,
  scheduleCount,
  updateComponent,
  dragRef,
  overContainerId,
  addChild,
  clearDragState,
}) {
  const styles = useStyles();
  const options = component.options || {};
  const children = Array.isArray(options.children) ? options.children : [];
  const [editingId, setEditingId] = useState(null);
  const [mouseOver, setMouseOver] = useState(false);
  const editingChild = children.find((child) => child.id === editingId) || null;

  // 子级列表整体替换（增/删/排序）：经深映射产出新 rows 引用触发落盘
  const setChildren = (nextChildren) => {
    updateComponent(component.id, (current) => ({
      ...current,
      options: { ...current.options, children: nextChildren },
    }));
  };

  const moveChild = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= children.length) return;
    const next = [...children];
    [next[index], next[target]] = [next[target], next[index]];
    setChildren(next);
  };

  const removeChild = (child) => {
    const subtreeSchedules = countComponentType([[child]], 'schedule');
    if (subtreeSchedules > 0 && scheduleCount - subtreeSchedules <= 0) return;
    if (child.id === editingId) setEditingId(null);
    setChildren(children.filter((item) => item.id !== child.id));
  };

  // 子组件设置表单沿用同一套字段渲染（子级为容器时可继续套娃）
  const childContext = {
    labels,
    icons,
    pluginSchemas,
    scheduleCount,
    updateComponent,
    dragRef,
    overContainerId,
    addChild,
    clearDragState,
  };

  const dragOver = mouseOver || overContainerId === component.id;

  return (
    <div className={styles.containerPanel} data-container-id={component.id}>
      <div className={styles.containerPanelHead}>
        <strong className={styles.containerPanelTitle}>此组件的子组件</strong>
        {onClose && (
          <Button
            appearance="subtle"
            type="button"
            title="关闭"
            aria-label="关闭"
            onClick={onClose}
            icon={<DismissRegular />}
          />
        )}
      </div>
      <div className={styles.containerPanelBody}>
        {component.type === 'carousel' && (
          <div className={styles.containerInterval}>
            <Field label="切换间隔（秒）">
              <Input
                type="number"
                input={{ min: 1, step: 1 }}
                value={String(options.interval ?? 5)}
                onChange={(event) => onOption('interval', Math.max(1, Math.round(Number(event.target.value) || 5)))}
              />
            </Field>
          </div>
        )}
        <div
          className={mergeClasses(styles.containerDropzone, 'container-dropzone', dragOver && styles.containerDropzoneOver)}
          data-container-id={component.id}
          onDragOver={(event) => {
            if (dragRef?.current?.kind !== 'library') return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'copy';
            setMouseOver(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setMouseOver(false);
          }}
          onDrop={(event) => {
            const drag = dragRef?.current;
            if (!drag || drag.kind !== 'library') return;
            event.preventDefault();
            event.stopPropagation();
            setMouseOver(false);
            addChild(component.id, drag.type);
            clearDragState?.();
          }}
        >
          {children.map((child, index) => {
            const childSchedules = countComponentType([[child]], 'schedule');
            const removeDisabled = childSchedules > 0 && scheduleCount - childSchedules <= 0;
            return (
              <div
                key={child.id}
                className={mergeClasses(styles.containerChild, editingId === child.id && styles.containerChildActive)}
                role="button"
                tabIndex={0}
                title="点击设置该子组件"
                onClick={() => setEditingId(editingId === child.id ? null : child.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setEditingId(child.id);
                  }
                }}
              >
                <span className={styles.componentTypeIcon}>
                  {icons[child.type] || <TextTRegular />}
                </span>
                <span className={styles.containerChildLabel}>{labels[child.type] || child.type}</span>
                <span className={styles.containerChildActions} onClick={(event) => event.stopPropagation()}>
                  <Button
                    appearance="subtle"
                    size="small"
                    type="button"
                    disabled={index === 0}
                    title="上移"
                    aria-label="上移"
                    onClick={() => moveChild(index, -1)}
                    icon={<ChevronUpRegular />}
                  />
                  <Button
                    appearance="subtle"
                    size="small"
                    type="button"
                    disabled={index === children.length - 1}
                    title="下移"
                    aria-label="下移"
                    onClick={() => moveChild(index, 1)}
                    icon={<ChevronDownRegular />}
                  />
                  <Button
                    appearance="subtle"
                    size="small"
                    type="button"
                    disabled={removeDisabled}
                    title={removeDisabled ? '至少保留一个课表组件' : '从容器中删除'}
                    aria-label="从容器中删除"
                    onClick={() => removeChild(child)}
                    icon={<DeleteRegular />}
                  />
                </span>
              </div>
            );
          })}
          <span className={styles.containerDropzoneHint}>
            {children.length ? '继续拖入组件库卡片可添加更多子组件' : '从上方组件库拖动卡片到此处添加子组件'}
          </span>
        </div>
        {editingChild && (
          <div className={styles.containerChildEditor}>
            <div className={styles.containerChildEditorHead}>
              <strong>{labels[editingChild.type] || editingChild.type} 设置</strong>
              <Button size="small" type="button" onClick={() => setEditingId(null)}>收起</Button>
            </div>
            <div className={styles.componentEditorFields}>
              <ComponentEditorFields
                component={editingChild}
                onOption={(field, value) => updateComponent(editingChild.id, (current) => ({
                  ...current,
                  options: { ...current.options, [field]: value },
                }))}
                pluginSchema={pluginSchemas?.[editingChild.type] || null}
                containerContext={childContext}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
