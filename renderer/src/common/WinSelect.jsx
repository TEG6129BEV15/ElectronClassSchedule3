import { Children, isValidElement } from 'react';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';

const { Dropdown, Option, OptionGroup } = fluentComponents;

const useStyles = makeStyles({
  root: {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
  },
  // 选项很多时（如系统字体列表）限制高度并在浮层内滚动。
  // Fluent 会按可用空间给 listbox 写内联 max-height（可能接近整窗高），
  // 这里用 !important 压回设计高度，滚动发生在浮层内部。
  listbox: {
    maxHeight: `calc(${tokens.spacingVerticalXXXL} * 12) !important`,
    '&.fui-Listbox.fui-Listbox': {
      overflowY: 'auto',
    },
    overscrollBehavior: 'contain',
  },
});

// 以 Fluent 原生 <select> 的用法（value / onChange(event) / <option> 子节点）
// 封装成 Fluent Dropdown，外观完全交给 WinUI 主题包，不再叠加自定义 CSS。
// 额外支持 <optgroup>：外观页的字体列表分成“软件 font 文件夹 / 系统已安装字体”两组。

function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf(node.props.children);
  return '';
}

function optionValueOf(option) {
  return option.props.value !== undefined ? String(option.props.value) : textOf(option.props.children);
}

// 收集直接子级 <option> 与 <optgroup> 里的 <option>（保持原有顺序）
function collectOptions(children) {
  const plain = [];
  const groups = [];
  Children.toArray(children).forEach((child) => {
    if (!isValidElement(child)) return;
    if (child.type === 'option') {
      plain.push(child);
      return;
    }
    if (child.type === 'optgroup') {
      const options = Children.toArray(child.props.children)
        .filter((item) => isValidElement(item) && item.type === 'option');
      if (options.length) groups.push({ label: child.props.label || '', options });
    }
  });
  return { plain, groups };
}

export default function Select({ id, value, onChange, children, className, ...rest }) {
  const styles = useStyles();
  const { plain, groups } = collectOptions(children);
  const allOptions = [...plain, ...groups.reduce((list, group) => list.concat(group.options), [])];
  const currentValue = value === undefined || value === null ? '' : String(value);
  const current = allOptions.find((option) => optionValueOf(option) === currentValue);

  // 兼容两种既有写法：onChange(event) 取 event.target.value，或 onChange(event, data) 取 data.value
  const handleOptionSelect = (_event, data) => {
    const next = data.optionValue ?? '';
    onChange?.(
      { target: { value: next }, currentTarget: { value: next } },
      { value: next }
    );
  };

  const renderOption = (option, index) => (
    <Option
      key={option.key ?? `${optionValueOf(option)}-${index}`}
      value={optionValueOf(option)}
      disabled={option.props.disabled}
    >
      {option.props.children}
    </Option>
  );

  return (
    <Dropdown
      {...rest}
      className={mergeClasses(styles.root, className)}
      listbox={{ className: styles.listbox }}
      button={id ? { id } : undefined}
      value={current ? textOf(current.props.children) : ''}
      selectedOptions={current ? [currentValue] : []}
      onOptionSelect={handleOptionSelect}
    >
      {plain.map((option, index) => renderOption(option, index))}
      {groups.map((group, groupIndex) => (
        <OptionGroup key={`${group.label}-${groupIndex}`} label={group.label}>
          {group.options.map((option, index) => renderOption(option, index))}
        </OptionGroup>
      ))}
    </Dropdown>
  );
}
