import { useEffect, useState } from 'react';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';

// 视图转场：进入 = 250ms 淡入 + 12px 上移（减速曲线）；
// 退出 = 167ms 淡出 + 8px 上移（加速曲线），退出结束才 display:none。
// 所有页面常驻挂载，切换只改变 phase，因此页面内状态（表单草稿、滚动位置）不会丢失。
// Win11 动效档位：进入 250ms、退出 167ms，均使用非线性缓动。
const useStyles = makeStyles({
  frame: {
    transitionProperty: 'opacity, transform',
    transitionDuration: '250ms',
    transitionTimingFunction: tokens.curveDecelerateMid,
  },
  off: {
    display: 'none',
  },
  entering: {
    opacity: 0,
    transform: `translateY(${tokens.spacingVerticalM})`,
  },
  active: {
    opacity: 1,
    transform: 'translateY(0)',
  },
  leaving: {
    opacity: 0,
    transform: `translateY(calc(-1 * ${tokens.spacingVerticalS}))`,
    pointerEvents: 'none',
    // 离场短于入场（Win11 167ms），仍使用非线性加速曲线
    transitionDuration: '167ms',
    transitionTimingFunction: tokens.curveAccelerateMid,
  },
});

export default function PageFrame({ active, children }) {
  const styles = useStyles();
  const [phase, setPhase] = useState(active ? 'entering' : 'off');

  // 激活状态变化 → 切换阶段；离场后保持可见，等过渡结束再隐藏
  useEffect(() => {
    setPhase((prev) => {
      if (active) return prev === 'active' || prev === 'entering' ? prev : 'entering';
      return prev === 'off' ? prev : 'leaving';
    });
  }, [active]);

  // 入场：先以位移/透明状态渲染一帧，再切到静止态，让 transition 生效
  useEffect(() => {
    if (phase !== 'entering') return undefined;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setPhase('active'));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [phase]);

  // 退场结束时隐藏；窗口不可见等导致 transitionend 不触发的场景用兜底定时器
  useEffect(() => {
    if (phase !== 'leaving') return undefined;
    const timer = setTimeout(() => setPhase('off'), 400);
    return () => clearTimeout(timer);
  }, [phase]);

  return (
    <section
      className={mergeClasses(
        styles.frame,
        phase === 'off' && styles.off,
        phase === 'entering' && styles.entering,
        phase === 'active' && styles.active,
        phase === 'leaving' && styles.leaving,
      )}
      onTransitionEnd={(event) => {
        if (phase !== 'leaving') return;
        if (event.target !== event.currentTarget) return;
        if (event.propertyName !== 'opacity' && event.propertyName !== 'transform') return;
        setPhase('off');
      }}
    >
      {children}
    </section>
  );
}
