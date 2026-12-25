interface Props {
  size?: number;
  /** ふだんは飾り。名前として読み上げたいときだけ渡す */
  title?: string;
}

/** 星群の印（上向きの矢じり）。色は置く側の文字色に従い、地の色は置く側が付ける */
export function BrandMark({ size = 22, title }: Props) {
  const labelled = Boolean(title);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 22 22"
      fill="none"
      role={labelled ? 'img' : 'presentation'}
      aria-label={labelled ? title : undefined}
      aria-hidden={labelled ? undefined : true}
    >
      <path d="M11 3 L18 18 L14 18 L11 11 L8 18 L4 18 Z" fill="white" />
    </svg>
  );
}
