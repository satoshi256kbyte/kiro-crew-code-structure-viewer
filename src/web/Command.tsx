// コピーできるコマンド(または例)。文字は、Preact が文字として入れる(constitution II)。
function copy(text: string): void {
  try {
    void navigator.clipboard.writeText(text).catch(() => undefined);
  } catch {
    // 使えないときは、文字を選んでコピーできる(`<code>`)
  }
}

export function Command({
  label,
  command,
  owner,
}: {
  label: string;
  command: string;
  owner: string;
}) {
  return (
    <div class="command">
      <span class="command-label">{label}</span>
      <code>{command}</code>
      <button
        type="button"
        aria-label={`${owner}の${label}をコピー`}
        onClick={() => {
          copy(command);
        }}
      >
        コピー
      </button>
    </div>
  );
}
