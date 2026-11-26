import { useEffect } from "react";

export const useEnterKey = (callback: Function, condition: boolean = true) => {
  useEffect(() => {
    const onKeyPressed = (event: KeyboardEvent) => {
      if (event.key === "Enter" && condition) {
        callback();
      }
    };
    document.addEventListener("keyup", onKeyPressed);
    return () => document.removeEventListener("keyup", onKeyPressed);
  }, [callback, condition]);
};

export const useEscapeKey = (callback: Function, condition: boolean = true, forceEvent: 'keyup' | 'keypress' | 'keydown' = 'keyup') => {
  useEffect(() => {
    const onKeyPressed = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.repeat && condition) {
        callback();
      }
    };
    document.addEventListener(forceEvent, onKeyPressed);
    return () => document.removeEventListener(forceEvent, onKeyPressed);
  }, [callback, condition, forceEvent]);
};

export const useBackspaceKey = (callback: () => void, condition: boolean = true, forceEvent: 'keyup' | 'keypress' | 'keydown' = 'keyup') => {
  useEffect(() => {
    const onKeyPressed = (event: KeyboardEvent) => {
      if (event.key === "Backspace" && !event.repeat && condition) {
        const tag = (event.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (event.target as HTMLElement)?.isContentEditable) return;
        callback();
      }
    };
    document.addEventListener(forceEvent, onKeyPressed);
    return () => document.removeEventListener(forceEvent, onKeyPressed);
  }, [callback, condition, forceEvent]);
};

export const useKey = (keyName: string, callback: Function, forceEvent: 'keyup' | 'keypress' | 'keydown' = 'keyup') => {
	useEffect(() => {
		const onKeyPressed = (event: KeyboardEvent) => {
			if (event.key.toLowerCase() === keyName.toLowerCase()) {
				const target = event.target as HTMLElement | null;
				const active = document.activeElement as HTMLElement | null;
				const isTyping = (el: HTMLElement | null) =>
					!!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
				if (isTyping(target) || isTyping(active)) return;
				callback();
			}
		};
		document.addEventListener(forceEvent, onKeyPressed);
		return () => document.removeEventListener(forceEvent, onKeyPressed);
	});
};

export const useUpKey = (callback: Function) => {
  useEffect(() => {
    const onKeyPressed = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp") {
        callback();
      }
    };
    document.addEventListener("keyup", onKeyPressed);
    return () => document.removeEventListener("keyup", onKeyPressed);
  });
};

export const useDownKey = (callback: Function) => {
  useEffect(() => {
    const onKeyPressed = (event: KeyboardEvent) => {
      if (event.key === "ArrowDown") {
        callback();
      }
    };
    document.addEventListener("keyup", onKeyPressed);
    return () => document.removeEventListener("keyup", onKeyPressed);
  });
};

