import { memo } from 'react';
import type { FormationId } from '~/types/formations';
import { THUMB, thumbPath } from '../thumb';

/** 形の小さな絵。夜空の色の地に、演目の色の点で描く。名前は隣の文字で伝える */
export const ShapeThumb = memo(function ShapeThumb({
  typeId,
  color,
}: {
  typeId: FormationId;
  color: string;
}) {
  return (
    <svg
      className="ch-thumb"
      viewBox={`0 0 ${String(THUMB)} ${String(THUMB)}`}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={thumbPath(typeId)}
        fill="none"
        stroke={color}
        strokeWidth="1.25"
        strokeLinecap="round"
      />
    </svg>
  );
});
