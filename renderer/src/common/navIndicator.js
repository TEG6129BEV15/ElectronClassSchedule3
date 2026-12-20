import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

// Win11 导航选中指示条：单一共享元素，切换时“伸长 → 移动 → 缩短落位”。
// 通过 Web Animations 直接插值 top/height，避免 scaleY 把圆角拉变形；
// 快速连续切换时从当前可视位置重新开始，不会闪跳或残留双条。
const STRETCH_DURATION = 260;

export function useNavIndicator(activeValue, collapsed) {
  const navRef = useRef(null);
  const indicatorRef = useRef(null);
  const itemsRef = useRef(new Map());
  const animationRef = useRef(null);

  const setItemRef = useCallback((value) => (node) => {
    if (node) itemsRef.current.set(value, node);
    else itemsRef.current.delete(value);
  }, []);

  const measure = useCallback(() => {
    const nav = navRef.current;
    const item = itemsRef.current.get(activeValue);
    if (!nav || !item) return null;
    const navRect = nav.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    // 指示条高度：16px 左右，并限制在选中项高度的 45%~55%
    const height = Math.round(Math.max(14, Math.min(20, itemRect.height * 0.5)));
    return {
      top: itemRect.top - navRect.top + nav.scrollTop + (itemRect.height - height) / 2,
      height,
    };
  }, [activeValue]);

  const apply = useCallback((animated) => {
    const nav = navRef.current;
    const bar = indicatorRef.current;
    const next = measure();
    if (!nav || !bar || !next) return;

    // 先按当前“可视位置”（可能正处于上一段动画中）取起点，再取消旧动画，
    // 快速连续切换才能从当前位置无缝续接，而不是跳回旧目标。
    const navRect = nav.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();
    const hasPrev = bar.style.height !== '' && bar.style.height !== '0px';
    const prev = hasPrev
      ? { top: barRect.top - navRect.top + nav.scrollTop, height: barRect.height }
      : null;
    animationRef.current?.cancel();
    animationRef.current = null;

    if (!animated || !prev
      || (Math.abs(prev.top - next.top) < 0.5 && Math.abs(prev.height - next.height) < 0.5)) {
      bar.style.top = `${next.top}px`;
      bar.style.height = `${next.height}px`;
      return;
    }

    // 先纵向伸到能同时覆盖旧位置与新位置，再收缩回新位置
    const bridgeTop = Math.min(prev.top, next.top);
    const bridgeBottom = Math.max(prev.top + prev.height, next.top + next.height);
    bar.style.top = `${prev.top}px`;
    bar.style.height = `${prev.height}px`;
    animationRef.current = bar.animate([
      { top: `${prev.top}px`, height: `${prev.height}px`, offset: 0 },
      { top: `${bridgeTop}px`, height: `${bridgeBottom - bridgeTop}px`, offset: 0.45 },
      { top: `${next.top}px`, height: `${next.height}px`, offset: 1 },
    ], {
      duration: STRETCH_DURATION,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    });
    animationRef.current.onfinish = () => {
      bar.style.top = `${next.top}px`;
      bar.style.height = `${next.height}px`;
      animationRef.current = null;
    };
  }, [measure]);

  useLayoutEffect(() => {
    apply(true);
  }, [activeValue, collapsed, apply]);

  // ResizeObserver 回调里必须用最新的 apply，但订阅本身只在挂载时建立一次：
  // 否则每次切页都会重新 observe 并触发一次“立即落位”，把刚启动的伸长动画取消掉。
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;
    const observer = new ResizeObserver(() => applyRef.current(false));
    observer.observe(nav);
    itemsRef.current.forEach((node) => observer.observe(node));
    const timer = setTimeout(() => applyRef.current(false), 320);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  return { navRef, indicatorRef, setItemRef };
}
