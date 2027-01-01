// マウスを載せる(キーボードでは、フォーカスする)と、説明が出る部品。文字は、Preact が文字として入れる(constitution II)。
import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";

export function HelpTip({
  text,
  className,
  metric,
  tone,
  children,
}: {
  text: string;
  className: string;
  metric: string;
  tone?: string;
  children: ComponentChildren;
}) {
  const id = useId();
  const [active, setActive] = useState(false);
  const on = (): void => {
    setActive(true);
  };
  const off = (): void => {
    setActive(false);
  };
  return (
    <span class="tip-host">
      <button
        type="button"
        class={className}
        data-metric={metric}
        data-tone={tone}
        aria-describedby={active ? id : undefined}
        onMouseEnter={on}
        onMouseLeave={off}
        onFocus={on}
        onBlur={off}
      >
        {children}
      </button>
      {active && (
        <span class="tooltip" role="tooltip" id={id}>
          {text}
        </span>
      )}
    </span>
  );
}
