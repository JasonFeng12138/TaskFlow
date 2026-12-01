import { useEffect } from 'react';

const scrollableOverflow = /^(auto|scroll|overlay)$/;
const touchEdgeWidth = 24;

function horizontalScroller(event: Event) {
  return event.composedPath().find((node): node is Element => node instanceof Element &&
    node.scrollWidth > node.clientWidth && scrollableOverflow.test(getComputedStyle(node).overflowX));
}

export function useViewportGestures() {
  useEffect(() => {
    const agent = navigator.userAgent;
    const isAppleMobile = /iPad|iPhone|iPod/.test(agent) ||
      (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
    const isAppleWebKit = isAppleMobile || (/Macintosh.*AppleWebKit/.test(agent) &&
      !/(Chrome|Chromium|Edg|OPR)\//.test(agent));
    if (!isAppleWebKit) return;

    function onWheel(event: WheelEvent) {
      if (!event.cancelable || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      const dx = event.deltaX || (event.shiftKey ? event.deltaY : 0);
      const dy = event.shiftKey ? 0 : event.deltaY;
      if (Math.abs(dx) <= Math.abs(dy)) return;

      // Safari can turn a horizontal wheel gesture into history navigation.
      event.preventDefault();
      const scroller = horizontalScroller(event);
      if (!scroller) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? scroller.clientWidth : 1;
      scroller.scrollLeft += dx * unit;
    }

    let start: Touch | undefined;
    let blockGesture: boolean | undefined;

    function onTouchStart(event: TouchEvent) {
      start = event.touches.length === 1 ? event.touches[0] : undefined;
      blockGesture = undefined;
    }

    function onTouchMove(event: TouchEvent) {
      if (!start || event.touches.length !== 1 || event.defaultPrevented || !event.cancelable) return;

      if (blockGesture === undefined) {
        const dx = event.touches[0].clientX - start.clientX;
        const dy = event.touches[0].clientY - start.clientY;
        if (dx === 0 && dy === 0) return;

        if (Math.abs(dx) > Math.abs(dy)) {
          const fromLeft = dx > 0 && start.clientX <= touchEdgeWidth;
          const fromRight = dx < 0 && start.clientX >= window.innerWidth - touchEdgeWidth;
          const scroller = fromLeft || fromRight ? horizontalScroller(event) : undefined;
          blockGesture = (fromLeft && (!scroller || scroller.scrollLeft <= 0)) ||
            (fromRight && (!scroller || scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 1));
        } else {
          // Mobile Safari can still refresh at the top edge despite overscroll-behavior.
          blockGesture = dy > Math.abs(dx) &&
            (document.scrollingElement?.scrollTop ?? 0) <= 0 &&
            !event.composedPath().some(node => node instanceof Element && node.scrollTop > 0 &&
              scrollableOverflow.test(getComputedStyle(node).overflowY));
        }
      }

      if (blockGesture) event.preventDefault();
    }

    document.addEventListener('wheel', onWheel, { capture: true, passive: false });
    if (isAppleMobile) {
      window.addEventListener('touchstart', onTouchStart, { passive: true });
      window.addEventListener('touchmove', onTouchMove, { passive: false });
    }
    return () => {
      document.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, []);
}
