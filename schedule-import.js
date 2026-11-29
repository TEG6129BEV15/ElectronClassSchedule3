// 课表导入解析（主进程）：Excel / CSV 表格与图片 OCR 结果 → 统一的课表结构。
// 解析结果结构：
// {
//   mode: 'grid' | 'single',        // grid：识别到星期表头，逐日课表；single：单列时间+科目
//   timetableName: string,          // 建议的时间表分组名（表格取工作表名，图片取文件名）
//   group: { 'HH:MM-HH:MM': classIndex },
//   days: [{ name, en, dayOfWeek, classList }],
//   dailySchedule: number[7] | null,// 星期（0=周日）→ days 下标；single 模式为 null
//   subjects: string[],
//   summary: string
// }
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const XLSX = require('xlsx');

// 单个时间：8:00 / 08：00 / 8.00 / 8·00（容忍 OCR 与表格中的全角/点号变体）
const TIME_PATTERN = /([0-2]?\d)\s*[:：.·]\s*([0-5]\d)/g;

const WEEKDAYS = [
  { dayOfWeek: 1, name: '星期一', en: 'MON' },
  { dayOfWeek: 2, name: '星期二', en: 'TUE' },
  { dayOfWeek: 3, name: '星期三', en: 'WED' },
  { dayOfWeek: 4, name: '星期四', en: 'THU' },
  { dayOfWeek: 5, name: '星期五', en: 'FRI' },
  { dayOfWeek: 6, name: '星期六', en: 'SAT' },
  { dayOfWeek: 0, name: '星期日', en: 'SUN' },
];
const CN_NUMERALS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0, 七: 0 };

const normalizeCell = (value) => String(value ?? '')
  .replace(/\u00a0/g, ' ')
  // 全角数字/冒号/句点归一化为半角，兼容 OCR 与中文输入法产生的变体
  .replace(/[\uff10-\uff19]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
  .replace(/\uff1a/g, ':')
  .replace(/\uff0e/g, '.')
  .replace(/\s+/g, ' ')
  .trim();

function minutesToText(minutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

// 提取文本中的所有时间（分钟数 + 出现位置）
function collectTimes(text) {
  const found = [];
  const value = String(text || '');
  TIME_PATTERN.lastIndex = 0;
  let match = TIME_PATTERN.exec(value);
  while (match) {
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours <= 23 && minutes <= 59) {
      found.push({ minutes: hours * 60 + minutes, index: match.index, raw: match[0] });
    }
    match = TIME_PATTERN.exec(value);
  }
  return found;
}

// 去掉时间文本后的剩余内容（用于判断单元格是否只有时间、以及提取科目文本）
const stripTimes = (text) => String(text || '').replace(/([0-2]?\d)\s*[:：.·]\s*([0-5]\d)/g, ' ').replace(/\s+/g, ' ').trim();

// 单元格 → 科目文本：去掉时间、“第 N 节”标记与被移除时间残留的连接符（- ~ 至 等），
// 并丢弃只剩标点/符号的噪声（OCR 常把识别失败的字符输出为 · 等符号）
function cleanSubjectText(text) {
  const cleaned = stripTimes(text)
    .replace(/^\s*第\s*[\d一二三四五六七八九十]+\s*[节课節]\s*/, '')
    .replace(/^[\s\-~～—－至·、,，。.．:：;；]+/, '')
    .replace(/[\s\-~～—－至·、,，。.．:：;；]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return /[\u3400-\u9fff0-9A-Za-z]/.test(cleaned) ? cleaned : '';
}

// 统一单元格表示：{ text, center, y, h }；
// center 为可选的像素中心（OCR 单元格用于列对齐），y 为 OCR 行中心（用于把同一单元格的
// 科目行与教师行合并成一个表格行）
function toCell(value) {
  if (value && typeof value === 'object') {
    const center = Number.isFinite(value.center)
      ? value.center
      : (Number.isFinite(value.x) && Number.isFinite(value.w) ? value.x + value.w / 2 : null);
    return {
      text: normalizeCell(value.text),
      center,
      y: Number.isFinite(value.y) ? value.y : null,
      h: Number.isFinite(value.h) ? value.h : null,
    };
  }
  return { text: normalizeCell(value), center: null, y: null, h: null };
}

function detectWeekday(text) {
  // OCR 常把“星期一”识别为“星 期 一”：先去掉所有空白再匹配
  const value = normalizeCell(text).replace(/\s+/g, '');
  if (!value) return null;
  const cn = /(?:星期|週|周|礼拜)([一二三四五六日天七1-7])/.exec(value);
  if (cn) {
    if (/[1-7]/.test(cn[1])) {
      const num = Number(cn[1]);
      return num === 7 ? 0 : num;
    }
    if (Object.prototype.hasOwnProperty.call(CN_NUMERALS, cn[1])) return CN_NUMERALS[cn[1]];
  }
  const en = /^(MON|TUE|WED|THU|FRI|SAT|SUN)/i.exec(value);
  if (en) {
    const index = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].indexOf(en[1].toUpperCase());
    if (index >= 0) return index;
  }
  if (/^[一二三四五六日天]$/.test(value)) return CN_NUMERALS[value];
  return null;
}

// 查找星期表头行：取前 12 行中星期单元格最多的一行（至少 2 列才认为是表头）
function findWeekdayHeader(rows, minColumns = 2) {
  let best = null;
  const limit = Math.min(rows.length, 12);
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const columns = [];
    rows[rowIndex].forEach((cell, col) => {
      const dayOfWeek = detectWeekday(cell.text);
      if (dayOfWeek !== null) columns.push({ col, dayOfWeek });
    });
    if (columns.length >= minColumns && (!best || columns.length > best.columns.length)) {
      best = { rowIndex, columns };
    }
  }
  return best;
}

// 学校作息内的合理时间（5:00-23:59）；用于排除标题里的日期（如“1.26”）被误认为时间
const isPlausiblePeriodTime = (minutes) => minutes >= 5 * 60 && minutes <= 23 * 60 + 59;

// 收集所有含时间信息的行 → 时间段
function collectPeriods(rows, skipRowIndex) {
  const periods = [];
  rows.forEach((row, rowIndex) => {
    if (rowIndex === skipRowIndex) return;
    const found = [];
    row.forEach((cell, col) => {
      collectTimes(cell.text).forEach((time) => {
        // 排除日期片段（如“2026.9.1”里的“9.1”），时间前面不应紧跟数字或小数点
        const previous = time.index > 0 ? cell.text[time.index - 1] : '';
        if (/[\d.]/.test(previous)) return;
        if (isPlausiblePeriodTime(time.minutes)) found.push({ col, ...time });
      });
    });
    if (!found.length) return;
    found.sort((a, b) => a.col - b.col || a.index - b.index);
    // 取最靠前的两个时间作为开始/结束；只有一个时结束时间稍后按下一行补齐
    const startMin = found[0].minutes;
    const endMin = found.length >= 2 ? found[1].minutes : null;
    const timeCols = new Set([found[0].col, ...(found.length >= 2 ? [found[1].col] : [])]);
    const textParts = [];
    row.forEach((cell, col) => {
      if (timeCols.has(col)) return;
      const text = cleanSubjectText(cell.text);
      if (!text) return;
      textParts.push(text);
    });
    periods.push({ rowIndex, row, startMin, endMin, text: textParts.join(' ').trim() });
  });
  periods.sort((a, b) => a.startMin - b.startMin || a.rowIndex - b.rowIndex);
  // 补全缺失的结束时间：取下一时间段的开始时间，否则 +45 分钟
  periods.forEach((period, index) => {
    if (period.endMin === null) {
      const next = periods[index + 1];
      period.endMin = next && next.startMin > period.startMin ? next.startMin : period.startMin + 45;
    }
  });
  return periods
    .filter((period) => period.endMin > period.startMin)
    .slice(0, 24);
}

// ===== 无显式时间的课表（节次表 / 图片）=====
// 课表截图中常常只有“星期表头 + 节次 + 科目”，没有分钟级时间。
// 这种情况下以“午休/中午”所在行作为上下午分界，按用户设置的
// “上午开始时间、下午开始时间、每节课时长、放学时间”推导每个时间段。
const DIVIDER_TEXT = /^(午休|中午|午间休息|午休时间|午餐|午饭)$/;
const NON_COURSE_TEXT = /^(午休|中午|午间休息|午休时间|午餐|午饭|午练|午间|眼保健操|课间操|大课间|升旗仪式)$/;
const SECTION_LABEL_TEXT = /^(早|晚|午)?(第)?([一二三四五六七八九十]|\d{1,2})(节|课)?$/;

const textWithoutSpaces = (text) => normalizeCell(text).replace(/\s+/g, '');
const isDividerText = (text) => DIVIDER_TEXT.test(textWithoutSpaces(text));
const isNonCourseText = (text) => NON_COURSE_TEXT.test(textWithoutSpaces(text));
const isSectionLabelText = (text) => /\d|[一二三四五六七八九十]/.test(text) && SECTION_LABEL_TEXT.test(textWithoutSpaces(text));

const medianOf = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

// 按时间字符串（08:00 / 8：00）解析为分钟；无效时返回 fallback
function parseClockText(value, fallback) {
  const match = /^(\d{1,2})\s*[:：]\s*(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return fallback;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return fallback;
  return hours * 60 + minutes;
}

// 导入设置：上午/下午开始时间、每节课时长、放学时间（用于反推课间）
function normalizeTimingOptions(options) {
  const source = options && typeof options === 'object' ? options : {};
  const duration = Number(source.duration);
  return {
    morningStart: parseClockText(source.morningStart, 8 * 60),
    afternoonStart: parseClockText(source.afternoonStart, 14 * 60),
    duration: Number.isFinite(duration) ? Math.min(120, Math.max(15, Math.round(duration))) : 45,
    endTime: parseClockText(source.endTime, null),
  };
}

// 把 OCR 行按垂直间距合并成“表格行”：同一单元格里的科目与教师两行会落到同一块。
// 表格（Excel/CSV）没有像素坐标时，一行就是一块。
function buildRowBlocks(rows) {
  const geometric = rows.some((row) => row.some((cell) => Number.isFinite(cell.y)));
  if (!geometric) {
    return rows
      .map((row, rowIndex) => ({ cells: row, rowIndex, y: null }))
      .filter((block) => block.cells.some((cell) => cell.text));
  }
  const heights = [];
  rows.forEach((row) => row.forEach((cell) => {
    if (Number.isFinite(cell.h) && cell.h > 0) heights.push(cell.h);
  }));
  const threshold = Math.max(18, medianOf(heights) * 2.1);
  const blocks = [];
  let current = null;
  rows.forEach((row, rowIndex) => {
    const ys = row.map((cell) => cell.y).filter(Number.isFinite);
    if (!ys.length) return;
    const y = ys.reduce((sum, value) => sum + value, 0) / ys.length;
    if (current && Math.abs(y - current.lastY) <= threshold) {
      current.cells.push(...row);
      current.lastY = y;
    } else {
      current = { cells: [...row], rowIndex, y, lastY: y };
      blocks.push(current);
    }
  });
  return blocks.filter((block) => block.cells.some((cell) => cell.text));
}

// 把一维像素坐标按间距聚类为列中心
function clusterCenters(values, tolerance) {
  const sorted = [...values].sort((a, b) => a - b);
  const clusters = [];
  sorted.forEach((value) => {
    const last = clusters[clusters.length - 1];
    if (last && value - last.max <= tolerance) {
      last.values.push(value);
      last.max = value;
    } else {
      clusters.push({ values: [value], max: value });
    }
  });
  return clusters.map((cluster) => cluster.values.reduce((sum, value) => sum + value, 0) / cluster.values.length);
}

function isTitleBlock(block) {
  const text = textWithoutSpaces(block.cells.map((cell) => cell.text).join(''));
  return /课表|课程表|学年|学期|班主任|年级|班级/.test(text);
}

function hasWeekdayCell(block) {
  return block.cells.some((cell) => detectWeekday(cell.text) !== null);
}

// OCR 表格的星期表头可能只识别到一两列：用识别到的星期做锚点，按列间距补全其余星期
function detectDayColumnsByGeometry(blocks, rows) {
  const cells = [];
  blocks.forEach((block) => block.cells.forEach((cell) => {
    const text = cleanSubjectText(cell.text);
    if (!text || !Number.isFinite(cell.center)) return;
    if (isNonCourseText(text) || isSectionLabelText(text)) return;
    cells.push({ text, center: cell.center });
  }));
  if (!cells.length) return [];
  const centers = clusterCenters(cells.map((cell) => cell.center), 50);
  if (!centers.length) return [];
  const spacings = [];
  for (let index = 1; index < centers.length; index += 1) spacings.push(centers[index] - centers[index - 1]);
  const spacing = medianOf(spacings) || 120;

  const weekdayCells = [];
  rows.forEach((row) => row.forEach((cell) => {
    const dayOfWeek = detectWeekday(cell.text);
    if (dayOfWeek !== null && Number.isFinite(cell.center)) weekdayCells.push({ center: cell.center, dayOfWeek });
  }));

  let anchor = null;
  let anchorDistance = Infinity;
  weekdayCells.forEach((weekday) => {
    let bestIndex = -1;
    let bestDistance = Infinity;
    centers.forEach((center, index) => {
      const distance = Math.abs(center - weekday.center);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    if (bestIndex >= 0 && bestDistance <= Math.max(70, spacing * 0.5) && bestDistance < anchorDistance) {
      anchor = { index: bestIndex, dayOfWeek: weekday.dayOfWeek };
      anchorDistance = bestDistance;
    }
  });
  if (!anchor) return [];
  return centers
    .map((center, index) => ({ center, dayOfWeek: anchor.dayOfWeek + (index - anchor.index) }))
    .filter((column) => column.dayOfWeek >= 0 && column.dayOfWeek <= 6);
}

// 按设置的开始时间/时长/放学时间推导每节课的起止
function buildSequenceTimes(count, dividerIndex, timing) {
  const morningCount = dividerIndex >= 0 ? dividerIndex : count;
  const afternoonCount = count - morningCount;
  let breakMin = 10;
  // 有放学时间时，用“下午最后一节的下课时间”反推课间长度；不合理则退回 10 分钟
  if (timing.endTime !== null && afternoonCount > 1) {
    const computed = (timing.endTime - (timing.afternoonStart + afternoonCount * timing.duration)) / (afternoonCount - 1);
    const rounded = Math.round(computed);
    // 课间一般 5~30 分钟；放学时间不合理时忽略，按 10 分钟课间处理
    if (rounded >= 5 && rounded <= 30) breakMin = rounded;
  }
  const times = [];
  for (let index = 0; index < count; index += 1) {
    const start = index < morningCount
      ? timing.morningStart + index * (timing.duration + breakMin)
      : timing.afternoonStart + (index - morningCount) * (timing.duration + breakMin);
    times.push({ start, end: start + timing.duration });
  }
  return { times, breakMin, morningCount, afternoonCount };
}

// 节次表 → 课表结构（无显式时间时）
function parseSequenceRows(rows, header, timetableName, options) {
  // 图片 OCR 可能只识别到一两列星期：至少 1 列即可作为列锚点
  const dayHeader = header || findWeekdayHeader(rows, 1);
  const blocks = buildRowBlocks(rows)
    .filter((block) => !(dayHeader && block.rowIndex === dayHeader.rowIndex))
    .filter((block) => !hasWeekdayCell(block))
    .filter((block) => !isTitleBlock(block));
  if (!blocks.length) {
    throw new Error('未识别到课程内容：请确认图片/表格中包含“午休/中午”分界和课程');
  }
  const geometric = blocks.some((block) => block.cells.some((cell) => Number.isFinite(cell.center)));
  let columns = [];
  if (geometric) {
    columns = detectDayColumnsByGeometry(blocks, rows);
  } else if (dayHeader) {
    columns = dayHeader.columns
      .map((column) => ({ col: column.col, dayOfWeek: column.dayOfWeek, center: null }))
      .sort((a, b) => a.col - b.col);
  }
  if (!columns.length) {
    throw new Error('未识别到星期表头：无法确定每天对应的课程列');
  }

  const spacing = columns.length > 1
    ? medianOf(columns.slice(1).map((column, index) => (column.center ?? 0) - (columns[index].center ?? 0)))
    : 120;
  const tolerance = Math.max(60, (spacing || 120) * 0.5);

  const periods = [];
  let dividerIndex = -1;
  blocks.forEach((block) => {
    if (block.cells.some((cell) => isDividerText(cell.text))) {
      if (dividerIndex < 0) dividerIndex = periods.length;
      return;
    }
    const perDay = new Array(columns.length).fill(null);
    if (geometric) {
      block.cells.forEach((cell) => {
        const text = cleanSubjectText(cell.text);
        if (!text || !Number.isFinite(cell.center)) return;
        if (isNonCourseText(text) || isSectionLabelText(text)) return;
        let bestIndex = -1;
        let bestDistance = Infinity;
        columns.forEach((column, index) => {
          const distance = Math.abs(cell.center - column.center);
          if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = index;
          }
        });
        if (bestIndex < 0 || bestDistance > tolerance) return;
        const y = Number.isFinite(cell.y) ? cell.y : 0;
        // 同一列可能同时识别出科目和教师：保留位置更靠上的科目行
        if (!perDay[bestIndex] || y < perDay[bestIndex].y) perDay[bestIndex] = { text, y };
      });
    } else {
      columns.forEach((column, index) => {
        const cell = block.cells[column.col];
        const text = cleanSubjectText(cell ? cell.text : '');
        if (text && !isNonCourseText(text)) perDay[index] = { text, y: 0 };
      });
    }
    if (!perDay.some(Boolean)) return;
    periods.push(perDay.map((item) => (item ? item.text : '')));
  });
  if (!periods.length) {
    throw new Error('未识别到课程内容：请确认图片/表格中包含“午休/中午”分界和课程');
  }

  const timing = normalizeTimingOptions(options);
  const { times, morningCount, afternoonCount } = buildSequenceTimes(periods.length, dividerIndex, timing);
  const group = {};
  times.forEach((time, index) => {
    const key = `${minutesToText(time.start)}-${minutesToText(time.end)}`;
    group[key] = index;
  });

  const subjects = [];
  const days = [];
  columns.forEach((column, columnIndex) => {
    const classList = periods.map((perDay) => perDay[columnIndex] || '');
    while (classList.length > 1 && classList[classList.length - 1] === '') classList.pop();
    if (!classList.some(Boolean)) return;
    classList.forEach((text) => {
      if (text && !subjects.includes(text)) subjects.push(text);
    });
    const weekday = WEEKDAYS.find((item) => item.dayOfWeek === column.dayOfWeek);
    if (!weekday) return;
    days.push({ dayOfWeek: weekday.dayOfWeek, name: weekday.name, en: weekday.en, classList });
  });
  if (!days.length) {
    throw new Error('识别到星期表头，但各天均没有课程内容');
  }
  const dailySchedule = [0, 0, 0, 0, 0, 0, 0];
  for (let day = 0; day < 7; day += 1) {
    const index = days.findIndex((item) => item.dayOfWeek === day);
    dailySchedule[day] = index >= 0 ? index : 0;
  }
  const name = String(timetableName || '').trim() || '导入课表';
  const dividerNote = dividerIndex >= 0 ? `，以“午休/中午”分界` : '';
  return {
    mode: 'grid',
    timetableName: name,
    group,
    days,
    dailySchedule,
    subjects,
    summary: `未识别到分钟时间，已按 ${minutesToText(timing.morningStart)} / ${minutesToText(timing.afternoonStart)} 开始、每节 ${timing.duration} 分钟推导：共 ${periods.length} 节（上午 ${morningCount} 节 / 下午 ${afternoonCount} 节）${dividerNote}`,
  };
}

// 表格行（字符串或 {text, x, w} 单元格）→ 课表结构
function parseTableRows(rawRows, timetableName, options) {
  const rows = (Array.isArray(rawRows) ? rawRows : [])
    .map((row) => (Array.isArray(row) ? row : []).map(toCell));
  if (!rows.some((row) => row.some((cell) => cell.text))) {
    throw new Error('表格内容为空');
  }
  const header = findWeekdayHeader(rows);
  const periods = collectPeriods(rows, header ? header.rowIndex : -1);
  const name = String(timetableName || '').trim() || '导入课表';
  if (!periods.length) {
    // 没有分钟级时间（如 Excel 课表截图）：按节次 + 午休分界推导时间段
    return parseSequenceRows(rows, header, name, options);
  }

  const group = {};
  let classIndex = 0;
  periods.forEach((period) => {
    const key = `${minutesToText(period.startMin)}-${minutesToText(period.endMin)}`;
    if (Object.prototype.hasOwnProperty.call(group, key)) return;
    group[key] = classIndex;
    classIndex += 1;
  });

  const subjects = [];
  const collectSubject = (text) => {
    if (text && !subjects.includes(text)) subjects.push(text);
  };

  if (header) {
    // 多日模式：星期表头 → 每天一份课表
    const headerCells = rows[header.rowIndex];
    const headerColumns = header.columns.map((column) => ({
      col: column.col,
      dayOfWeek: column.dayOfWeek,
      center: headerCells[column.col] && Number.isFinite(headerCells[column.col].center)
        ? headerCells[column.col].center
        : null,
    }));
    // OCR 表格的列切分不稳定：所有表头与数据单元格都有像素坐标时，
    // 按“单元格中心就近匹配表头中心”分配列，避免逐行切列造成的错位
    const useGeometry = headerColumns.every((column) => column.center !== null);
    let tolerance = 0;
    if (useGeometry) {
      const centers = headerColumns.map((column) => column.center).sort((a, b) => a - b);
      const spacings = [];
      for (let i = 1; i < centers.length; i += 1) spacings.push(centers[i] - centers[i - 1]);
      const sortedSpacings = spacings.sort((a, b) => a - b);
      const medianSpacing = sortedSpacings.length ? sortedSpacings[Math.floor(sortedSpacings.length / 2)] : 120;
      tolerance = Math.max(60, medianSpacing * 0.45);
    }
    const classLists = headerColumns.map(() => []);
    periods.forEach((period) => {
      const perDay = new Array(headerColumns.length).fill('');
      if (useGeometry) {
        const usable = [];
        period.row.forEach((cell) => {
          const text = cleanSubjectText(cell.text);
          if (!text || !Number.isFinite(cell.center)) return;
          usable.push({ text, center: cell.center });
        });
        const pairs = [];
        usable.forEach((cell, cellIndex) => {
          headerColumns.forEach((column, dayIndex) => {
            pairs.push({ cellIndex, dayIndex, distance: Math.abs(cell.center - column.center) });
          });
        });
        pairs.sort((a, b) => a.distance - b.distance);
        const usedCells = new Set();
        pairs.forEach((pair) => {
          if (usedCells.has(pair.cellIndex) || perDay[pair.dayIndex] || pair.distance > tolerance) return;
          usedCells.add(pair.cellIndex);
          perDay[pair.dayIndex] = usable[pair.cellIndex].text;
        });
      } else {
        headerColumns.forEach((column, dayIndex) => {
          const cell = period.row[column.col];
          perDay[dayIndex] = cleanSubjectText(cell ? cell.text : '');
        });
      }
      perDay.forEach((text, dayIndex) => classLists[dayIndex].push(text));
    });
    const days = [];
    headerColumns.forEach((column, dayIndex) => {
      const classList = classLists[dayIndex];
      while (classList.length > 1 && classList[classList.length - 1] === '') classList.pop();
      classList.forEach(collectSubject);
      if (!classList.some((item) => item !== '')) return;
      const weekday = WEEKDAYS.find((item) => item.dayOfWeek === column.dayOfWeek)
        || { name: `星期${column.dayOfWeek}`, en: '' };
      days.push({
        dayOfWeek: column.dayOfWeek,
        name: weekday.name,
        en: weekday.en,
        classList: classList.length ? classList : [''],
      });
    });
    if (!days.length) {
      throw new Error('识别到星期表头，但各天均没有课程内容');
    }
    // 星期（0=周日）→ days 下标；表中没有的星期默认使用第一个导入日
    const dailySchedule = [0, 0, 0, 0, 0, 0, 0];
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
      const index = days.findIndex((day) => day.dayOfWeek === dayOfWeek);
      dailySchedule[dayOfWeek] = index >= 0 ? index : 0;
    }
    return {
      mode: 'grid',
      timetableName: name,
      group,
      days,
      dailySchedule,
      subjects,
      summary: `识别到 ${Object.keys(group).length} 个时间段、${days.length} 天课程`,
    };
  }

  // 单列模式：时间 + 科目两列（或仅时间）
  const classList = periods.map((period) => period.text);
  classList.forEach(collectSubject);
  return {
    mode: 'single',
    timetableName: name,
    group,
    days: [{
      dayOfWeek: null,
      name,
      en: 'IMPORT',
      classList: classList.length ? classList : [''],
    }],
    dailySchedule: null,
    subjects,
    summary: `识别到 ${Object.keys(group).length} 个时间段（未识别到星期表头，已作为单个课表导入）`,
  };
}

// CSV / Excel 文件 → 课表结构（逐个工作表尝试，取第一个能解析出时间段的）
function parseTableFile(filePath, options) {
  const ext = path.extname(filePath).toLowerCase();
  let workbook;
  if (ext === '.csv') {
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    workbook = XLSX.read(text, { type: 'string', raw: false });
  } else {
    workbook = XLSX.read(fs.readFileSync(filePath), { type: 'buffer' });
  }
  const baseName = path.basename(filePath, ext);
  let lastError = null;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
    try {
      return parseTableRows(rows, sheetName || baseName, options);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('表格中没有可解析的内容');
}

// ===== 图片 OCR =====
function runOcr(imagePath) {
  return new Promise((resolve, reject) => {
    const script = path.join(__dirname, 'scripts', 'ocr-image.ps1');
    if (!fs.existsSync(script)) {
      reject(new Error('缺少 OCR 脚本：scripts/ocr-image.ps1'));
      return;
    }
    execFile('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', script,
      '-ImagePath', imagePath,
    ], { windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 90000 }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr || error.message || '').trim();
        if (/OCR_ENGINE_UNAVAILABLE/.test(detail)) {
          reject(new Error('系统 OCR 引擎不可用：请在“设置 → 时间和语言 → 语言”中为中文或英文安装基本语言包（含 OCR 组件）'));
        } else {
          reject(new Error(`OCR 识别失败：${detail.split('\n').filter(Boolean).slice(-2).join(' ') || '未知错误'}`));
        }
        return;
      }
      const text = String(stdout || '').replace(/^\uFEFF/, '').trim();
      if (!text) {
        resolve([]);
        return;
      }
      try {
        const data = JSON.parse(text);
        resolve(Array.isArray(data) ? data : [data]);
      } catch (parseError) {
        reject(new Error('OCR 结果解析失败'));
      }
    });
  });
}

// OCR 词 → 表格行：先按 y 中心聚类成行，再按 x 间隙切分成单元格（保留像素坐标供列对齐）
function ocrLinesToRows(lines) {
  const words = [];
  (Array.isArray(lines) ? lines : []).forEach((line) => {
    (Array.isArray(line && line.words) ? line.words : []).forEach((word) => {
      const text = String(word.text || '').trim();
      if (!text) return;
      words.push({
        text,
        x: Number(word.x) || 0,
        y: Number(word.y) || 0,
        w: Number(word.w) || 0,
        h: Number(word.h) || 0,
      });
    });
  });
  if (!words.length) return [];
  const heights = words.map((word) => word.h).filter((height) => height > 0).sort((a, b) => a - b);
  const medianH = heights.length ? heights[Math.floor(heights.length / 2)] : 12;
  const sorted = [...words].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
  const rows = [];
  let current = null;
  sorted.forEach((word) => {
    const center = word.y + word.h / 2;
    if (current && Math.abs(center - current.center) <= Math.max(6, medianH * 0.6)) {
      current.center = (current.center * current.words.length + center) / (current.words.length + 1);
      current.words.push(word);
    } else {
      current = { center, words: [word] };
      rows.push(current);
    }
  });
  const gapThreshold = Math.max(16, medianH * 1.4);
  const isCjk = (char) => /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/.test(char);
  return rows.map((row) => {
    const sortedWords = [...row.words].sort((a, b) => a.x - b.x);
    const cells = [];
    let cell = null;
    let prevRight = null;
    sortedWords.forEach((word) => {
      if (prevRight !== null && word.x - prevRight > gapThreshold) {
        cells.push(cell);
        cell = null;
      }
      if (!cell) {
        cell = { text: word.text, x: word.x, w: word.w, center: 0, y: row.center, h: medianH };
      } else {
        if (!isCjk(cell.text.slice(-1)) && !isCjk(word.text.slice(0, 1))) cell.text += ' ';
        cell.text += word.text;
        cell.w = (word.x + word.w) - cell.x;
      }
      cell.center = cell.x + cell.w / 2;
      prevRight = word.x + word.w;
    });
    if (cell) cells.push(cell);
    return cells;
  });
}

// 图片文件 → 课表结构
async function parseImageFile(imagePath, options) {
  const lines = await runOcr(imagePath);
  if (!lines.length) {
    throw new Error('未在图片中识别到文字，请更换更清晰的图片');
  }
  const rows = ocrLinesToRows(lines);
  const baseName = path.basename(imagePath, path.extname(imagePath));
  return parseTableRows(rows, baseName, options);
}

// ===== 外部课表软件导入 =====
// 支持 ClassIsland 1.x / 2.x 档案（TimeLayouts + ClassPlans + Subjects）
// 与 Class Widgets 1.x / 2.x 课表文件（timeline+part+schedule / days+entries）
function readJsonFile(filePath) {
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error('配置文件不是有效的 JSON');
  }
}

// 支持 "08:00:00"、ISO 日期时间与 "08:00"
function parseClockFromAny(value) {
  const match = /(\d{1,2}):(\d{2})/.exec(String(value ?? ''));
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

const rangeKeyOf = (start, end) => `${minutesToText(start)}-${minutesToText(end)}`;

// 兼容 PascalCase（ClassIsland 1.x）与 camelCase（部分 2.x 导出）字段
const pickField = (object, ...keys) => {
  if (!object || typeof object !== 'object') return undefined;
  for (const key of keys) {
    if (object[key] !== undefined && object[key] !== null) return object[key];
  }
  return undefined;
};

// dayEntries: [{ dayOfWeek, entries: [{ start, end, subject }] }]
// 各天时间可能不同：取所有时间段的并集作为时间表，某天没有该时间段时留空
function buildParsedFromDayEntries(dayEntries, timetableName, summaryPrefix) {
  const slotMap = new Map();
  dayEntries.forEach((day) => day.entries.forEach((entry) => {
    const key = rangeKeyOf(entry.start, entry.end);
    if (!slotMap.has(key)) slotMap.set(key, { start: entry.start, end: entry.end });
  }));
  const slots = [...slotMap.entries()].sort((a, b) => a[1].start - b[1].start || a[1].end - b[1].end);
  if (!slots.length) throw new Error('配置文件中没有可导入的课程');
  const keys = slots.map(([key]) => key);
  const group = {};
  keys.forEach((key, index) => { group[key] = index; });

  const days = [];
  const subjects = [];
  [1, 2, 3, 4, 5, 6, 0].forEach((dayOfWeek) => {
    const source = dayEntries.find((day) => day.dayOfWeek === dayOfWeek);
    if (!source) return;
    const subjectMap = new Map(source.entries.map((entry) => [rangeKeyOf(entry.start, entry.end), entry.subject]));
    const classList = keys.map((key) => subjectMap.get(key) || '');
    while (classList.length > 1 && classList[classList.length - 1] === '') classList.pop();
    if (!classList.some(Boolean)) return;
    classList.forEach((text) => {
      if (text && !subjects.includes(text)) subjects.push(text);
    });
    const weekday = WEEKDAYS.find((item) => item.dayOfWeek === dayOfWeek);
    days.push({ dayOfWeek, name: weekday.name, en: weekday.en, classList });
  });
  if (!days.length) throw new Error('配置文件中没有可导入的课程');

  const dailySchedule = [0, 0, 0, 0, 0, 0, 0];
  for (let day = 0; day < 7; day += 1) {
    const index = days.findIndex((item) => item.dayOfWeek === day);
    dailySchedule[day] = index >= 0 ? index : 0;
  }
  return {
    mode: 'grid',
    timetableName: String(timetableName || '').trim() || '导入课表',
    group,
    days,
    dailySchedule,
    subjects,
    summary: `${summaryPrefix}：${days.length} 天、${keys.length} 个时间段`,
  };
}

// ClassIsland 的 TimeRule.WeekDay：0=周日，1~6=周一到周六
function resolveClassIslandWeekday(plan) {
  const rule = pickField(plan, 'TimeRule', 'timeRule');
  const rawWeekday = pickField(rule, 'WeekDay', 'weekDay');
  if (rawWeekday !== undefined) {
    const value = Number(rawWeekday);
    if (Number.isInteger(value) && value >= 0 && value <= 6) return value;
  }
  return detectWeekday(pickField(plan, 'Name', 'name'));
}

// 提取时间表中的“上课”条目（TimeType=0）。保留原始顺序，
// 以便与 ClassPlan.Classes 一一对齐（ClassIsland 的 Classes 按上课条目顺序排列）。
function extractClassIslandClassSlots(layout) {
  const layouts = pickField(layout, 'Layouts', 'layouts');
  if (!Array.isArray(layouts)) return null;
  const slots = [];
  layouts.forEach((item) => {
    if (!item || Number(pickField(item, 'TimeType', 'timeType')) !== 0) return;
    slots.push({
      start: parseClockFromAny(pickField(item, 'StartTime', 'startTime', 'StartSecond', 'startSecond')),
      end: parseClockFromAny(pickField(item, 'EndTime', 'endTime', 'EndSecond', 'endSecond')),
    });
  });
  return slots;
}

// 把一套上课条目转成时间表分组：key 为 "HH:MM-HH:MM"，value 为该课在 classList 中的下标
function buildClassIslandGroup(slots) {
  const group = {};
  slots.forEach((slot, index) => {
    if (slot.start === null || slot.end === null || slot.end <= slot.start) return;
    group[rangeKeyOf(slot.start, slot.end)] = index;
  });
  return group;
}

// ClassIsland 1.x / 2.x 档案
// 档案中可能存在多个同名时间表（如周一~周五、周六、周日各一份“新时间表”）。
// 这里把全部时间表都独立保留，让每天的课表引用各自使用的时间表，
// 避免把不同时间表的时间段合并成一份导致时间与源文件不一致。
function parseClassIslandProfile(filePath) {
  const data = readJsonFile(filePath);
  const rawProfile = data && typeof data === 'object' ? pickField(data, 'Profile', 'profile') : undefined;
  const profile = rawProfile && typeof rawProfile === 'object' ? rawProfile : data;
  const timeLayouts = pickField(profile, 'TimeLayouts', 'timeLayouts');
  const classPlans = pickField(profile, 'ClassPlans', 'classPlans');
  if (!profile || typeof profile !== 'object'
    || !timeLayouts || typeof timeLayouts !== 'object'
    || !classPlans || typeof classPlans !== 'object') {
    throw new Error('不是有效的 ClassIsland 档案：缺少 TimeLayouts 或 ClassPlans');
  }
  const subjectTable = pickField(profile, 'Subjects', 'subjects') || {};

  // 科目键沿用应用现有约定：Initial 作为键、Name 作为显示名；
  // 教师名非空时并入键与显示名，区分同一科目的不同教师
  const subjectNames = {};
  const subjectKeyOf = (id) => {
    const subject = subjectTable[String(id)];
    if (!subject || typeof subject !== 'object') return '';
    const name = String(pickField(subject, 'Name', 'name') || '').trim();
    const initial = String(pickField(subject, 'Initial', 'initial') || '').trim();
    const teacher = String(pickField(subject, 'TeacherName', 'teacherName') || '').trim();
    const base = initial || name;
    if (!base) return '';
    const key = teacher ? `${base}@${teacher}` : base;
    subjectNames[key] = teacher ? `${name || base}（${teacher}）` : (name || base);
    return key;
  };

  // 1) 加载全部时间表（每份时间表保留自己的时间段）
  const timetables = [];
  const timetableIndexById = new Map();
  Object.entries(timeLayouts).forEach(([layoutId, layout]) => {
    if (!layout || typeof layout !== 'object') return;
    const slots = extractClassIslandClassSlots(layout);
    if (!slots || !slots.length) return;
    const group = buildClassIslandGroup(slots);
    if (!Object.keys(group).length) return;
    timetableIndexById.set(String(layoutId), timetables.length);
    timetables.push({
      name: String(pickField(layout, 'Name', 'name') || '').trim() || '时间表',
      slots,
      group,
    });
  });
  if (!timetables.length) throw new Error('ClassIsland 档案中没有可导入的时间表');

  // 2) 收集每天的课表；同一天的单/双周等多份课表按轮换周次合并
  const byDay = new Map();
  let inferredWeekday = false;
  Object.values(classPlans).forEach((plan, planIndex) => {
    if (!plan || typeof plan !== 'object') return;
    const layoutId = String(pickField(plan, 'TimeLayoutId', 'timeLayoutId') ?? '');
    const timetableIndex = timetableIndexById.get(layoutId);
    if (timetableIndex === undefined) return;
    let dayOfWeek = resolveClassIslandWeekday(plan);
    if (dayOfWeek === null) {
      dayOfWeek = planIndex < 6 ? planIndex + 1 : 0;
      inferredWeekday = true;
    }
    const classes = pickField(plan, 'Classes', 'classes');
    const classList = Array.isArray(classes) ? classes : [];
    const timetable = timetables[timetableIndex];
    const subjects = timetable.slots.map((slot, index) => {
      if (slot.start === null || slot.end === null || slot.end <= slot.start) return '';
      const info = classList[index];
      const enabled = pickField(info, 'IsEnabled', 'isEnabled');
      if (enabled === false) return '';
      return subjectKeyOf(pickField(info, 'SubjectId', 'subjectId'));
    });
    if (!subjects.some(Boolean)) return;
    const rule = pickField(plan, 'TimeRule', 'timeRule');
    const rawDiv = Number(pickField(rule, 'WeekCountDiv', 'weekCountDiv') ?? 0);
    const rawTotal = Number(pickField(rule, 'WeekCountDivTotal', 'weekCountDivTotal') ?? 1);
    if (!byDay.has(dayOfWeek)) byDay.set(dayOfWeek, []);
    byDay.get(dayOfWeek).push({
      timetableIndex,
      subjects,
      div: Number.isInteger(rawDiv) && rawDiv > 0 ? rawDiv : 0,
      total: Number.isInteger(rawTotal) && rawTotal > 0 ? rawTotal : 1,
    });
  });

  // 3) 每天按所用时间表生成对齐的 classList
  const days = [];
  const dailySchedule = [0, 0, 0, 0, 0, 0, 0];
  let rotationMerged = false;
  let layoutConflict = false;
  [1, 2, 3, 4, 5, 6, 0].forEach((dayOfWeek) => {
    const plans = byDay.get(dayOfWeek);
    if (!plans || !plans.length) return;
    const sameLayoutPlans = (timetableIndex) => plans.filter((plan) => plan.timetableIndex === timetableIndex);
    // 同一天若使用不同时间表，应用只能用一份时间表承载，取优先级最高的一份
    const basePlan = plans.find((plan) => plan.div === 0)
      || plans.find((plan) => plan.div === 1)
      || plans[0];
    const timetableIndex = basePlan.timetableIndex;
    const plansOfLayout = sameLayoutPlans(timetableIndex);
    const cycle = Math.max(1, ...plansOfLayout.map((plan) => plan.total));
    const hasRotation = cycle > 1 && plansOfLayout.some((plan) => plan.div > 0);
    if (plans.some((plan) => plan.timetableIndex !== timetableIndex)) layoutConflict = true;
    const allPlan = plansOfLayout.find((plan) => plan.div === 0);

    const classList = [];
    timetables[timetableIndex].slots.forEach((slot, index) => {
      if (!hasRotation) {
        classList.push(basePlan.subjects[index]);
        return;
      }
      const variants = [];
      for (let position = 0; position < cycle; position += 1) {
        const divPlan = plansOfLayout.find((plan) => plan.div === position + 1);
        variants.push(divPlan ? divPlan.subjects[index] : (allPlan ? allPlan.subjects[index] : ''));
      }
      if (variants.every((value) => value === variants[0])) classList.push(variants[0]);
      else {
        classList.push(variants);
        rotationMerged = true;
      }
    });
    const isEmpty = (value) => (Array.isArray(value) ? !value.some(Boolean) : !value);
    while (classList.length > 1 && isEmpty(classList[classList.length - 1])) classList.pop();
    if (!classList.some((value) => !isEmpty(value))) return;
    const weekday = WEEKDAYS.find((item) => item.dayOfWeek === dayOfWeek);
    days.push({ dayOfWeek, name: weekday.name, en: weekday.en, classList, timetableIndex });
    dailySchedule[dayOfWeek] = days.length - 1;
  });

  if (!days.length) throw new Error('ClassIsland 档案中没有找到可导入的课表');

  // 汇总实际使用到的科目键（保持出现顺序）
  const subjectKeys = [];
  days.forEach((day) => day.classList.forEach((item) => {
    (Array.isArray(item) ? item : [item]).forEach((key) => {
      if (key && !subjectKeys.includes(key)) subjectKeys.push(key);
    });
  }));

  const parsed = {
    mode: 'grid',
    timetables: timetables.map((item) => ({ name: item.name, group: item.group })),
    days,
    dailySchedule,
    subjects: subjectKeys,
    subjectNames,
    summary: `已从 ClassIsland 档案导入：${days.length} 天、${timetables.length} 个时间表`,
  };
  if (inferredWeekday) parsed.summary += '（课表未标注星期，已按顺序分配）';
  if (layoutConflict) parsed.summary += '（部分日期存在多个不同时间表，已使用优先级最高的一份）';
  if (rotationMerged) parsed.summary += '（单双周课表已合并为轮换）';
  return parsed;
}

// Class Widgets 2.x：{ meta, subjects, days: [{ dayOfWeek, date, weeks, entries: [...] }] }
function parseClassWidgets2(data) {
  const subjectTable = new Map(
    (Array.isArray(data.subjects) ? data.subjects : []).map((subject) => [String(subject.id), String(subject.name || '').trim()]),
  );
  const byDay = new Map();
  (Array.isArray(data.days) ? data.days : []).forEach((day) => {
    if (!day || !Array.isArray(day.entries)) return;
    const daysOfWeek = [];
    const rawDays = Array.isArray(day.dayOfWeek) ? day.dayOfWeek : [day.dayOfWeek];
    rawDays.forEach((value) => {
      const num = Number(value);
      if (Number.isInteger(num) && num >= 1 && num <= 7) daysOfWeek.push(num === 7 ? 0 : num);
      else if (Number.isInteger(num) && num === 0) daysOfWeek.push(0);
    });
    if (!daysOfWeek.length && day.date) {
      const date = new Date(day.date);
      if (!Number.isNaN(date.getTime())) daysOfWeek.push(date.getDay());
    }
    if (!daysOfWeek.length) return;
    const entries = day.entries
      .filter((entry) => entry && String(entry.type) === 'class')
      .map((entry) => ({
        start: parseClockFromAny(entry.startTime),
        end: parseClockFromAny(entry.endTime),
        subject: String(entry.title || subjectTable.get(String(entry.subjectId)) || '').trim(),
      }))
      .filter((entry) => entry.start !== null && entry.end !== null && entry.end > entry.start)
      .sort((a, b) => a.start - b.start);
    if (!entries.length) return;
    const rank = day.weeks === undefined || day.weeks === null || day.weeks === 'all' ? 0 : 1;
    daysOfWeek.forEach((dayOfWeek) => {
      const existing = byDay.get(dayOfWeek);
      if (!existing || rank < existing.rank) byDay.set(dayOfWeek, { rank, entries });
    });
  });
  const dayEntries = [...byDay.entries()].map(([dayOfWeek, value]) => ({ dayOfWeek, entries: value.entries }));
  if (!dayEntries.length) throw new Error('Class Widgets 2 文件中没有找到可导入的课程');
  return buildParsedFromDayEntries(dayEntries, 'Class Widgets 2', '已从 Class Widgets 2 导入');
}

// Class Widgets 1.x：{ part, part_name, timeline, schedule }；schedule 的 0=周一 … 6=周日
function parseClassWidgets1(data) {
  const part = data.part && typeof data.part === 'object' ? data.part : {};
  const partName = data.part_name && typeof data.part_name === 'object' ? data.part_name : {};
  const slots = Object.entries(part).map(([id, value]) => {
    if (!Array.isArray(value) || value.length < 3) return null;
    const hours = Number(value[0]);
    const minutes = Number(value[1]);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
    return { id, start: hours * 60 + minutes, type: String(value[2]), name: String(partName[id] || '').trim() };
  }).filter(Boolean).sort((a, b) => a.start - b.start);
  const classSlots = slots.filter((slot) => slot.type !== 'break');
  if (!classSlots.length) {
    throw new Error('Class Widgets 1 文件中没有找到课程时间段（part 为空）');
  }
  classSlots.forEach((slot) => {
    const next = slots[slots.indexOf(slot) + 1];
    slot.end = next && next.start > slot.start ? next.start : slot.start + 45;
  });
  const schedule = data.schedule && typeof data.schedule === 'object' ? data.schedule : null;
  if (!schedule) throw new Error('Class Widgets 1 文件中缺少 schedule 课表数据');

  const dayEntries = [];
  for (let cwDay = 0; cwDay < 7; cwDay += 1) {
    const names = Array.isArray(schedule[String(cwDay)]) ? schedule[String(cwDay)] : [];
    const entries = classSlots.map((slot, index) => ({
      start: slot.start,
      end: slot.end,
      subject: String(names[index] ?? '').trim(),
    }));
    if (!entries.some((entry) => entry.subject)) continue;
    dayEntries.push({ dayOfWeek: cwDay === 6 ? 0 : cwDay + 1, entries });
  }
  if (!dayEntries.length) throw new Error('Class Widgets 1 文件中没有找到可导入的课程');
  return buildParsedFromDayEntries(dayEntries, 'Class Widgets 1', '已从 Class Widgets 1 导入');
}

function parseClassWidgetsProfile(filePath) {
  const data = readJsonFile(filePath);
  if (data && data.meta && Array.isArray(data.days)) return parseClassWidgets2(data);
  if (data && data.schedule && data.timeline) return parseClassWidgets1(data);
  throw new Error('不是有效的 Class Widgets 文件：无法识别版本');
}

module.exports = {
  parseTableFile,
  parseImageFile,
  parseTableRows,
  parseClassIslandProfile,
  parseClassWidgetsProfile,
  ocrLinesToRows,
  minutesToText,
};