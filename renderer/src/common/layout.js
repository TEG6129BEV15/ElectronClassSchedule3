import { tokens } from '@fluentui/react-components';

// Win11 标题栏高度 48px（32 + 16）。所有窗口共用同一定义，
// 避免各页面样式各写一份 40px 常量导致标题栏与内容区错位。
export const TITLEBAR_HEIGHT = `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalL})`;
